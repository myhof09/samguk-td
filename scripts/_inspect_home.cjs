const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.goto('http://localhost:5196');
  await p.waitForSelector('#ohquick', { timeout: 20000 });
  await p.waitForTimeout(1200);
  await p.screenshot({ path: 'shots/_inspect_home.png' });
  const info = await p.evaluate(() => {
    const el = document.querySelector('.onehome');
    const out = [];
    let n = el;
    for (let i = 0; n && i < 5; i++, n = n.parentElement) {
      const c = getComputedStyle(n);
      out.push({ tag: n.tagName, cls: n.className, id: n.id, bg: c.backgroundColor, bgImg: c.backgroundImage.slice(0,80), border: c.border, radius: c.borderRadius, w: Math.round(n.getBoundingClientRect().width), h: Math.round(n.getBoundingClientRect().height) });
    }
    return out;
  });
  console.log(JSON.stringify(info, null, 2));
  await b.close();
})();
