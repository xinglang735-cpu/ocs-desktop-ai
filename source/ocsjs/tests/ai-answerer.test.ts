/**
 * AI 答题器 mock 测试。
 *
 * 不访问真实大模型：在本地启动一个返回 OpenAI Chat Completions 结构的 HTTP 服务，
 * 使用假 API Key 验证请求格式、答案解析，以及原有 resolver 能否把答案映射到正确选项。
 *
 * 运行：pnpm test:ai
 */

import assert from 'assert';
import http from 'http';
import type { AddressInfo } from 'net';
import { defaultAnswerWrapperHandler } from '../packages/core/src/core/answer-wrapper/answer.wrapper.handler';
import { parseAIAnswer, normalizeAIEndpoint } from '../packages/core/src/core/answer-wrapper/ai.answerer';
import type { AnswererWrapper } from '../packages/core/src/core/answer-wrapper/interface';
import { resolveSingle } from '../packages/core/src/core/worker/resolvers/single';
import { resolveMultiple } from '../packages/core/src/core/worker/resolvers/multiple';
import { resolveJudgement } from '../packages/core/src/core/worker/resolvers/judgement';
import { resolveCompletion } from '../packages/core/src/core/worker/resolvers/completion';

// 测试在 Node 中运行，但用 browser-env 提供 easy-us 依赖的 HTMLElement。
// 用 Node 自带的 fetch 实现 GM_xmlhttpRequest，既不需要真实脚本管理器，也能覆盖浏览器请求分支。
(globalThis as any).GM_xmlhttpRequest = (options: any) => {
	const { url, method = 'GET', headers, data, onload, onerror } = options;
	fetch(url, { method, headers, body: data })
		.then(async (response) => {
			const responseText = await response.text();
			onload?.({ status: response.status, responseText, finalUrl: response.url || url });
		})
		.catch((error) => onerror?.(error));
};

const OPTIONS = ['A. 2', 'B. 3', 'C. 4', 'D. 5'];
const FILL_OPTIONS = [' ', ' '];

interface MockRequest {
	url: string;
	headers: http.IncomingHttpHeaders;
	body: any;
}

const requests: MockRequest[] = [];

function mockContent(prompt: string): string {
	if (prompt.includes('MOCK_ERROR')) {
		return '';
	}
	if (prompt.includes('MOCK_CALC_OPTIONS')) return '结果是 5。';
	if (prompt.includes('MOCK_CALC')) return '先算乘法再算加法，2+3×4 = 14。';
	if (prompt.includes('MOCK_MULTI_LIST')) return 'A 不对，B 和 D 正确，最终选 B 和 D。';
	if (prompt.includes('MOCK_MULTIPLE')) return JSON.stringify({ answers: ['A', 'C'], confidence: 0.9 });
	if (prompt.includes('MOCK_JUDGEMENT')) return JSON.stringify({ answers: ['B'], confidence: 0.9 });
	if (prompt.includes('MOCK_COMPLETION')) return JSON.stringify({ answers: ['2', '3'], confidence: 0.9 });
	if (prompt.includes('MOCK_REASONING')) {
		return '先看选项：A 是 2，B 是 3，C 是 4。A 和 C 都不对，综合判断，最终答案是 B。';
	}
	if (prompt.includes('MOCK_CONCLUSION')) return 'A 可能有点干扰，C 也不符合，我认为应选 B，故选 B。';
	if (prompt.includes('MOCK_ORDINAL')) return '根据条件可知，最终答案：选项 2。';
	if (prompt.includes('MOCK_NUMERIC_ANSWER')) return '经过比较，正确答案:3。';
	if (prompt.includes('MOCK_JSON_FINAL')) return JSON.stringify({ answers: ['A', 'C'], final: 'B', confidence: 0.8 });
	if (prompt.includes('MOCK_NO_MATCH')) return '两种说法似乎都有一些道理，我暂时无法确定。';
	if (prompt.includes('MOCK_TEXT_FALLBACK')) return '最终答案：水果。';
	if (prompt.includes('MOCK_PUNCT')) return '最终答案是 苹果。';
	if (prompt.includes('MOCK_LOOSE')) return 'B';
	return JSON.stringify({ answers: ['B'], confidence: 0.9 });
}

function startMockServer(): Promise<{ server: http.Server; port: number }> {
	const server = http.createServer((req, res) => {
		let raw = '';
		req.on('data', (chunk) => (raw += chunk));
		req.on('end', () => {
			let body: any = {};
			try {
				body = JSON.parse(raw || '{}');
			} catch {
				// 保持空对象，后续断言仍能定位问题
			}
			requests.push({ url: req.url || '', headers: req.headers, body });

			const prompt = JSON.stringify(body.messages || []);
			if (prompt.includes('MOCK_ERROR')) {
				res.writeHead(401, { 'content-type': 'application/json' });
				res.end(JSON.stringify({ error: { message: 'mock invalid api key' } }));
				return;
			}

			res.writeHead(200, { 'content-type': 'application/json' });
			res.end(
				JSON.stringify({
					id: 'mock-chatcmpl',
					object: 'chat.completion',
					choices: [
						{
							index: 0,
							message: { role: 'assistant', content: mockContent(prompt) },
							finish_reason: 'stop'
						}
					],
					usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
				})
			);
		});
	});
	return new Promise((resolve) => {
		server.listen(0, '127.0.0.1', () => {
			resolve({ server, port: (server.address() as AddressInfo).port });
		});
	});
}

function createWrapper(port: number, overrides: Partial<AnswererWrapper['ai']> = {}): AnswererWrapper {
	return {
		name: 'AI 模型答题',
		url: `http://127.0.0.1:${port}/v1`,
		method: 'post',
		type: 'GM_xmlhttpRequest',
		headers: {},
		handler: '',
		ai: {
			baseUrl: `http://127.0.0.1:${port}/v1`,
			apiKey: 'fake-key',
			model: 'mock-model',
			timeout: 5000,
			...overrides
		}
	};
}

async function run() {
	const { server, port } = await startMockServer();
	try {
		// 1. 单选：请求应发往 /v1/chat/completions，带假 Key 和题目/选项
		const single = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_SINGLE 2+1 等于多少？',
			options: OPTIONS.join('\n')
		});
		assert.equal(single.length, 1);
		assert.equal(single[0].error, undefined);
		const singleAnswer = single[0].results[0].answer;
		const singleResolved = resolveSingle([singleAnswer], OPTIONS);
		assert.equal(singleResolved.finish, true);
		assert.equal(singleResolved.option, 'B. 3');

		const first = requests[requests.length - 1];
		assert.equal(first.url, '/v1/chat/completions');
		assert.equal(first.headers.authorization, 'Bearer fake-key');
		assert.equal(first.body.model, 'mock-model');
		assert.equal(first.body.temperature, 0);
		assert.equal(first.body.stream, false);
		assert.match(JSON.stringify(first.body.messages), /MOCK_SINGLE/);
		assert.match(JSON.stringify(first.body.messages), /A\. 2/);
		// 请求体里不应出现 API Key
		assert.equal(JSON.stringify(first.body).includes('fake-key'), false);

		// 2. 多选：模型返回 A、C，应能映射到两个选项
		const multiple = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'multiple',
			title: 'MOCK_MULTIPLE 哪些是偶数？',
			options: OPTIONS.join('\n')
		});
		const multipleAnswer = multiple[0].results[0].answer;
		const multipleResolved = resolveMultiple([multipleAnswer], OPTIONS);
		assert.equal(multipleResolved.finish, true);
		assert.deepEqual(multipleResolved.plainOptions, ['A. 2', 'C. 4']);

		// 3. 判断：模型返回 B，内部应转换成“错误”这一选项的文本
		const judgement = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'judgement',
			title: 'MOCK_JUDGEMENT 1+1=3',
			options: ['A. 正确', 'B. 错误'].join('\n')
		});
		const judgementAnswer = judgement[0].results[0].answer;
		const judgementResolved = resolveJudgement([[judgementAnswer]], ['A. 正确', 'B. 错误']);
		assert.equal(judgementResolved.finish, true);
		assert.equal(judgementResolved.option, 'B. 错误');

		// 4. 填空：多空答案用 # 连接，能被原 resolveCompletion 拆分
		const completion = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'completion',
			title: 'MOCK_COMPLETION 1+1=__，2+1=__',
			options: FILL_OPTIONS.join('\n')
		});
		const completionAnswer = completion[0].results[0].answer;
		const completionResolved = resolveCompletion([[completionAnswer]], 2);
		assert.equal(completionResolved.finish, true);
		assert.deepEqual(completionResolved.answers, ['2', '3']);

		// 5. 模型不按 JSON 输出时，仍能回退解析纯字母答案
		const loose = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_LOOSE 选一个',
			options: OPTIONS.join('\n')
		});
		const looseResolved = resolveSingle([loose[0].results[0].answer], OPTIONS);
		assert.equal(looseResolved.option, 'B. 3');

		// 6. 带推理过程的自由文本：先提到 A/C，最终答案 B
		const reasoning = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_REASONING 下列说法哪项正确？',
			options: OPTIONS.join('\n')
		});
		assert.equal(reasoning[0].error, undefined);
		const reasoningAnswer = reasoning[0].results[0].answer;
		assert.equal(reasoningAnswer, 'B. 3');
		const reasoningResolved = resolveSingle([reasoningAnswer], OPTIONS);
		assert.equal(reasoningResolved.finish, true);
		assert.equal(reasoningResolved.option, 'B. 3');

		// 7. 结论词格式：“应选 B / 故选 B”
		const conclusion = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_CONCLUSION 选一个',
			options: OPTIONS.join('\n')
		});
		assert.equal(conclusion[0].results[0].answer, 'B. 3');

		// 8. “选项 2” 序号格式：应映射到第 2 个选项 B
		const ordinal = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_ORDINAL 选一个',
			options: OPTIONS.join('\n')
		});
		assert.equal(ordinal[0].results[0].answer, 'B. 3');

		// 9. “正确答案:3” 数值格式：应匹配选项文本 3（B）
		const numericAnswer = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_NUMERIC_ANSWER 选一个',
			options: OPTIONS.join('\n')
		});
		assert.equal(numericAnswer[0].results[0].answer, 'B. 3');

		// 10. JSON 中 final 字段优先于 answers 候选数组
		const jsonFinal = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_JSON_FINAL 选一个',
			options: OPTIONS.join('\n')
		});
		assert.equal(jsonFinal[0].results[0].answer, 'B. 3');

		// 11. 计算题：从题干 2+3×4 计算得 14，再匹配选项 B. 14
		const calcOptions = ['A. 20', 'B. 14', 'C. 12', 'D. 10'];
		const calc = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_CALC 计算 2+3×4 等于多少？',
			options: calcOptions.join('\n')
		});
		const calcAnswer = calc[0].results[0].answer;
		assert.equal(calcAnswer, 'B. 14');
		const calcResolved = resolveSingle([calcAnswer], calcOptions);
		assert.equal(calcResolved.option, 'B. 14');

		// 12. 计算题选项本身是表达式：2+3 的结果 5 应匹配 B. 2+3
		const calcExprOptions = ['A. 1+2', 'B. 2+3', 'C. 3+3'];
		const calcExpr = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_CALC_OPTIONS 计算 2+3 的结果',
			options: calcExprOptions.join('\n')
		});
		assert.equal(calcExpr[0].results[0].answer, 'B. 2+3');

		// 13. 多选题自由文本：最终选 B 和 D
		const multiList = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'multiple',
			title: 'MOCK_MULTI_LIST 选择正确项',
			options: OPTIONS.join('\n')
		});
		const multiListResolved = resolveMultiple([multiList[0].results[0].answer], OPTIONS);
		assert.deepEqual(multiListResolved.plainOptions, ['B. 3', 'D. 5']);

		// 14. 匹配不上：留空并给出可读说明，不随机猜选项
		const noMatch = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_NO_MATCH 下面哪种说法正确？',
			options: ['A. 苹果', 'B. 香蕉'].join('\n')
		});
		assert.equal(noMatch[0].results.length, 0);
		assert.match(noMatch[0].error || '', /未能.*匹配|留空/);

		// 15. 文本兜底：最终答案“水果”按最高分匹配 A. 一种水果
		const textFallback = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_TEXT_FALLBACK 苹果是什么？',
			options: ['A. 一种水果', 'B. 一种动物'].join('\n')
		});
		assert.equal(textFallback[0].results[0].answer, 'A. 一种水果');

		// 16. 选项文本带标点/空格时的容错
		const punct = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_PUNCT 选一个',
			options: ['A、 苹 果', 'B. 香 蕉'].join('\n')
		});
		assert.equal(punct[0].results[0].answer, 'A、 苹 果');

		// 17. 错误路径：返回 HTTP 401 时，结果里应有可读错误，不应抛到外层
		const failed = await defaultAnswerWrapperHandler([createWrapper(port)], {
			type: 'single',
			title: 'MOCK_ERROR 模拟鉴权失败',
			options: OPTIONS.join('\n')
		});
		assert.equal(failed[0].results.length, 0);
		assert.match(failed[0].error || '', /HTTP 401/);
		assert.equal(failed[0].name, 'AI 模型答题');

		// 18. 解析器单测：自由文本 / 多候选 / 计算题 / 标点空格 / 兜底
		const singleEnv = { type: 'single', title: '', options: OPTIONS.join('\n') };
		const multiEnv = { type: 'multiple', title: '', options: OPTIONS.join('\n') };
		const parserCases: Array<{ name: string; content: string; env: any; expected: string }> = [
			{ name: 'answers 数组', content: '{"answers":["B"]}', env: singleEnv, expected: 'B. 3' },
			{ name: 'answer 字符串', content: '{"answer":"C"}', env: singleEnv, expected: 'C. 4' },
			{ name: '代码块 JSON', content: '```json\n{"answers":["D"]}\n```', env: singleEnv, expected: 'D. 5' },
			{ name: '推理后最终答案', content: 'A 和 C 都不对，最终答案是 B。', env: singleEnv, expected: 'B. 3' },
			{ name: '故选格式', content: '排除 A、C，故选 B。', env: singleEnv, expected: 'B. 3' },
			{ name: '选项序号', content: '最终答案：选项 2。', env: singleEnv, expected: 'B. 3' },
			{ name: '选项文本数字', content: '正确答案:3', env: singleEnv, expected: 'B. 3' },
			{
				name: '多候选取最终推荐',
				content: '初步看 A 和 C 都可能，但复核后最终答案：B。',
				env: singleEnv,
				expected: 'B. 3'
			},
			{ name: '正向判断 B 对', content: 'A 错，B 对。', env: singleEnv, expected: 'B. 3' },
			{ name: '否定“不选 A”过滤', content: '我选 B，不选 A。', env: singleEnv, expected: 'B. 3' },
			{ name: 'Markdown 加粗', content: '最终答案：**B**', env: singleEnv, expected: 'B. 3' },
			{ name: 'LaTeX boxed', content: '\\boxed{B}', env: singleEnv, expected: 'B. 3' },
			{ name: 'B（而不是 A）', content: '最终答案是 B（而不是 A）。', env: singleEnv, expected: 'B. 3' },
			{ name: '不是 A 而是 B', content: '不是 A，而是 B。', env: singleEnv, expected: 'B. 3' },
			{ name: 'JSON final 优先', content: '{"answers":["A","C"],"final":"B"}', env: singleEnv, expected: 'B. 3' },
			{ name: 'JSON 多选', content: '{"answers":["B","D"]}', env: multiEnv, expected: 'B,D' },
			{ name: '多选自由文本', content: '最终选 B 和 D。', env: multiEnv, expected: 'B,D' },
			{
				name: '选项标点空格',
				content: '最终答案：苹果',
				env: { type: 'single', options: 'A、 苹 果\nB. 香 蕉' },
				expected: 'A、 苹 果'
			},
			{
				name: '文本最高分兜底',
				content: '最终答案：水果',
				env: { type: 'single', options: 'A. 一种水果\nB. 一种动物' },
				expected: 'A. 一种水果'
			},
			{
				name: '匹配失败留空',
				content: '两种都有可能，无法确定。',
				env: { type: 'single', options: 'A. 苹果\nB. 香蕉' },
				expected: ''
			},
			{
				name: '计算题干数值匹配',
				content: '2+3×4 = 14。',
				env: { type: 'single', title: '计算 2+3×4 等于多少？', options: 'A. 20\nB. 14\nC. 12\nD. 10' },
				expected: 'B. 14'
			},
			{
				name: '计算选项为表达式',
				content: '结果是 5',
				env: { type: 'single', title: '计算 2+3 的结果', options: 'A. 1+2\nB. 2+3\nC. 3+3' },
				expected: 'B. 2+3'
			},
			{
				name: '计算题以计算结果为准',
				content: '最终答案：B',
				env: { type: 'single', title: '计算 1+1 等于多少？', options: 'A. 2\nB. 3' },
				expected: 'A. 2'
			}
		];
		for (const item of parserCases) {
			const actual = parseAIAnswer(item.content, item.env).answer;
			assert.equal(actual, item.expected, item.name);
		}

		// 19. Base URL 规范化：根地址自动补 /v1，完整地址原样使用
		assert.equal(normalizeAIEndpoint('http://127.0.0.1:11434'), 'http://127.0.0.1:11434/v1/chat/completions');
		assert.equal(normalizeAIEndpoint('https://api.openai.com/v1/'), 'https://api.openai.com/v1/chat/completions');
		assert.equal(
			normalizeAIEndpoint('https://example.com/custom/chat/completions'),
			'https://example.com/custom/chat/completions'
		);

		console.log('✅ AI 答题器 mock 测试通过');
		console.log(`   - 共验证 ${requests.length} 次 mock 请求`);
		console.log('   - 覆盖：单选/多选/判断/填空、JSON/自由文本/多候选/计算题/标点空格/兜底/错误');
		console.log(`   - 解析器定向用例 ${parserCases.length} 条`);
	} finally {
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
}

run().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
