import { request } from '../utils/request';
import type { AIAnswererConfig, SearchInformation } from './interface';
import { analyzeAIAnswer, questionTypeName } from './ai.answer.parser';

export { analyzeAIAnswer, parseAIAnswer } from './ai.answer.parser';

const DEFAULT_TIMEOUT_MS = 60 * 1000;
const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_ERROR_TEXT = 300;

const SYSTEM_PROMPT = [
	'你是一个严谨的答题助手。请只依据题目和给出的选项作答，不要编造题目中没有的信息。',
	'优先只输出一个 JSON 对象，不要输出 Markdown 代码块，也不要在 JSON 前后添加解释文字。',
	'JSON 格式：{"answers":["..."],"confidence":0.0}',
	'如果无法严格输出 JSON，请把最终答案放在最后一行，写成“最终答案：X”的形式。',
	'作答规则：',
	'1. 单选题、判断题：answers 只包含 1 个正确选项的字母（A、B、C…）。',
	'2. 多选题：answers 包含全部正确选项的字母，并按字母升序排列。',
	'3. 填空题：answers 按空格顺序给出每个空的答案文本，不要带“1.”之类题号。',
	'4. confidence 表示你对答案的把握，取值 0 到 1。',
	'5. 题目信息不足时，仍然给出最可能的答案，但把 confidence 调低。'
].join('\n');

/**
 * 将用户填写的 Base URL 规范化为 OpenAI 兼容的 chat/completions 地址。
 * 已是完整地址时原样返回；否则在末尾追加 /chat/completions。
 */
export function normalizeAIEndpoint(baseUrl: string): string {
	const value = (baseUrl || '').trim();
	if (!value) {
		throw new Error('AI Base URL 不能为空');
	}
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		throw new Error('AI Base URL 格式不正确，请填写完整的 http(s):// 地址');
	}
	url.hash = '';
	const pathname = url.pathname.replace(/\/+$/, '');
	if (/\/chat\/completions$/i.test(pathname)) {
		return url.toString();
	}
	// 只填了服务根地址时，按 OpenAI 兼容接口的常见约定补上 /v1
	url.pathname = `${pathname || '/v1'}/chat/completions`;
	return url.toString();
}

/** 截取错误响应，避免把整页 HTML 或超长内容展示给用户 */
function shorten(text: unknown, max = MAX_ERROR_TEXT): string {
	const value = String(text ?? '')
		.replace(/\s+/g, ' ')
		.trim();
	return value.length > max ? `${value.slice(0, max)}…` : value;
}

/** 提取 OpenAI Chat Completions 响应中的 assistant 文本 */
function extractAssistantContent(payload: any): string {
	const choice = payload?.choices?.[0];
	const content = choice?.message?.content;
	if (Array.isArray(content)) {
		return content
			.map((part: any) => {
				if (typeof part === 'string') return part;
				if (part && typeof part.text === 'string') return part.text;
				return '';
			})
			.join('');
	}
	if (typeof content === 'string') return content;
	if (typeof choice?.text === 'string') return choice.text;
	return '';
}

/** 把题目文本、选项整理成适合模型阅读的提示词 */
function buildUserPrompt(env: Record<string, any>): string {
	const title = String(env.suggestion_title || env.title || '').trim();
	const rawOptions = String(env.suggestion_options || env.options || '').trim();
	const optionLines = rawOptions
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	const formattedOptions = optionLines
		.map((line, index) => {
			const label = String.fromCharCode(65 + index);
			// 页面选项本身通常已经带有 "A." / "B、" 等标签，避免重复添加
			return /^[A-Za-z][.、．:：)）]/.test(line) ? line : `${label}. ${line}`;
		})
		.join('\n');

	const lines = [
		`题型：${questionTypeName(String(env.type || ''))}`,
		'题目：',
		title || '（空）',
		'',
		'选项（A 对应第 1 个选项，B 对应第 2 个选项，以此类推）：',
		formattedOptions || '（本题没有选项；如果是填空题，请按顺序给出每个空的答案）'
	];
	if (Array.isArray(env.images) && env.images.length) {
		lines.push('', `本题包含 ${env.images.length} 张图片；若本轮未附带图片，请对图片内容保持谨慎。`);
	}
	return lines.join('\n');
}

/** 生成 messages；开启 vision 且有图片 Base64 时使用多模态 content */
function buildMessages(env: Record<string, any>, config: AIAnswererConfig): any[] {
	const prompt = buildUserPrompt(env);
	const images = Array.isArray(env.images)
		? env.images.filter((image: unknown) => typeof image === 'string' && image)
		: [];
	const userContent =
		config.vision && images.length
			? [
					{ type: 'text', text: prompt },
					...images.map((image: string) => ({
						type: 'image_url',
						image_url: { url: image }
					}))
			  ]
			: prompt;
	return [
		{ role: 'system', content: SYSTEM_PROMPT },
		{ role: 'user', content: userContent }
	];
}

/**
 * 调用 OpenAI 兼容的 /chat/completions 接口作答。
 * 成功返回 SearchInformation；错误由调用方统一包装为带 error 的搜索结果。
 */
export async function requestAIAnswerer(
	config: AIAnswererConfig,
	env: Record<string, any>
): Promise<SearchInformation> {
	const baseUrl = (config?.baseUrl || '').trim();
	const model = (config?.model || '').trim();
	if (!baseUrl) throw new Error('AI Base URL 不能为空');
	if (!model) throw new Error('AI 模型名不能为空');

	const endpoint = normalizeAIEndpoint(baseUrl);
	const headers: Record<string, string> = { 'Content-Type': 'application/json' };
	if (config.apiKey && config.apiKey.trim()) {
		headers.Authorization = `Bearer ${config.apiKey.trim()}`;
	}
	const requestBody = {
		model,
		messages: buildMessages(env, config),
		temperature: 0,
		stream: false
	};

	const response = (await request(endpoint, {
		type: 'GM_xmlhttpRequest',
		method: 'post',
		responseType: 'text',
		headers,
		data: requestBody,
		anyStatus: true,
		timeout: config.timeout ?? DEFAULT_TIMEOUT_MS,
		maxResponseBytes: MAX_RESPONSE_BYTES
	})) as any;

	if (response.status < 200 || response.status >= 300) {
		throw new Error(`AI 接口返回 HTTP ${response.status}：${shorten(response.responseText)}`);
	}

	let payload: any;
	try {
		payload = JSON.parse(response.responseText);
	} catch {
		throw new Error(`AI 接口返回的不是 JSON：${shorten(response.responseText)}`);
	}

	const content = extractAssistantContent(payload);
	if (!content) {
		throw new Error(`AI 接口响应中没有答案内容：${shorten(response.responseText)}`);
	}
	const analysis = analyzeAIAnswer(content, env);
	const { answer, parsed } = analysis;
	if (!answer) {
		// 不猜选项：解析/匹配失败时返回空结果，让原流程把该题留空，不计入已作答
		return {
			name: 'AI 模型答题',
			homepage: baseUrl,
			icon: '🤖',
			url: endpoint,
			results: [],
			error: 'AI 未能从返回内容中可靠匹配到页面选项，已留空（不猜选项）。',
			response: payload,
			data: requestBody
		};
	}

	return {
		name: 'AI 模型答题',
		homepage: baseUrl,
		icon: '🤖',
		url: endpoint,
		results: [
			{
				question: String(env.title || ''),
				answer,
				extra_data: {
					model,
					confidence: parsed && typeof parsed === 'object' ? (parsed as any).confidence : undefined,
					source: analysis.source,
					computedValue: analysis.computedValue
				}
			}
		],
		response: payload,
		data: requestBody
	};
}
