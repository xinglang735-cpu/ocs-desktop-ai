import { compareTwoStrings } from 'string-similarity';
import { normalizeString, removeRedundant } from '../utils/string';
import { isJudgementOptions, resolveJudgement } from '../worker/resolvers/judgement';

const SIMILARITY_THRESHOLD = 0.62;
const SIMILARITY_MARGIN = 0.08;
const NUMERIC_EPSILON = 1e-6;

interface ParsedOption {
	index: number;
	label: string;
	raw: string;
	clean: string;
	normalized: string;
	numericValues: number[];
}

interface ParsedAnswerPart {
	raw: string;
	text: string;
	labels: string[];
	ordinals: number[];
	numbers: number[];
}

interface AnswerCandidate {
	source: string;
	priority: number;
	position: number;
	texts: string[];
	/** 直接指定的选项下标（计算题等已经确定答案的场景） */
	directIndexes?: number[];
}

export interface AIAnswerAnalysis {
	answer: string;
	parsed: any;
	source: string;
	fallback: boolean;
	computedValue?: number;
	optionIndexes: number[];
}

/** 与系统提示词共用的题型名称 */
const QUESTION_TYPE_NAMES: Record<string, string> = {
	single: '单选题',
	multiple: '多选题',
	completion: '填空题',
	judgement: '判断题'
};

function questionTypeName(type: string): string {
	return QUESTION_TYPE_NAMES[type] || String(type || '未知');
}

function labelForIndex(index: number): string {
	return index >= 0 && index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

/** 将全角数字、数学符号和常见中文运算符统一成可计算的表达式 */
function normalizeMathText(text: string): string {
	return String(text ?? '')
		.replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
		.replace(/[＋]/g, '+')
		.replace(/[－−–—]/g, '-')
		.replace(/[×✕✖·]/g, '*')
		.replace(/[÷／]/g, '/')
		.replace(/[（]/g, '(')
		.replace(/[）]/g, ')')
		.replace(/乘以/g, '*')
		.replace(/除以/g, '/')
		.replace(/加上/g, '+')
		.replace(/减去/g, '-');
}

/**
 * 安全的四则运算求值器。
 * 只接受数字、括号和 + - * / ^，不调用 eval / Function。
 */
export function evaluateArithmetic(expression: string): number | null {
	const source = normalizeMathText(expression).replace(/[,\s]/g, '');
	if (!source || !/^[\d.+\-*/^()]+$/.test(source)) {
		return null;
	}
	const tokens: Array<number | string> = [];
	let index = 0;
	while (index < source.length) {
		const char = source[index];
		if (/[0-9.]/.test(char)) {
			const matched = source.slice(index).match(/^(?:\d+(?:\.\d+)?|\.\d+)/);
			if (!matched) return null;
			const value = Number(matched[0]);
			if (!Number.isFinite(value)) return null;
			tokens.push(value);
			index += matched[0].length;
			continue;
		}
		if ('+-*/^()'.includes(char)) {
			tokens.push(char);
			index++;
			continue;
		}
		return null;
	}
	if (!tokens.length) return null;

	let position = 0;
	const peek = () => tokens[position];

	const parsePrimary = (): number | null => {
		const token = peek();
		if (typeof token === 'number') {
			position++;
			return token;
		}
		if (token === '(') {
			position++;
			const value = parseExpression();
			if (value === null || peek() !== ')') return null;
			position++;
			return value;
		}
		return null;
	};

	const parsePower = (): number | null => {
		const base = parsePrimary();
		if (base === null) return null;
		if (peek() === '^') {
			position++;
			const exponent = parseUnary();
			if (exponent === null) return null;
			const value = Math.pow(base, exponent);
			return Number.isFinite(value) ? value : null;
		}
		return base;
	};

	const parseUnary = (): number | null => {
		if (peek() === '+') {
			position++;
			return parseUnary();
		}
		if (peek() === '-') {
			position++;
			const value = parseUnary();
			return value === null ? null : -value;
		}
		return parsePower();
	};

	const parseTerm = (): number | null => {
		let value = parseUnary();
		if (value === null) return null;
		while (peek() === '*' || peek() === '/') {
			const operator = tokens[position++];
			const right = parseUnary();
			if (right === null) return null;
			if (operator === '/') {
				if (right === 0) return null;
				value /= right;
			} else {
				value *= right;
			}
			if (!Number.isFinite(value)) return null;
		}
		return value;
	};

	const parseExpression = (): number | null => {
		let value = parseTerm();
		if (value === null) return null;
		while (peek() === '+' || peek() === '-') {
			const operator = tokens[position++];
			const right = parseTerm();
			if (right === null) return null;
			value = operator === '+' ? value + right : value - right;
			if (!Number.isFinite(value)) return null;
		}
		return value;
	};

	const value = parseExpression();
	if (value === null || position !== tokens.length || !Number.isFinite(value)) {
		return null;
	}
	return value;
}

/** 题干是否明确在问一个计算结果（纯方程或判断题不会被当成计算题） */
function hasCalculationIntent(title: string): boolean {
	const text = String(title || '');
	if (!text.trim()) return false;
	if (
		/(?:计算|求值|求解|求出|求得|等于多少|等于几|结果(?:是|为|应该是|应为)?|得多少|是多少|多少\s*[?？]|=\s*[?？])/.test(
			text
		)
	) {
		return true;
	}
	const pure = normalizeMathText(text)
		.trim()
		.replace(/[?？。.\s]+$/, '');
	return /^[\d.+\-*/^()\s]+$/.test(pure) && /[+\-*/^]/.test(pure) && /\d/.test(pure);
}

/**
 * 从题干中提取可计算的表达式并求值。
 * 不直接依赖 eval，遇到日期样式的 2024-12-23 会跳过。
 */
function extractArithmeticResults(title: string): number[] {
	if (!hasCalculationIntent(title)) return [];
	const normalized = normalizeMathText(title);
	const runs = normalized.match(/[0-9().+\-*/^\s]+/g) || [];
	const results = new Set<number>();
	for (const rawRun of runs) {
		let expression = rawRun.trim();
		if (!expression) continue;
		expression = expression.replace(/^[*/^]+/, '').replace(/[+\-*/^.\s]+$/, '');
		if (!/\d/.test(expression) || !/[+\-*/^]/.test(expression)) continue;
		const compact = expression.replace(/\s+/g, '');
		if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(compact)) continue;
		const value = evaluateArithmetic(expression);
		if (value !== null) results.add(value);
	}
	return Array.from(results);
}

function approxEqual(a: number, b: number): boolean {
	const diff = Math.abs(a - b);
	return diff <= NUMERIC_EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
}

/**
 * 从选项文本中提取所有可能的数值。
 * 纯算术表达式（1/2、2+3）先整体求值；带单位的文本（96 分、50%）再退化为数字提取。
 */
function extractNumericValues(text: string): number[] {
	const clean = normalizeMathText(text).trim();
	if (!clean) return [];
	const direct = evaluateArithmetic(clean);
	if (direct !== null) return [direct];

	const values = new Set<number>();
	const regexp = /[-+]?(?:\d+(?:\.\d+)?|\.\d+)\s*(%|％)?/g;
	let matched: RegExpExecArray | null;
	while ((matched = regexp.exec(clean))) {
		const numberText = matched[0].replace(/[^\d.+-]/g, '');
		const value = Number(numberText);
		if (!Number.isFinite(value)) continue;
		values.add(value);
		if (matched[1]) values.add(value / 100);
	}
	return Array.from(values);
}

function parseOptions(env: Record<string, any>): ParsedOption[] {
	const optionLines = String(env.suggestion_options || env.options || '')
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	return optionLines.map((raw, index) => {
		const clean = removeRedundant(raw).trim();
		return {
			index,
			label: labelForIndex(index),
			raw,
			clean,
			normalized: normalizeString(clean),
			numericValues: extractNumericValues(clean)
		};
	});
}

function cleanCandidateString(text: string): string {
	let value = String(text ?? '').trim();
	value = value.replace(/^```(?:json|text)?\s*/i, '').replace(/\s*```$/i, '');
	value = value.replace(/^[\s:：=,，、;；"'“”‘’`*]+/, '');
	value = value.replace(/^\*\*([\s\S]*?)\*\*$/, '$1');
	value = value.replace(/^`([\s\S]*?)`$/, '$1');
	value = value.replace(/[\s:：=,，、;；"'“”‘’`*。.]+$/g, '');
	return value.trim();
}

const COMMON_PREFIX_WORDS =
	'最终答案|正确答案|答案|最终选择|最终结果|最终结论|最后答案|正确选项|正确结果|应该选择|应选择|应该选|应选|故选|因此选|所以选|最后选择|最后选|最终选|选项|选择|选|option|answer is|answer|final answer|correct answer|choice|pick|the correct answer is|the answer is';
const EXTRA_PREFIX_WORDS = '结果(?:是|为)?|数值(?:是|为)?|等于|得到|得|我(?:认为|觉得|判断|选择|选|倾向|推荐)';

/**
 * 去掉“答案是”“故选”“选项”等连接词。
 * includeCopula=false 时用于填空题，避免把填空内容本身是“是/为”的情况清空。
 */
function stripAnswerPrefixes(text: string, includeCopula = true): string {
	const words = includeCopula ? `${COMMON_PREFIX_WORDS}|${EXTRA_PREFIX_WORDS}` : COMMON_PREFIX_WORDS;
	const prefixRegexp = new RegExp(`^(?:${words})\\s*[:：=]?\\s*`, 'i');
	let value = text.trim();
	for (let i = 0; i < 6; i++) {
		const before = value;
		value = value.replace(/^[\s:：=,，、;；"'“”‘’`]+/, '');
		value = value.replace(prefixRegexp, '');
		value = value.replace(/^(?:我认为|我觉得|我判断|因此|所以|综上|据此)\s*/, '');
		if (value === before) break;
	}
	if (includeCopula) {
		// 单独的“是/为”可能是判断题选项本身，不能直接清空
		const withoutCopula = value.replace(/^(?:是|为)\s*/, '');
		if (withoutCopula.trim()) value = withoutCopula;
	}
	return value.trim();
}

function parseChineseOrdinal(value: string): number {
	if (/^\d+$/.test(value)) return Number(value);
	const digits: Record<string, number> = {
		零: 0,
		一: 1,
		二: 2,
		两: 2,
		三: 3,
		四: 4,
		五: 5,
		六: 6,
		七: 7,
		八: 8,
		九: 9
	};
	if (value === '十') return 10;
	if (value.includes('十')) {
		const [left, right] = value.split('十');
		const tens = left ? digits[left] : 1;
		const ones = right ? digits[right] : 0;
		if (tens === undefined || ones === undefined) return NaN;
		return tens * 10 + ones;
	}
	if (value.length === 1 && digits[value] !== undefined) return digits[value];
	return NaN;
}

/** 解析“选项 2 / 第 2 个选项”这类序号写法（返回 1-based 序号） */
function parseInitialOrdinal(text: string, optionCount: number): number[] {
	const patterns = [
		/^(?:选项|option|choice)\s*(?:是|为|[:：=])?\s*(\d+|[一二三四五六七八九十两]+)(?:\s*个)?(?:\s*选项)?(?![.\d])/i,
		/^第\s*(\d+|[一二三四五六七八九十两]+)\s*个?\s*选项(?![.\d])/i
	];
	for (const pattern of patterns) {
		const matched = text.trim().match(pattern);
		if (!matched) continue;
		const value = parseChineseOrdinal(matched[1]);
		if (!Number.isNaN(value) && value >= 1 && value <= optionCount) return [value];
	}
	return [];
}

/**
 * 读取文本开头的选项字母列表。
 * 支持 B、- B. xxx、B D（连续大写）、(B)、B 和 D、选项 B 等形态。
 */
function readLeadingLabels(text: string, optionCount: number): string[] {
	const labels: string[] = [];
	let index = 0;
	let expectLabel = true;
	while (index < text.length && labels.length < Math.max(optionCount, 1) + 2) {
		while (index < text.length && /\s/.test(text[index])) index++;
		if (index >= text.length) break;
		if (expectLabel) {
			while (index < text.length && '([（【'.includes(text[index])) index++;
			const char = text[index];
			if (!char || !/[A-Za-z]/.test(char)) break;
			const label = char.toUpperCase();
			const labelIndex = label.charCodeAt(0) - 65;
			if (labelIndex < 0 || labelIndex >= optionCount) break;
			labels.push(label);
			index++;
			expectLabel = false;
			continue;
		}
		if (')]）】'.includes(text[index])) {
			index++;
			continue;
		}
		if ([',', '，', '、', '/', ';', '；', '&', '+'].includes(text[index])) {
			index++;
			expectLabel = true;
			continue;
		}
		if (['和', '与', '及', '或'].includes(text[index])) {
			index++;
			expectLabel = true;
			continue;
		}
		// 兼容 BD 这种连续大写字母写法；小写连续字母不当作选项列表，避免把单词拆开
		if (/[A-Z]/.test(text[index])) {
			const label = text[index];
			const labelIndex = label.charCodeAt(0) - 65;
			if (labelIndex >= 0 && labelIndex < optionCount) {
				labels.push(label);
				index++;
				continue;
			}
		}
		break;
	}
	return labels;
}

function parseCandidatePart(text: string, optionCount: number): ParsedAnswerPart {
	const raw = String(text ?? '').trim();
	let value = cleanCandidateString(raw);
	const ordinals = parseInitialOrdinal(value, optionCount);
	if (ordinals.length) {
		return { raw, text: value, labels: [], ordinals, numbers: [] };
	}
	value = stripAnswerPrefixes(value, true);
	const labels = readLeadingLabels(value, optionCount);
	const numbers: number[] = [];
	const expressionValue = evaluateArithmetic(value.replace(/[?？。.!！]+$/g, ''));
	if (expressionValue !== null) {
		numbers.push(expressionValue);
	} else {
		const numericMatch = value.match(/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)\s*(%|％)?/);
		if (numericMatch) {
			const numberText = numericMatch[0].replace(/[^\d.+-]/g, '');
			const numericValue = Number(numberText);
			if (Number.isFinite(numericValue)) {
				numbers.push(numericValue);
				if (numericMatch[1]) numbers.push(numericValue / 100);
			}
		}
	}

	// 兼容“96（B）”“2（B）”这种答案数值后附选项字母的形式
	let finalLabels = labels;
	if (!finalLabels.length) {
		const parenthesized = value.match(/[（(]\s*([A-Za-z])\s*[)）]/);
		if (parenthesized) {
			const label = parenthesized[1].toUpperCase();
			const labelIndex = label.charCodeAt(0) - 65;
			if (labelIndex >= 0 && labelIndex < optionCount) finalLabels = [label];
		}
	}

	return { raw, text: value, labels: finalLabels, ordinals: [], numbers };
}

function findOptionIndexesByNumber(options: ParsedOption[], value: number): number[] {
	return options
		.filter((option) => option.numericValues.some((item) => approxEqual(item, value)))
		.map((option) => option.index);
}

function normalizeForTextMatch(text: string): string {
	return normalizeString(removeRedundant(String(text || '').trim()));
}

/** 归一化后按“精确 -> 包含 -> 相似度”匹配，要求最高分明显领先第二名 */
function findOptionIndexByText(text: string, options: ParsedOption[]): number | undefined {
	const candidate = normalizeForTextMatch(text);
	if (!candidate) return undefined;
	let bestIndex = -1;
	let bestScore = 0;
	let secondScore = 0;
	for (const option of options) {
		let score = 0;
		if (option.normalized) {
			if (option.normalized === candidate) {
				score = 1;
			} else if (option.normalized.length >= 2 && candidate.includes(option.normalized)) {
				score = 0.88;
			} else if (candidate.length >= 2 && option.normalized.includes(candidate)) {
				score = 0.82;
			} else {
				score = compareTwoStrings(candidate, option.normalized);
			}
		}
		if (score > bestScore) {
			secondScore = bestScore;
			bestScore = score;
			bestIndex = option.index;
		} else if (score > secondScore) {
			secondScore = score;
		}
	}
	if (bestIndex !== -1 && bestScore >= SIMILARITY_THRESHOLD && bestScore - secondScore >= SIMILARITY_MARGIN) {
		return bestIndex;
	}
	return undefined;
}

function isJudgementLike(type: string, options: ParsedOption[]): boolean {
	return type === 'judgement' || (type === 'single' && isJudgementOptions(options.map((option) => option.raw)));
}

function mapPartToIndexes(
	part: ParsedAnswerPart,
	type: 'single' | 'judgement' | 'multiple',
	options: ParsedOption[],
	judgementLike: boolean
): number[] | null {
	if (type === 'multiple') {
		const indexes = new Set<number>();
		for (const label of part.labels) {
			const index = label.charCodeAt(0) - 65;
			if (index >= 0 && index < options.length) indexes.add(index);
		}
		for (const ordinal of part.ordinals) {
			const index = ordinal - 1;
			if (index >= 0 && index < options.length) indexes.add(index);
		}
		if (!indexes.size) {
			for (const number of part.numbers) {
				findOptionIndexesByNumber(options, number).forEach((index) => indexes.add(index));
			}
		}
		if (!indexes.size && part.text) {
			const index = findOptionIndexByText(part.text, options);
			if (index !== undefined) indexes.add(index);
		}
		return indexes.size ? Array.from(indexes).sort((a, b) => a - b) : null;
	}

	if (part.labels.length) {
		const label = part.labels[part.labels.length - 1];
		const index = label.charCodeAt(0) - 65;
		if (index >= 0 && index < options.length) return [index];
	}
	if (part.ordinals.length) {
		const index = part.ordinals[part.ordinals.length - 1] - 1;
		if (index >= 0 && index < options.length) return [index];
	}
	if (part.numbers.length) {
		for (let i = part.numbers.length - 1; i >= 0; i--) {
			const indexes = findOptionIndexesByNumber(options, part.numbers[i]);
			if (indexes.length === 1) return indexes;
		}
	}
	if (judgementLike && part.text) {
		const judgement = resolveJudgement(
			[[part.text]],
			options.map((option) => option.raw)
		);
		if (judgement.finish && judgement.option) {
			const exactIndex = options.findIndex((option) => option.raw === judgement.option);
			if (exactIndex !== -1) return [exactIndex];
			const normalizedIndex = options.findIndex(
				(option) => normalizeForTextMatch(option.raw) === normalizeForTextMatch(judgement.option || '')
			);
			if (normalizedIndex !== -1) return [normalizedIndex];
		}
	}
	const textIndex = findOptionIndexByText(part.text, options);
	return textIndex === undefined ? null : [textIndex];
}

function valueToTexts(value: any): string[] {
	if (Array.isArray(value)) {
		const result: string[] = [];
		for (const item of value) {
			if (typeof item === 'string') {
				if (item.trim()) result.push(item.trim());
				continue;
			}
			if (typeof item === 'number') {
				result.push(String(item));
				continue;
			}
			if (item && typeof item === 'object') {
				for (const key of ['label', 'choice', 'option', 'answer', 'value', 'text', 'content']) {
					const itemValue = (item as any)[key];
					if (typeof itemValue === 'string' || typeof itemValue === 'number') {
						const text = String(itemValue).trim();
						if (text) result.push(text);
						break;
					}
				}
			}
		}
		return result;
	}
	if (typeof value === 'string') return value.trim() ? [value.trim()] : [];
	if (typeof value === 'number') return [String(value)];
	if (value && typeof value === 'object') {
		for (const key of ['label', 'choice', 'option', 'answer', 'value', 'text', 'content']) {
			const itemValue = (value as any)[key];
			if (typeof itemValue === 'string' || typeof itemValue === 'number') {
				const text = String(itemValue).trim();
				if (text) return [text];
			}
		}
	}
	return [];
}

function extractJsonCandidate(parsed: any, type: string): AnswerCandidate | undefined {
	if (Array.isArray(parsed)) {
		const texts = valueToTexts(parsed);
		return texts.length ? { source: 'json:array', priority: 16, position: 0, texts } : undefined;
	}
	if (!parsed || typeof parsed !== 'object') return undefined;

	for (const field of ['final_answer', 'finalAnswer', 'final', 'correct_answer', 'correctAnswer', 'correct']) {
		if (parsed[field] !== undefined) {
			const texts = valueToTexts(parsed[field]);
			if (texts.length) return { source: `json:${field}`, priority: 20, position: 0, texts };
		}
	}

	const fields =
		type === 'multiple'
			? ['answers', 'answer', 'options', 'choices', 'result', 'text']
			: ['answer', 'answers', 'options', 'choices', 'result', 'text'];
	for (const field of fields) {
		if (parsed[field] !== undefined) {
			const texts = valueToTexts(parsed[field]);
			if (texts.length) return { source: `json:${field}`, priority: 16, position: 0, texts };
		}
	}

	const candidates = valueToTexts(parsed.candidates);
	if (candidates.length) return { source: 'json:candidates', priority: 14, position: 0, texts: candidates };
	return undefined;
}

function isNegated(content: string, index: number): boolean {
	const prefix = content.slice(Math.max(0, index - 10), index);
	return /(?:不|别|勿|不要|不能|不可|不宜|排除|并非|不是)\s*$/.test(prefix);
}

function collectTextCandidates(content: string, candidates: AnswerCandidate[]): void {
	type TextPattern = {
		source: string;
		priority: number;
		sourcePattern: string;
		group?: number;
		negative?: boolean;
	};

	const patterns: TextPattern[] = [
		{
			source: 'final',
			priority: 12,
			sourcePattern: '(?:最终|最后)\\s*(?:答案|选择|结果|结论|推荐)\\s*(?:是|为|[:：=])?\\s*([^\\n\\r。；;]{1,120})'
		},
		{
			source: 'correct',
			priority: 11.5,
			sourcePattern:
				'(?:正确答案|正确选项|正确结果|正确的是|正确项为|correct\\s*answer)\\s*(?:是|为|[:：=])?\\s*([^\\n\\r。；;]{1,120})'
		},
		{
			source: 'instead',
			priority: 10.2,
			sourcePattern: '(?:而是|应为|应是|应当是|应该是|才\\s*(?:是|选))\\s*(?:选项\\s*)?([^\\n\\r。；;]{1,120})'
		},
		{
			source: 'conclusion',
			priority: 11,
			sourcePattern:
				'(?:故\\s*(?:选|选择)|因此\\s*(?:选|选择)|所以\\s*(?:选|选择)|因而\\s*(?:选|选择)|由此\\s*(?:选|选择)|综上[，,\\s]*(?:应\\s*)?(?:选|选择)|应\\s*(?:该\\s*)?选(?:择)?|最后\\s*(?:选|选择)|最终\\s*(?:选|选择)|中\\s*选|还是\\s*选|choose|select|pick)\\s*(?:答案|选项|为|是|[:：])?\\s*([^\\n\\r。；;]{1,120})'
		},
		{
			source: 'answer',
			priority: 10,
			sourcePattern:
				'(?:答案|结论|answer|conclusion|结果\\s*(?:是|为|应该是|应为))\\s*(?:是|为|[:：=])?\\s*([^\\n\\r。；;]{1,120})'
		},
		{
			source: 'selection',
			priority: 9.5,
			sourcePattern: '(?:选择(?!题|项)|选(?!项|择|题)|pick)\\s*(?:答案|选项|为|是|[:：])?\\s*([^\\n\\r。；;]{1,120})',
			negative: true
		},
		{
			source: 'option',
			priority: 9,
			sourcePattern: '((?:选项|option|choice)\\s*(?:是|为|[:：=])?\\s*[^\\n\\r。；;]{1,80})'
		},
		{
			source: 'positive',
			priority: 9.3,
			sourcePattern: '(?:^|[^A-Za-z])([A-Za-z])\\s*(?:选项)?\\s*(?:是|为)?\\s*(?:正确|对的|对|成立|符合题意)',
			negative: true
		},
		{
			source: 'boxed',
			priority: 18,
			sourcePattern: '\\\\boxed\\s*\\{([^{}]{1,120})\\}'
		}
	];

	for (const pattern of patterns) {
		const regexp = new RegExp(pattern.sourcePattern, 'gi');
		let matched: RegExpExecArray | null;
		while ((matched = regexp.exec(content))) {
			const text = matched[pattern.group || 1];
			if (!text) continue;
			if (pattern.negative && isNegated(content, matched.index)) continue;
			candidates.push({
				source: pattern.source,
				priority: pattern.priority,
				position: matched.index,
				texts: [text]
			});
		}
	}
}

function lastNonEmptyLine(content: string): string {
	const lines = content
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	return lines.length ? lines[lines.length - 1] : '';
}

function collectLooseCandidates(content: string, candidates: AnswerCandidate[]): void {
	const lastLine = lastNonEmptyLine(content);
	if (lastLine) {
		candidates.push({
			source: 'last-line',
			priority: 2,
			position: content.length,
			texts: [lastLine]
		});
	}
}

function sortCandidates(candidates: AnswerCandidate[]): AnswerCandidate[] {
	return candidates.slice().sort((a, b) => {
		if (b.priority !== a.priority) return b.priority - a.priority;
		return b.position - a.position;
	});
}

function mapSingleCandidate(
	candidate: AnswerCandidate,
	type: 'single' | 'judgement',
	options: ParsedOption[],
	judgementLike: boolean
): number[] | null {
	if (candidate.directIndexes?.length) return candidate.directIndexes;
	const text = candidate.texts[candidate.texts.length - 1];
	if (!text) return null;
	const part = parseCandidatePart(text, options.length);
	return mapPartToIndexes(part, type, options, judgementLike);
}

function mapMultipleCandidate(candidate: AnswerCandidate, options: ParsedOption[]): number[] | null {
	if (candidate.directIndexes?.length) return candidate.directIndexes;
	const indexes = new Set<number>();
	for (const text of candidate.texts) {
		if (!text) continue;
		const part = parseCandidatePart(text, options.length);
		const mapped = mapPartToIndexes(part, 'multiple', options, false);
		if (mapped) mapped.forEach((index) => indexes.add(index));
	}
	return indexes.size ? Array.from(indexes).sort((a, b) => a - b) : null;
}

function cleanCompletionText(text: string): string {
	const cleaned = cleanCandidateString(text);
	return stripAnswerPrefixes(cleaned, false);
}

function selectCompletionAnswer(candidates: AnswerCandidate[]): { answer: string; source: string } {
	for (const candidate of candidates) {
		const texts: string[] = [];
		for (const text of candidate.texts) {
			const cleaned = candidate.source.startsWith('json:') ? cleanCandidateString(text) : cleanCompletionText(text);
			if (cleaned) texts.push(cleaned);
		}
		if (texts.length) return { answer: texts.join('#'), source: candidate.source };
	}
	return { answer: '', source: 'none' };
}

/**
 * 解析模型输出并结合页面选项选出最终答案。
 *
 * 优先级：
 * 1. 可明确计算的算术题：先计算，再按数值匹配选项；
 * 2. JSON 中的 final/answer 字段；
 * 3. 自由文本中的显式最终答案（最终答案/正确答案/故选/选项…）；
 * 4. 选择“选 B”等表达；5. 最后一行兜底。
 *
 * 多候选：同一优先级下取位置更靠后的最后一个；多个字母候选默认取最后一个。
 * 匹配不上：使用归一化文本/相似度取最高分项（需达到阈值且明显领先），否则留空。
 */
export function analyzeAIAnswer(content: string, env: Record<string, any>): AIAnswerAnalysis {
	const raw = String(content ?? '').trim();
	const parsed = extractJSON(raw);
	const type = String(env.type || 'unknown');
	const title = String(env.suggestion_title || env.title || '').trim();
	const options = parseOptions(env);
	const candidates: AnswerCandidate[] = [];
	let computedValue: number | undefined;

	// 计算题优先：只在题目明确要求计算且恰好只有一个选项能匹配计算结果时采用
	if ((type === 'single' || type === 'judgement') && options.length) {
		const results = extractArithmeticResults(title);
		const matchedIndexes = new Set<number>();
		for (const result of results) {
			findOptionIndexesByNumber(options, result).forEach((index) => matchedIndexes.add(index));
		}
		if (matchedIndexes.size === 1) {
			const index = Array.from(matchedIndexes)[0];
			computedValue = results.find((result) => findOptionIndexesByNumber(options, result).includes(index));
			candidates.push({
				source: 'calculation',
				priority: 30,
				position: raw.length,
				texts: [options[index].raw],
				directIndexes: [index]
			});
		}
	}

	const jsonCandidate = extractJsonCandidate(parsed, type);
	if (jsonCandidate) candidates.push(jsonCandidate);
	collectTextCandidates(raw, candidates);
	collectLooseCandidates(raw, candidates);
	const sorted = sortCandidates(candidates);

	if (type === 'completion' || (type === 'unknown' && options.length === 0)) {
		const completion = selectCompletionAnswer(sorted);
		return {
			answer: completion.answer,
			parsed,
			source: completion.source,
			fallback: !completion.answer,
			computedValue,
			optionIndexes: []
		};
	}

	const judgementLike = isJudgementLike(type, options);
	for (const candidate of sorted) {
		const indexes =
			type === 'multiple'
				? mapMultipleCandidate(candidate, options)
				: type === 'single' || type === 'judgement'
				? mapSingleCandidate(candidate, type, options, judgementLike)
				: null;
		if (!indexes || !indexes.length) continue;

		if (type === 'multiple') {
			const labels = indexes.map((index) => labelForIndex(index)).sort();
			return {
				answer: labels.join(','),
				parsed,
				source: candidate.source,
				fallback: false,
				computedValue,
				optionIndexes: indexes
			};
		}

		const index = indexes[0];
		return {
			answer: options[index].raw,
			parsed,
			source: candidate.source,
			fallback: false,
			computedValue,
			optionIndexes: [index]
		};
	}

	return {
		answer: '',
		parsed,
		source: 'none',
		fallback: true,
		computedValue,
		optionIndexes: []
	};
}

/** 兼容旧调用：只返回答案和 JSON 解析结果 */
export function parseAIAnswer(content: string, env: Record<string, any>): { answer: string; parsed: any } {
	const analysis = analyzeAIAnswer(content, env);
	return { answer: analysis.answer, parsed: analysis.parsed };
}

/** 从模型输出中提取 JSON，容忍代码块和首尾说明文字 */
export function extractJSON(text: string): any | undefined {
	const raw = text.trim();
	const candidates = [
		raw,
		raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, ''),
		(() => {
			const start = raw.indexOf('{');
			const end = raw.lastIndexOf('}');
			return start !== -1 && end > start ? raw.slice(start, end + 1) : '';
		})()
	];
	for (const candidate of candidates) {
		if (!candidate) continue;
		try {
			const parsed = JSON.parse(candidate);
			if (parsed && typeof parsed === 'object') return parsed;
		} catch {
			// 继续尝试下一个候选
		}
	}
	return undefined;
}

export { questionTypeName };
