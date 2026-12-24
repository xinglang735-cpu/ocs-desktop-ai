/**
 * 准备一个干净、可重复使用的 Chrome 测试 profile：
 * 1. 加载 ScriptCat 1.5.1，并开启开发者模式（Chrome 137 用开发者模式允许 userScripts）
 * 2. 重启 Chrome
 * 3. 访问本地 /ocs.user.js，在 ScriptCat 安装页点击“安装”
 * 4. 打开 mock 页面确认 OCS 面板已注入
 *
 * 产物：profile-e2e-base/
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const { server, PORT } = require('./mock-server');

const ROOT = __dirname;
const CHROME = path.join(ROOT, 'chrome', 'chrome-win64', 'chrome.exe');
const EXT = path.join(ROOT, 'extensions', 'scriptcat-1.5.1');
const PROFILE = path.join(ROOT, 'profile-e2e-base');

const ARGS = [
  `--disable-extensions-except=${EXT}`,
  `--load-extension=${EXT}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-search-engine-choice-screen',
  '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable',
  '--host-resolver-rules=MAP mock.chaoxing.com 127.0.0.1'
];

async function launch() {
  return chromium.launchPersistentContext(PROFILE, {
    headless: false,
    executablePath: CHROME,
    viewport: { width: 1300, height: 900 },
    args: ARGS
  });
}

async function enableDeveloperMode(context) {
  const page = context.pages()[0] || (await context.newPage());
  await page.goto('chrome://extensions/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const state = await page.evaluate(() => {
    const manager = document.querySelector('extensions-manager');
    const toolbar = manager && manager.shadowRoot && manager.shadowRoot.querySelector('extensions-toolbar');
    const toggle = toolbar && toolbar.shadowRoot && toolbar.shadowRoot.querySelector('#devMode');
    if (!toggle) return { found: false };
    const before = toggle.checked;
    if (!before) toggle.click();
    return { found: true, before, after: toggle.checked };
  });
  console.log('developer mode:', state);
  if (!state.found) throw new Error('找不到 chrome://extensions 的开发者模式开关');
  await page.waitForTimeout(1000);
}

async function installUserscript(context) {
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${PORT}/ocs.user.js`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((error) => {
    console.log('navigate script url:', error.message);
  });

  let installPage;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    installPage = context.pages().find((p) => p.url().includes('/src/install.html'));
    if (installPage) break;
    await page.waitForTimeout(300);
  }
  if (!installPage) {
    console.log('pages:', context.pages().map((p) => p.url()));
    throw new Error('未出现 ScriptCat 安装页');
  }
  console.log('install page:', installPage.url());
  const installButton = installPage.locator('button', { hasText: /^安装$/ }).first();
  await installButton.waitFor({ state: 'visible', timeout: 30000 });
  console.log('click install');
  await installButton.click();
  await installPage.waitForTimeout(3000);
  console.log('after install pages:', context.pages().map((p) => p.url()));
}

async function verifyOcsPanel(context) {
  // 给 ScriptCat 的 MV3 service worker 留出注册 userScripts 的时间
  await new Promise((resolve) => setTimeout(resolve, 5000));
  const page = await context.newPage();
  await page.goto(`http://mock.chaoxing.com:${PORT}/setup`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const doc = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const stack = [doc.root];
    let found = false;
    while (stack.length) {
      const node = stack.pop();
      if (!node) continue;
      if (node.nodeName.toLowerCase() === 'container-element') {
        found = true;
        break;
      }
      if (node.children) stack.push(...node.children);
      if (node.shadowRoots) stack.push(...node.shadowRoots);
    }
    if (found) {
      console.log('OCS UI container found. Script installed and running.');
      return;
    }
    await page.waitForTimeout(500);
  }
  throw new Error('安装后未检测到 OCS 面板（container-element）');
}

(async () => {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  console.log('Creating clean profile:', PROFILE);

  // 第一次启动：开启开发者模式
  let context = await launch();
  await enableDeveloperMode(context);
  await context.close();
  console.log('closed first launch');

  // 第二次启动：安装用户脚本
  context = await launch();
  await new Promise((resolve) => setTimeout(resolve, 4000));
  await installUserscript(context);
  await verifyOcsPanel(context);
  await context.close();
  server.close();
  console.log('Profile ready:', PROFILE);
})().catch((error) => {
  console.error(error);
  try {
    server.close();
  } catch {}
  process.exit(1);
});
