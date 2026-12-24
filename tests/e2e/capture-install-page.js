/**
 * 在“只装了 ScriptCat、尚未安装 OCS”的干净 profile 里截取首次安装页。
 * 仅用于教程素材，不参与 E2E 断言。
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const { server, PORT } = require('./mock-server');

const ROOT = __dirname;
const CHROME = path.join(ROOT, 'chrome', 'chrome-win64', 'chrome.exe');
const EXT = path.join(ROOT, 'extensions', 'scriptcat-1.5.1');
const PROFILE = path.join(ROOT, 'profile-tutorial-install');
const OUT = path.join(ROOT, 'artifacts');
const SCRIPT_URL = `http://127.0.0.1:${PORT}/ocs.user.js`;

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
  await page.evaluate(() => {
    const manager = document.querySelector('extensions-manager');
    const toolbar = manager && manager.shadowRoot && manager.shadowRoot.querySelector('extensions-toolbar');
    const toggle = toolbar && toolbar.shadowRoot && toolbar.shadowRoot.querySelector('#devMode');
    if (toggle && !toggle.checked) toggle.click();
  });
  await page.waitForTimeout(1000);
}

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  console.log('fresh install profile:', PROFILE);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, '127.0.0.1', resolve);
  });

  let context = await launch();
  await enableDeveloperMode(context);
  await context.close();

  context = await launch();
  try {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    const trigger = await context.newPage();
    await trigger.goto(SCRIPT_URL, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((error) => {
      console.log('script url nav:', error.message);
    });
    let installPage;
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      installPage = context.pages().find((item) => item.url().includes('/src/install.html'));
      if (installPage) break;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    if (!installPage) {
      console.log('pages:', context.pages().map((item) => item.url()));
      throw new Error('未出现 ScriptCat 安装页');
    }
    await installPage.waitForTimeout(1500);
    await installPage.screenshot({ path: path.join(OUT, 'tutorial-03-scriptcat-install.png') });
    console.log('captured fresh install page:', installPage.url());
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
