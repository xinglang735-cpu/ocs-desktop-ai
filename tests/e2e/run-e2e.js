/**
 * OCS 本地端到端验证。
 *
 * 前置：profile-install-probe 中已启用 Chrome 开发者模式，并通过 ScriptCat 1.5.1 安装了
 * dist/ocs.user.js（v5.11.0）。本脚本会复制该 profile，配置 AI 答题，然后打开模拟超星
 * 章节测验页面，验证「识别题目 → 调用 mock OpenAI 接口 → 自动选择 → 自动提交」。
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const { server, PORT, apiRequests, serverLog } = require('./mock-server');

const ROOT = __dirname;
const CHROME = path.join(ROOT, 'chrome', 'chrome-win64', 'chrome.exe');
const EXT = path.join(ROOT, 'extensions', 'scriptcat-1.5.1');
const BASELINE = path.join(ROOT, 'profile-e2e-base');
const PROFILE = path.join(ROOT, 'profile-e2e');

const ARTIFACT_DIR = path.join(ROOT, 'artifacts');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function flattenTree(root) {
  const out = [];
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node) continue;
    out.push(node);
    if (node.children) stack.push(...node.children);
    if (node.shadowRoots) stack.push(...node.shadowRoots);
    if (node.contentDocument) stack.push(node.contentDocument);
  }
  return out;
}

async function getDocument(cdp) {
  const doc = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  return flattenTree(doc.root);
}

async function resolveObject(cdp, nodeId) {
  const resolved = await cdp.send('DOM.resolveNode', { nodeId });
  return resolved.object.objectId;
}

async function callOn(cdp, objectId, functionDeclaration, args = []) {
  const result = await cdp.send('Runtime.callFunctionOn', {
    objectId,
    functionDeclaration,
    arguments: args.map((value) => ({ value })),
    returnByValue: true
  });
  if (result.exceptionDetails) {
    throw new Error(`callFunctionOn exception: ${result.exceptionDetails.text}`);
  }
  return result.result ? result.result.value : undefined;
}

async function readConfigs(cdp) {
  const nodes = await getDocument(cdp);
  const map = new Map();
  for (const node of nodes.filter((n) => n.nodeName === 'CONFIG-ELEMENT')) {
    try {
      const objectId = await resolveObject(cdp, node.nodeId);
      const info = await callOn(
        cdp,
        objectId,
        `function() {
          return {
            key: this.key,
            tag: this.tag,
            label: this.label ? this.label.textContent : null,
            value: this.value,
            display: this.style ? this.style.display : null,
            providerTag: this.provider ? this.provider.tagName : null,
            providerType: this.provider ? this.provider.getAttribute('type') : null
          };
        }`
      );
      map.set(info.key, { ...info, nodeId: node.nodeId, objectId });
    } catch (error) {
      console.log('readConfig failed:', node.nodeId, error.message);
    }
  }
  return map;
}

async function setConfigValue(cdp, config, value) {
  await callOn(
    cdp,
    config.objectId,
    `function(value) {
      this.provider.value = value;
      this.provider.dispatchEvent(new Event('input', { bubbles: true }));
      this.provider.dispatchEvent(new Event('change', { bubbles: true }));
    }`,
    [value]
  );
}

async function openSettingsPanel(cdp, page) {
  const nodes = await getDocument(cdp);
  const shortcut = nodes.find(
    (n) => n.nodeName === 'BUTTON' && (n.attributes || []).some((a) => a.includes('通用-⚙️_全局设置'))
  );
  if (shortcut) {
    const objectId = await resolveObject(cdp, shortcut.nodeId);
    await callOn(cdp, objectId, 'function(){ this.click(); }');
    await page.waitForTimeout(1200);
    return true;
  }
  console.log('settings shortcut not found');
  return false;
}

async function waitForContainer(cdp, page, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const nodes = await getDocument(cdp);
    if (nodes.some((n) => n.nodeName.toLowerCase() === 'container-element')) return true;
    await page.waitForTimeout(500);
  }
  return false;
}

async function main() {
  if (!fs.existsSync(BASELINE)) {
    throw new Error(`Baseline profile not found: ${BASELINE}`);
  }
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.cpSync(BASELINE, PROFILE, { recursive: true });
  console.log('Copied baseline profile to', PROFILE);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });
  console.log('Mock server:', `http://127.0.0.1:${PORT}`);

  const context = await chromium.launchPersistentContext(PROFILE, {
    headless: false,
    executablePath: CHROME,
    viewport: { width: 1300, height: 900 },
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-search-engine-choice-screen',
      '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable',
      '--host-resolver-rules=MAP mock.chaoxing.com 127.0.0.1'
    ]
  });

  const page = await context.newPage();
  page.on('dialog', async (dialog) => {
    console.log('PAGE DIALOG', dialog.type(), dialog.message());
    await dialog.accept().catch(() => {});
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      console.log('PAGE CONSOLE ERROR', msg.text().slice(0, 400));
    }
  });

  // 给 ScriptCat 的 MV3 service worker 留出注册 userScripts 的时间
  await page.waitForTimeout(5000);

  await page.goto(`http://mock.chaoxing.com:${PORT}/setup`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);

  const cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('Runtime.enable');

  let ocsReady = await waitForContainer(cdp, page, 15000);
  if (!ocsReady) {
    console.log('OCS container not found after first load; reloading once...');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(5000);
    ocsReady = await waitForContainer(cdp, page, 15000);
  }
  if (!ocsReady) {
    throw new Error('OCS 用户脚本未注入（找不到 container-element）。请检查 ScriptCat 中是否已安装并启用 OCS。');
  }

  const opened = await openSettingsPanel(cdp, page);
  if (!opened) throw new Error('无法打开 OCS 全局设置面板');

  let configs = await readConfigs(cdp);
  console.log('Settings loaded:', [...configs.keys()].length, 'config elements');

  const modeConfig = configs.get('common.settings.aiAnswerMode');
  if (!modeConfig) throw new Error('找不到 AI 答题方式配置项');
  await setConfigValue(cdp, modeConfig, 'ai');
  await page.waitForTimeout(800);

  configs = await readConfigs(cdp);
  const baseUrl = `http://127.0.0.1:${PORT}/v1`;
  const apiKey = 'fake-key';
  const model = 'mock-model';

  for (const [key, value] of [
    ['common.settings.aiBaseUrl', baseUrl],
    ['common.settings.aiApiKey', apiKey],
    ['common.settings.aiModel', model]
  ]) {
    const cfg = configs.get(key);
    if (!cfg) throw new Error(`找不到配置项 ${key}`);
    await setConfigValue(cdp, cfg, value);
  }
  await page.waitForTimeout(800);

  configs = await readConfigs(cdp);
  const aiFieldKeys = [
    'common.settings.aiBaseUrl',
    'common.settings.aiApiKey',
    'common.settings.aiModel'
  ];
  for (const key of aiFieldKeys) {
    const cfg = configs.get(key);
    console.log('AI field', key, { value: cfg?.value, display: cfg?.display });
  }
  if (aiFieldKeys.some((key) => !configs.get(key) || configs.get(key).display === 'none')) {
    throw new Error('AI 配置项在选择 AI 模式后仍未显示');
  }

  // 滚动到 AI 配置区并截图
  const scrollTarget = configs.get('common.settings.aiAnswerMode');
  await callOn(cdp, scrollTarget.objectId, 'function(){ this.scrollIntoView({ block: "start" }); }');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, '01-ai-settings.png') });

  // 点击“保存并启用”
  const saveCfg = configs.get('common.settings.aiSave');
  if (!saveCfg) throw new Error('找不到保存并启用按钮');
  await callOn(cdp, saveCfg.objectId, 'function(){ this.provider.click(); }');
  await page.waitForTimeout(1200);

  // 打开真实测试页（模拟超星章节测验）
  console.log('Navigating to mock Chaoxing chapter test page...');
  await page.goto(`http://mock.chaoxing.com:${PORT}/knowledge/cards`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, '02-question-page.png') });

  let finalState = null;
  let selectedShot = false;
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    finalState = await page.evaluate(() => ({
      ...window.__mockState,
      iframeInputs: (() => {
        const iframe = document.querySelector('#question-frame');
        const doc = iframe && iframe.contentDocument;
        if (!doc) return [];
        return [...doc.querySelectorAll('input[type="radio"]')].map((input) => ({
          value: input.value,
          checked: input.checked,
          checkedAttr: input.getAttribute('checked')
        }));
      })(),
      submittedText: document.querySelector('#question-frame')?.contentDocument?.getElementById('submitted-status')?.textContent,
      confirmedText: document.querySelector('#question-frame')?.contentDocument?.getElementById('confirmed-status')?.textContent
    }));
    if (finalState.selected.length && !selectedShot) {
      selectedShot = true;
      await page.screenshot({ path: path.join(ARTIFACT_DIR, '03-answer-selected.png') });
    }
    if (finalState.submitted && finalState.confirmed) break;
    await page.waitForTimeout(300);
  }

  await page.screenshot({ path: path.join(ARTIFACT_DIR, '04-submitted.png') });

  const apiSummary = apiRequests.map((request) => ({
    authorization: request.headers.authorization,
    model: request.body?.model,
    messageCount: Array.isArray(request.body?.messages) ? request.body.messages.length : 0,
    promptHasQuestion: JSON.stringify(request.body?.messages || []).includes('1 + 1'),
    promptHasOptions: JSON.stringify(request.body?.messages || []).includes('2') && JSON.stringify(request.body?.messages || []).includes('3'),
    responseContent: request.responseContent,
    messagePreview: JSON.stringify(request.body?.messages || []).slice(0, 500)
  }));

  const result = {
    timestamp: new Date().toISOString(),
    userscriptVersion: '5.11.0',
    scriptManager: 'ScriptCat 1.5.1',
    chrome: 'Chrome for Testing 137.0.7151.55',
    config: { mode: 'ai', baseUrl, model, apiKey: '(fake)' },
    finalState,
    apiRequests: apiSummary,
    assertions: {
      selectedCorrectOption: Array.isArray(finalState?.selected) && finalState.selected.length === 1 && finalState.selected[0] === '2',
      radioAChecked: Array.isArray(finalState?.iframeInputs) && finalState.iframeInputs.some((i) => i.value === 'A' && i.checked),
      submitted: finalState?.submitted === true,
      confirmed: finalState?.confirmed === true,
      apiCalledWithFakeKey: apiSummary.some((request) => request.authorization === 'Bearer fake-key'),
      apiCalledWithMockModel: apiSummary.some((request) => request.model === 'mock-model'),
      apiPromptContainsQuestion: apiSummary.some((request) => request.promptHasQuestion),
      apiPromptContainsOptions: apiSummary.some((request) => request.promptHasOptions),
      apiReturnedReasoningText: apiSummary.some((request) => /最终答案|故选/.test(request.responseContent || ''))
    },
    screenshots: [
      '01-ai-settings.png',
      '02-question-page.png',
      '03-answer-selected.png',
      '04-submitted.png'
    ],
    serverLog
  };

  fs.writeFileSync(path.join(ARTIFACT_DIR, 'result.json'), JSON.stringify(result, null, 2));
  console.log('RESULT', JSON.stringify(result, null, 2));

  const failed = Object.entries(result.assertions).filter(([, value]) => value !== true);
  await context.close();
  server.close();
  if (failed.length) {
    console.error('E2E FAILED assertions:', failed);
    process.exit(1);
  }
  console.log('E2E PASSED');
}

main().catch(async (error) => {
  console.error(error);
  try {
    server.close();
  } catch {}
  process.exit(1);
});
