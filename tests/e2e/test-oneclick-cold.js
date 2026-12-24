/**
 * 冷启动测试：直接打开 bootstrap 页面，验证 5 秒后跳转、OCS 注入、自动打开 AI 设置。
 */
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ONE = process.argv[2] ? path.resolve(process.argv[2]) : path.join(ROOT, 'one-click');
const PROFILE = path.join(ONE, 'edge-profile');
const EXT = path.join(ONE, 'extensions', 'scriptcat-1.5.1');
const BOOT = path.join(ONE, 'ocs-bootstrap.html');
const ART = path.join(ROOT, 'e2e', 'artifacts');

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

async function main() {
  const context = await chromium.launchPersistentContext(PROFILE, {
    headless: false,
    executablePath: EDGE,
    viewport: { width: 1300, height: 900 },
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-search-engine-choice-screen',
      '--disable-features=msEdgeFirstRunExperience',
      '--disable-sync',
      '--start-maximized',
      '--new-window'
    ]
  });
  try {
    const first = context.pages()[0] || (await context.newPage());
    await first.goto(pathToFileURL(BOOT).href, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => console.log('bootstrap nav', e.message));
    await new Promise((r) => setTimeout(r, 3000));
    console.log('serviceWorkers:', context.serviceWorkers().map((w) => w.url()));
    console.log('pages at 3s:', context.pages().map((p) => p.url()));
    await new Promise((r) => setTimeout(r, 4000));
    console.log('pages at 7s:', context.pages().map((p) => p.url()));
    let setup = context.pages().find((p) => p.url().includes('ocs-setup.html'));
    if (!setup) {
      await new Promise((r) => setTimeout(r, 4000));
      setup = context.pages().find((p) => p.url().includes('ocs-setup.html'));
    }
    console.log('setup page:', setup ? setup.url() : 'NOT FOUND');
    if (!setup) throw new Error('bootstrap 未跳转到 setup 页面');
    setup.on('console', (msg) => console.log('PAGE CONSOLE:', msg.type(), msg.text().slice(0, 240)));
    const deadline = Date.now() + 20000;
    let ready = false;
    while (Date.now() < deadline) {
      const state = await setup.evaluate(() => ({
        ready: document.documentElement.hasAttribute('data-ocs-ready'),
        status: document.getElementById('statusText')?.textContent || '',
        href: location.href
      })).catch(() => null);
      if (state) console.log('state:', JSON.stringify(state));
      if (state && state.ready) { ready = true; break; }
      await new Promise((r) => setTimeout(r, 1000));
    }
    console.log('OCS ready marker:', ready, 'final url:', setup.url());
    await setup.waitForTimeout(5000);
    const cdp = await context.newCDPSession(setup);
    await cdp.send('DOM.enable');
    const doc = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    const nodes = flatten(doc.root);
    const configs = nodes.filter((n) => n.nodeName.toLowerCase() === 'config-element');
    const hasOcs = nodes.some((n) => n.nodeName.toLowerCase() === 'container-element');
    console.log('OCS container:', hasOcs, 'config elements:', configs.length);
    await setup.screenshot({ path: path.join(ART, 'one-click-cold-launch.png') });
    console.log('setup url:', setup.url());
  } finally {
    await context.close().catch(() => {});
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
