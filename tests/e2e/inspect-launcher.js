/**
 * 连接真实启动器（带 remote-debugging-port）启动的 Edge，检查实际布局。
 */
const path = require('path');
const { chromium } = require('playwright-core');

const ART = path.join(__dirname, 'artifacts');

(async () => {
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  try {
    const contexts = browser.contexts();
    console.log('contexts:', contexts.length);
    let pages = contexts.flatMap((c) => c.pages());
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline && !pages.some((p) => p.url().includes('ocs-setup.html'))) {
      await new Promise((r) => setTimeout(r, 500));
      pages = contexts.flatMap((c) => c.pages());
    }
    console.log('pages:', pages.map((p) => p.url()));
    const page = pages.find((p) => p.url().includes('ocs-setup.html'));
    if (!page) throw new Error('setup page not found');
    await page.waitForTimeout(3000);
    const metrics = await page.evaluate(() => {
      const wrap = document.querySelector('.wrap');
      const card = document.querySelector('.card');
      const r = (el) => el ? { x: Math.round(el.getBoundingClientRect().x), y: Math.round(el.getBoundingClientRect().y), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) } : null;
      return {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        outerWidth: window.outerWidth,
        outerHeight: window.outerHeight,
        dpr: window.devicePixelRatio,
        screen: { w: screen.width, h: screen.height, aw: screen.availWidth, ah: screen.availHeight },
        visual: { w: visualViewport.width, h: visualViewport.height, scale: visualViewport.scale },
        doc: { cw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight },
        media1220: matchMedia('(max-width: 1220px)').matches,
        wrap: r(wrap),
        wrapPad: wrap ? getComputedStyle(wrap).paddingLeft + ' / ' + getComputedStyle(wrap).paddingTop : null,
        card: r(card),
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        ready: document.documentElement.hasAttribute('data-ocs-ready')
      };
    });
    console.log('metrics:', JSON.stringify(metrics, null, 1));
    await page.screenshot({ path: path.join(ART, 'launcher-layout.png') });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: path.join(ART, 'launcher-layout-top.png') });
  } finally {
    await browser.close().catch(() => {});
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
