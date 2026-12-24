<template>
	<div class="ai-page">
		<div class="ai-hero">
			<div class="ai-hero-icon">
				<SparklesIcon :size="26" />
			</div>
			<div class="ai-hero-text">
				<div class="ai-title">AI 答题</div>
				<div class="ai-subtitle">
					接入任意 OpenAI 兼容大模型，给每个内置浏览器单独配置所需的 AI。配置按浏览器进程隔离，同一浏览器内的标签页共用一套设置。
				</div>
			</div>
			<a-tag
				class="ai-version-tag"
				color="arcoblue"
				size="small"
			>
				AI 定制版
			</a-tag>
		</div>

		<a-alert
			class="ai-alert"
			type="info"
		>
			<div class="ai-alert-content">
				<div>
					<b>使用顺序：</b>填写接口和模型 → 点击「保存并启用」→ 启动（或重启）对应浏览器。AI 配置在浏览器启动时注入；正在运行的浏览器修改配置后需要关闭重开才会生效。
				</div>
				<div>
					<b>隔离规则：</b>「跟随全局」使用上方全局默认；「自定义」只影响当前浏览器，其他浏览器不受影响。未启用 AI 时自动使用原有题库答题。
				</div>
			</div>
		</a-alert>

		<section class="ai-panel">
			<div class="panel-head">
				<div>
					<div class="panel-title">
						<GlobeIcon :size="17" />
						全局默认配置
					</div>
					<div class="panel-desc">所有选择「跟随全局」的浏览器都会使用这里的接口与模型。</div>
				</div>
				<a-tag
					color="gray"
					size="small"
				>
					默认
				</a-tag>
			</div>
			<AIConfigForm :config="aiStore" />
		</section>

		<section class="ai-panel">
			<div class="panel-head">
				<div>
					<div class="panel-title">
						<MonitorSmartphoneIcon :size="17" />
						按浏览器配置
					</div>
					<div class="panel-desc">
						每个浏览器可独立选择跟随全局或自定义；自定义配置只对这一个浏览器进程生效。
					</div>
				</div>
				<a-tag
					color="gray"
					size="small"
				>
					{{ browsers.length }} 个浏览器
				</a-tag>
			</div>

			<div
				v-if="browsers.length === 0"
				class="ai-empty"
			>
				<a-empty description="还没有内置浏览器">
					<a-button
						type="primary"
						size="small"
						@click="goBrowsers"
					>
						去创建浏览器
					</a-button>
				</a-empty>
			</div>

			<div
				v-else
				class="browser-ai-list"
			>
				<div
					v-for="browser in browsers"
					:key="browser.uid"
					class="browser-ai-card"
				>
					<div class="browser-ai-head">
						<div class="browser-ai-info">
							<div class="browser-ai-avatar">
								<AppWindowIcon :size="18" />
							</div>
							<div class="browser-ai-text">
								<div class="browser-ai-name">
									{{ browser.name }}
								</div>
								<div
									v-if="browser.notes"
									class="browser-ai-notes"
								>
									{{ browser.notes }}
								</div>
							</div>
						</div>
						<div class="browser-ai-mode">
							<span class="mode-label">AI 配置</span>
							<a-select
								v-model="aiStore.browsers[browser.uid].mode"
								size="small"
								style="width: 132px"
							>
								<a-option value="inherit">跟随全局</a-option>
								<a-option value="custom">自定义</a-option>
							</a-select>
						</div>
					</div>

					<template v-if="aiStore.browsers[browser.uid].mode === 'custom'">
						<div class="browser-ai-body">
							<AIConfigForm :config="aiStore.browsers[browser.uid]" />
						</div>
						<div class="browser-ai-tools">
							<a-button
								size="mini"
								type="text"
								@click="copyGlobal(browser.uid)"
							>
								<template #icon><CopyIcon /></template>
								从全局复制配置
							</a-button>
						</div>
					</template>
					<div
						v-else
						class="browser-ai-summary"
					>
						<span
							class="summary-dot"
							:class="{ on: aiStore.enabled }"
						></span>
						<span>{{ summary(aiStore) }}</span>
						<span class="summary-tip">跟随上方全局默认配置</span>
					</div>
				</div>
			</div>
		</section>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { Message } from '@arco-design/web-vue';
import {
	AppWindowIcon,
	CopyIcon,
	GlobeIcon,
	MonitorSmartphoneIcon,
	SparklesIcon
} from 'lucide-vue-next';
import type { AIConfig, BrowserAIConfig } from '@ocs-desktop/common/web';
import { store } from '../../store';
import { root } from '../../fs/folder';
import { Browser } from '../../fs/browser';
import { router } from '../../route';
import { bridge } from '../../utils/bridge';
import AIConfigForm from '../../components/AIConfigForm.vue';

const aiStore = store.render.setting.ai;

const browsers = computed(() => root().findAll((entity) => entity.type === 'browser') as Browser[]);

/** 以当前全局配置为模板生成一个浏览器自定义条目的初始值（默认仍为跟随全局） */
function createEntry(): BrowserAIConfig {
	return {
		mode: 'inherit',
		enabled: aiStore.enabled,
		baseUrl: aiStore.baseUrl,
		apiKey: aiStore.apiKey,
		model: aiStore.model,
		answerMode: aiStore.answerMode,
		sendImage: aiStore.sendImage
	};
}

/** 确保每个浏览器都有稳定存在的配置条目，避免首次切换自定义时条目缺失 */
function ensureEntries() {
	if (!aiStore.browsers) {
		aiStore.browsers = {};
	}
	for (const browser of browsers.value) {
		if (!aiStore.browsers[browser.uid]) {
			aiStore.browsers[browser.uid] = createEntry();
		}
	}
}

ensureEntries();
watch(browsers, ensureEntries);

/** 从全局配置复制一份到指定浏览器；不改变当前模式，便于先复制再微调 */
function copyGlobal(uid: string) {
	const entry = aiStore.browsers[uid];
	if (!entry) return;
	entry.enabled = aiStore.enabled;
	entry.baseUrl = aiStore.baseUrl;
	entry.apiKey = aiStore.apiKey;
	entry.model = aiStore.model;
	entry.answerMode = aiStore.answerMode;
	entry.sendImage = aiStore.sendImage;
	Message.success('已从全局配置复制，保存并启用后重启对应浏览器生效');
}

/** 配置摘要（用于跟随全局时的展示） */
function summary(config: AIConfig): string {
	if (!config.enabled) {
		return '未启用 AI，浏览器将使用题库答题';
	}
	const mode = config.answerMode === 'both' ? '题库 + AI' : '仅 AI';
	const model = config.model?.trim() || '未填写模型';
	return `${mode} · ${model}`;
}

function goBrowsers() {
	router.push('/browsers');
	store.render.state.title = 'OCS桌面版 - 浏览器列表';
	bridge.win.setTitle('OCS桌面版 - 浏览器列表');
}

onMounted(() => {
	ensureEntries();
	store.render.state.title = 'OCS桌面版 - AI 答题';
	bridge.win.setTitle('OCS桌面版 - AI 答题');
});
</script>

<style scoped lang="less">
.ai-page {
	max-width: 980px;
	margin: 0 auto;
	padding: 18px 24px 36px;
}

.ai-hero {
	display: flex;
	align-items: center;
	gap: 14px;
	padding: 4px 2px 18px;
}

.ai-hero-icon {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 52px;
	height: 52px;
	border-radius: 16px;
	color: #fff;
	background: linear-gradient(135deg, #4f8cff 0%, #7c5cff 100%);
	box-shadow: 0 8px 20px rgba(79, 140, 255, 0.28);
	flex-shrink: 0;
}

.ai-hero-text {
	flex: 1;
	min-width: 0;
}

.ai-title {
	font-size: 22px;
	font-weight: 600;
	line-height: 1.3;
	color: var(--color-text-1, #1d2129);
}

.ai-subtitle {
	margin-top: 4px;
	font-size: 13px;
	line-height: 1.7;
	color: var(--color-text-3, #86909c);
}

.ai-version-tag {
	flex-shrink: 0;
}

.ai-alert {
	margin-bottom: 16px;
	border-radius: 12px;
}

.ai-alert-content {
	display: flex;
	flex-direction: column;
	gap: 4px;
	font-size: 13px;
	line-height: 1.7;
}

.ai-panel {
	margin-bottom: 16px;
	padding: 18px 20px 20px;
	border-radius: 16px;
	background: var(--color-bg-2, #fff);
	border: 1px solid var(--color-border-2, #e5e6eb);
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03), 0 4px 14px rgba(0, 0, 0, 0.04);
}

.panel-head {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 16px;
}

.panel-title {
	display: flex;
	align-items: center;
	gap: 7px;
	font-size: 15px;
	font-weight: 600;
	color: var(--color-text-1, #1d2129);
}

.panel-desc {
	margin-top: 4px;
	font-size: 12px;
	line-height: 1.6;
	color: var(--color-text-3, #86909c);
}

.ai-empty {
	padding: 8px 0 4px;
}

.browser-ai-list {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.browser-ai-card {
	border: 1px solid var(--color-border-2, #e5e6eb);
	border-radius: 14px;
	padding: 14px 16px 12px;
	background: var(--color-fill-1, #f7f8fa);
}

.browser-ai-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 16px;
}

.browser-ai-info {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
}

.browser-ai-avatar {
	display: flex;
	align-items: center;
	justify-content: center;
	width: 36px;
	height: 36px;
	border-radius: 10px;
	color: var(--primary-6, #165dff);
	background: var(--primary-1, #e8f3ff);
	flex-shrink: 0;
}

.browser-ai-text {
	min-width: 0;
}

.browser-ai-name {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 14px;
	font-weight: 500;
	color: var(--color-text-1, #1d2129);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.browser-ai-notes {
	margin-top: 2px;
	font-size: 12px;
	color: var(--color-text-3, #86909c);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.browser-ai-mode {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
}

.mode-label {
	font-size: 12px;
	color: var(--color-text-3, #86909c);
}

.browser-ai-body {
	margin-top: 14px;
	padding: 14px 16px;
	border-radius: 12px;
	background: var(--color-bg-2, #fff);
	border: 1px solid var(--color-border-2, #e5e6eb);
}

.browser-ai-tools {
	display: flex;
	justify-content: flex-end;
	margin-top: 6px;
}

.browser-ai-summary {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-top: 12px;
	padding: 9px 12px;
	border-radius: 10px;
	background: var(--color-bg-2, #fff);
	border: 1px dashed var(--color-border-2, #e5e6eb);
	font-size: 12px;
	color: var(--color-text-2, #4e5969);
}

.summary-dot {
	width: 8px;
	height: 8px;
	border-radius: 50%;
	background: var(--color-text-4, #c9cdd4);
	flex-shrink: 0;
}

.summary-dot.on {
	background: rgb(var(--success-6, 0, 180, 42));
	box-shadow: 0 0 0 3px rgba(0, 180, 42, 0.12);
}

.summary-tip {
	margin-left: auto;
	color: var(--color-text-3, #86909c);
	flex-shrink: 0;
}

@media (max-width: 720px) {
	.ai-page {
		padding: 14px 14px 28px;
	}

	.browser-ai-head {
		align-items: flex-start;
		flex-direction: column;
	}

	.browser-ai-mode {
		width: 100%;
		justify-content: space-between;
	}

	.browser-ai-summary {
		flex-wrap: wrap;
	}

	.summary-tip {
		margin-left: 16px;
	}
}
</style>
