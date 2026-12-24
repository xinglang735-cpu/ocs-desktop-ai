/* eslint-disable no-undef, max-len */
/// <reference path="./global.d.ts" />

// 环境检测
if (
	[
		'GM_getTab',
		'GM_saveTab',
		'GM_setValue',
		'GM_getValue',
		'unsafeWindow',
		'GM_listValues',
		'GM_deleteValue',
		'GM_notification',
		'GM_xmlhttpRequest',
		'GM_getResourceText',
		'GM_addValueChangeListener',
		'GM_removeValueChangeListener'
	].some((api) => typeof Reflect.get(globalThis, api) === 'undefined')
) {
	const open = confirm(
		`OCS网课脚本不支持当前的脚本管理器（${GM_info.scriptHandler}）。` +
			'请前往 https://docs.ocsjs.com/docs/script 下载指定的脚本管理器，例如 “Scriptcat 脚本猫” 或者 “Tampermonkey 油猴”'
	);

	if (open) {
		window.location.href = 'https://docs.ocsjs.com/docs/script';
	}
	return;
}

const { start, definedProjects, CommonProject, RenderScript, logoSvg } = OCS;

const infos = GM_info;

(function () {
	'use strict';

	// 一键部署器用它判断脚本是否已经注入（本地配置页首次冷启动时可能需要自动刷新一次）
	if (self === top) {
		const markReady = () => document.documentElement?.setAttribute('data-ocs-ready', '1');
		if (document.documentElement) {
			markReady();
		} else {
			document.addEventListener('DOMContentLoaded', markReady, { once: true });
		}
	}

	const projects = definedProjects();

	// 运行脚本
	start({
		OCS_TYPE: 'main',
		projects: projects,
		renderConfig: {
			renderScript: RenderScript,
			styles: [STYLE],
			defaultPanelName: CommonProject.scripts.guide.namespace,
			title: `${logoSvg} OCS <span style="font-size: 12px; color: #969696;">v${infos.script.version}</span>`,
			edgeIcon: logoSvg,
			edgeIconVersion: infos.script.version
		},
		updatePage: 'https://docs.ocsjs.com/docs/update'
	});

	// 一键部署器的本地配置页：自动切到“通用-全局设置”，并把 AI 答题区域滚动到视野内
	if (new URLSearchParams(location.search).has('ocs_ai_setup')) {
		const target = CommonProject.scripts.settings;
		target.projectName = CommonProject.name;
		let attempts = 0;
		const timer = setInterval(() => {
			try {
				// 一键配置页的布局：面板固定在左侧，右侧留给引导说明
				RenderScript.methods.setPosition?.(20, 20);
				RenderScript.methods.normal?.();
				RenderScript.methods.pin?.(target);
				if (target.panel && OCS.$elements?.currentScriptPanel === target.panel) {
					clearInterval(timer);
					// 一键配置默认选中“仅使用 AI 大模型”，展开 Base URL / API Key / 模型名
					if (target.cfg.aiAnswerMode === 'question-bank') {
						target.cfg.aiAnswerMode = 'ai';
					}
					setTimeout(() => {
						try {
							const configs = Array.from(target.panel?.configsContainer?.querySelectorAll('config-element') || []);
							const findConfig = (key) =>
								configs.find((element) => String(element.key || element.getAttribute('key') || '').endsWith(key));
							const element = findConfig('aiBaseUrl') || findConfig('aiAnswerMode');
							element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
						} catch (error) {
							console.error(error);
						}
					}, 1000);
					return;
				}
			} catch (error) {
				console.error(error);
			}
			if (++attempts > 80) clearInterval(timer);
		}, 250);
	}
})();
