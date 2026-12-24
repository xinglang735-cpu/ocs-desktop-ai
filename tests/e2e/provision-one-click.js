/**
 * 生成一键部署器的 Edge 浏览器配置（profile）：
 * - 加载内置 ScriptCat 扩展
 * - 开启“允许用户脚本”
 * - 安装最终版 dist/ocs.user.js
 * - 验证本地 ocs-setup.html 能自动打开 OCS 的 AI 答题设置
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const { server, PORT } = require('./mock-server');

const ROOT = path.resolve(__dirname, '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ONE = path.join(ROOT, 'one-click');
const PROFILE = path.join(ONE, 'edge-profile');
const EXT = path.join(ONE, 'extensions', 'scriptcat-1.5.1');
const SETUP = path.join(ONE, 'ocs-setup.html');
const ART = path.join(ROOT, 'e2e', 'artifacts');
const ARGS = [
  `--disable-extensions-except=${EXT}`,
  `--load-extension=${EXT}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-search-engine-choice-screen',
  '--disable-features=msEdgeFirstRunExperience'
];

async function wait(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function flatten(root) {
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

async function launch() {
  return chromium.launchPersistentContext(PROFILE, {
    headless: false,
    executablePath: EDGE,
    viewport: { width: 1300, height: 900 },
    args: ARGS
  });
}

async function main() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });

  // 1. 打开脚本猫详情页，开启“允许用户脚本”
  let context = await launch();
  try {
    await wait(5000);
    const page = await context.newPage();
    await page.goto('edge://extensions/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await wait(3000);
    await page.mouse.click(464, 216);
    await wait(2500);
    const detail = context.pages().find((p) => p.url().includes('edge://extensions/?id='));
    if (!detail) throw new Error('未打开 ScriptCat 详情页');
    await detail.waitForTimeout(1500);
    await detail.mouse.click(1149, 504);
    await wait(2500);
    console.log('enabled allow user scripts');
  } finally {
    await context.close().catch(() => {});
  }

  // 2. 安装 OCS
  context = await launch();
  try {
    await wait(5000);
    console.log('serviceWorkers:', context.serviceWorkers().map((w) => w.url()));
    const trigger = await context.newPage();
    await trigger.goto(`http://127.0.0.1:${PORT}/ocs.user.js`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => console.log('trigger nav', e.message));
    let installPage;
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      installPage = context.pages().find((p) => p.url().includes('/src/install.html'));
      if (installPage) break;
      await wait(300);
    }
    if (!installPage) throw new Error('未出现 ScriptCat 安装页');
    await installPage.waitForTimeout(1000);
    const btn = installPage.locator('button', { hasText: /^安装$/ }).first();
    await btn.waitFor({ state: 'visible', timeout: 30000 });
    await btn.click();
    await installPage.waitForTimeout(4000);
    console.log('installed OCS; pages:', context.pages().map((p) => p.url()));

    // 3. 打开本地 setup 页面，验证 OCS 注入 + 自动打开 AI 设置
    const setupUrl = `file:///${SETUP.replace(/\\/g, '/')}?ocs_ai_setup=1`;
    const setup = await context.newPage();
    setup.on('console', (msg) => console.log('PAGE CONSOLE:', msg.type(), msg.text().slice(0, 300)));
    await setup.goto(setupUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => console.log('setup nav', e.message));
    await wait(12000);
    const cdp = await context.newCDPSession(setup);
    await cdp.send('DOM.enable');
    const doc = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const nodes = flatten(doc.root);
    const hasOcs = nodes.some((n) => n.nodeName.toLowerCase() === 'container-element');
    const configNodes = nodes.filter((n) => n.nodeName.toLowerCase() === 'config-element');
    const keys = configNodes.map((n) => {
      const attrs = n.attributes || [];
      const i = attrs.indexOf('key');
      return i >= 0 ? attrs[i + 1] : '';
    });
    console.log('OCS injected:', hasOcs, 'config count:', configNodes.length);
    console.log('AI config keys:', keys.filter((k) => /ai/i.test(k)).join(', '));
    const baseNode = configNodes.find((n) => {
      const attrs = n.attributes || [];
      return attrs.includes('common.settings.aiBaseUrl');
    });
    console.log('AI Base URL node found:', !!baseNode);
    if (baseNode) {
      const resolved = await cdp.send('DOM.resolveNode', { nodeId: baseNode.nodeId });
      const info = await cdp.send('Runtime.callFunctionOn', {
        objectId: resolved.object.objectId,
        functionDeclaration: 'function(){ const r=this.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height,visible:r.width>0&&r.height>0}; }',
        returnByValue: true
      });
      console.log('AI Base URL rect:', JSON.stringify(info.result.value));
    }
    console.log('ready marker:', await setup.evaluate(() => document.documentElement.getAttribute('data-ocs-ready')));
    await setup.screenshot({ path: path.join(ART, 'one-click-setup-test.png') });
    console.log('setup page url:', setup.url());
  } finally {
    await context.close().catch(() => {});
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  try {
    server.close();
  } catch {}
  process.exit(1);
});
