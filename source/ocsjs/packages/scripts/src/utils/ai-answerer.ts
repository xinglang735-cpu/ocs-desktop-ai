import type { AnswererWrapper } from '@ocsjs/core';

export const AI_ANSWERER_NAME = 'AI 模型答题';

export interface AIAnswererSettings {
	enabled: boolean;
	baseUrl: string;
	apiKey: string;
	model: string;
	vision?: boolean;
	/** 请求超时（毫秒） */
	timeout?: number;
}

/** 是否已经填好 AI 答题所需的最少信息（Base URL + 模型名） */
export function isAIAnswererReady(settings: AIAnswererSettings): boolean {
	return Boolean(settings?.enabled && String(settings.baseUrl || '').trim() && String(settings.model || '').trim());
}

/**
 * 根据设置生成一个“虚拟题库”配置。
 *
 * 它复用原答题流程的 answererWrappers 计数、缓存、搜题线程、结果面板与自动点击逻辑，
 * 但实际请求会被 core 的 defaultAnswerWrapperHandler 识别 ai 字段后转交给大模型。
 */
export function createAIAnswererWrapper(settings: AIAnswererSettings): AnswererWrapper | undefined {
	if (!isAIAnswererReady(settings)) {
		return undefined;
	}
	const baseUrl = String(settings.baseUrl).trim();
	const model = String(settings.model).trim();
	return {
		name: AI_ANSWERER_NAME,
		homepage: baseUrl,
		icon: '🤖',
		url: baseUrl,
		method: 'post',
		type: 'GM_xmlhttpRequest',
		headers: {},
		handler: '',
		ai: {
			baseUrl,
			apiKey: String(settings.apiKey || '').trim(),
			model,
			vision: Boolean(settings.vision),
			timeout: settings.timeout
		}
	};
}
