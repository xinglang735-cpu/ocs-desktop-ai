/**
 * 为教程截取 ScriptCat 面板 / 安装页 / Chrome 扩展开关截图。
 * 仅用于打包教程素材，不参与 E2E 断言。
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const { server, PORT } = require('./mock-server');

const ROOT = __dirname;
const CHROME = path.join(ROOT, 'chrome', 'chrome-win64', 'chrome.exe');
const EXT = path.join(ROOT, 'extensions', 'scriptcat-1.5.1');
const BASE = path.join(ROOT, 'profile-e2e-base');
const PROFILE = path.join(ROOT, 'profile-tutorial');
const OUT = path.join(ROOT, 'artifacts');

const ARGS = [
  `--disable-extensions-except=${EXT}`,
  `--load-extension=${EXT}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-search-engine-choice-screen',
  '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable',
  '--host-resolver-rules=MAP mock.chaoxing.com 127.0.0.1'
];

const SCRIPT_URL = `http://127.0.0.1:${PORT}/ocs.user.js`;
const OPTIONS_URL = 'chrome-extension://jaijoahgbjmjhkildngpbmeaojecgjob/src/options.html';

async function launch() {
  return chromium.launchPersistentContext(PROFILE, {
    headless: false,
    executablePath: CHROME,
    viewport: { width: 1300, height: 900 },
    args: ARGS
  });
}

async function waitForInstallPage(context, timeout = 20000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const page = context.pages().find((item) => item.url().includes('/src/install.html'));
    if (page) return page;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return undefined;
}

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.cpSync(BASE, PROFILE, { recursive: true });
  console.log('tutorial profile:', PROFILE);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });

  const context = await launch();
  try {
    await new Promise((resolve) => setTimeout(resolve, 5000));

    // 1. Chrome 扩展页：确认 ScriptCat 已启用，并展示开发者模式入口
    const extensionsPage = await context.newPage();
    await extensionsPage.goto('chrome://extensions/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await extensionsPage.waitForTimeout(2000);
    await extensionsPage.screenshot({ path: path.join(OUT, 'tutorial-01-chrome-extensions.png') });
    console.log('captured chrome extensions');

    // 2. ScriptCat 脚本管理面板（OCS 已安装）
    const optionsPage = await context.newPage();
    await optionsPage.goto(OPTIONS_URL, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((error) => {
      console.log('options nav:', error.message);
    });
    await optionsPage.waitForTimeout(3000);
    console.log('options page url:', optionsPage.url(), 'title:', await optionsPage.title().catch(() => ''));
    // 首次打开会弹出欢迎引导，点“稍后再说”让脚本列表完整露出
    const laterButton = optionsPage.getByRole('button', { name: '稍后再说' });
    if (await laterButton.isVisible().catch(() => false)) {
      await laterButton.click();
      await optionsPage.waitForTimeout(800);
    }
    await optionsPage.screenshot({ path: path.join(OUT, 'tutorial-02-scriptcat-dashboard.png') });
    console.log('captured scriptcat dashboard');

    // 3. 从脚本 URL 打开 ScriptCat 安装页
    const installTrigger = await context.newPage();
    await installTrigger.goto(SCRIPT_URL, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((error) => {
      console.log('script url nav:', error.message);
    });
    const installPage = await waitForInstallPage(context);
    if (!installPage) {
      console.log('pages:', context.pages().map((item) => item.url()));
      throw new Error('未出现 ScriptCat 安装页');
    }
    await installPage.waitForTimeout(1500);
    await installPage.screenshot({ path: path.join(OUT, 'tutorial-03-scriptcat-install.png') });
    console.log('captured install page:', installPage.url());
  } finally {
    await context.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  try {
    server.close();
  } catch {}
  process.exit(1);
});
