<template>
	<div class="ai-config-form">
		<div class="form-row form-row-inline">
			<div class="form-label">启用 AI 答题</div>
			<div class="form-control-inline">
				<a-switch v-model="config.enabled" />
				<span class="form-hint">关闭后该配置自动回退到题库答题</span>
			</div>
		</div>

		<div class="form-row">
			<div class="form-label">
				Base URL
				<a-tooltip content="OpenAI 兼容接口地址。填写 https://api.openai.com/v1 这类以 /v1 结尾的地址，或完整的 .../chat/completions 地址。">
					<span class="help-dot">?</span>
				</a-tooltip>
			</div>
			<a-input
				v-model="config.baseUrl"
				placeholder="例如 https://api.openai.com/v1"
				allow-clear
			/>
		</div>

		<div class="form-grid">
			<div class="form-row">
				<div class="form-label">API Key</div>
				<a-input
					v-model="config.apiKey"
					type="password"
					placeholder="sk-..."
					allow-clear
				/>
			</div>
			<div class="form-row">
				<div class="form-label">模型名</div>
				<a-input
					v-model="config.model"
					placeholder="例如 deepseek-chat、gpt-4o-mini"
					allow-clear
				/>
			</div>
		</div>

		<div class="form-grid">
			<div class="form-row">
				<div class="form-label">答题方式</div>
				<a-select v-model="config.answerMode">
					<a-option value="ai">仅使用 AI 大模型（推荐）</a-option>
					<a-option value="both">题库 + AI 同时作答</a-option>
				</a-select>
			</div>
			<div class="form-row form-row-inline">
				<div class="form-label">
					发送题目图片
					<a-tooltip content="开启后会把题目中的图片作为 image_url 发送给模型；需要模型支持视觉输入，普通文本模型请保持关闭。">
						<span class="help-dot">?</span>
					</a-tooltip>
				</div>
				<div class="form-control-inline">
					<a-switch v-model="config.sendImage" />
					<span class="form-hint">需视觉模型</span>
				</div>
			</div>
		</div>

		<div class="form-footer">
			<div class="form-note">
				API Key 仅保存在本机加密配置中；修改后需重启对应浏览器才会生效。
			</div>
			<div class="form-actions">
				<a-button
					size="small"
					:loading="testing"
					@click="onTest"
				>
					<template #icon><PlugZapIcon /></template>
					测试连接
				</a-button>
				<a-button
					type="primary"
					size="small"
					@click="onSave"
				>
					<template #icon><CheckIcon /></template>
					保存并启用
				</a-button>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { Message } from '@arco-design/web-vue';
import { CheckIcon, PlugZapIcon } from 'lucide-vue-next';
import type { AIConfig } from '@ocs-desktop/common/web';
import { bridge } from '../utils/bridge';

const props = defineProps<{
	config: AIConfig;
}>();

const testing = ref(false);

function validate(): boolean {
	if (!props.config.baseUrl.trim()) {
		Message.warning('请先填写 Base URL');
		return false;
	}
	if (!props.config.model.trim()) {
		Message.warning('请先填写模型名');
		return false;
	}
	return true;
}

async function onTest() {
	if (!validate()) return;
	testing.value = true;
	try {
		const result = await bridge.methods.testAI({
			baseUrl: props.config.baseUrl.trim(),
			apiKey: props.config.apiKey.trim(),
			model: props.config.model.trim()
		});
		if (result?.ok) {
			Message.success(result.message || '连接成功');
		} else {
			Message.error(result?.message || '连接失败，请检查接口地址、密钥和模型名');
		}
	} catch (e: any) {
		Message.error('连接测试失败：' + (e?.message || e));
	} finally {
		testing.value = false;
	}
}

function onSave() {
	if (!validate()) return;
	props.config.enabled = true;
	Message.success('AI 配置已启用并保存，重启对应浏览器后生效');
}
</script>

<style scoped lang="less">
.ai-config-form {
	display: flex;
	flex-direction: column;
	gap: 14px;
}

.form-row {
	display: flex;
	flex-direction: column;
	gap: 6px;
	min-width: 0;
}

.form-row-inline {
	flex-direction: row;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
}

.form-grid {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 14px;
}

.form-label {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 13px;
	font-weight: 500;
	color: var(--color-text-1, #1d2129);
}

.form-control-inline {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
}

.form-hint {
	font-size: 12px;
	color: var(--color-text-3, #86909c);
}

.help-dot {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 15px;
	height: 15px;
	border-radius: 50%;
	background: var(--color-fill-3, #f2f3f5);
	color: var(--color-text-3, #86909c);
	font-size: 11px;
	font-weight: 600;
	cursor: help;
	user-select: none;
}

.form-footer {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
	padding-top: 2px;
}

.form-note {
	font-size: 12px;
	line-height: 1.6;
	color: var(--color-text-3, #86909c);
}

.form-actions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
}

@media (max-width: 720px) {
	.form-grid {
		grid-template-columns: 1fr;
	}

	.form-row-inline {
		align-items: flex-start;
		flex-direction: column;
	}

	.form-footer {
		align-items: flex-start;
		flex-direction: column;
	}

	.form-actions {
		align-self: flex-end;
	}
}
</style>
