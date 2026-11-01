// Phone-landscape fill check: node scripts/fillshots.cjs [url=http://localhost:5196] -> shots/fill/<w>x<h>.png
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const URL = process.argv[2] ?? 'http://localhost:5196';
const OUT = path.join(__dirname, '..', 'shots', 'fill');
fs.mkdirSync(OUT, { recursive: true });
const SIZES = [[2400, 1080, 3], [2340, 1080, 3], [844, 390, 2]]; // css px (w, h) x dpr; the 2400/2340 are the physical px of long phones
(async () => {
  const b = await chromium.launch();
  for (const [pw, ph, dpr] of SIZES) {
    const w = Math.round(pw / (pw > 1000 ? 2.75 : 1)), h = Math.round(ph / (pw > 1000 ? 2.75 : 1)); // 2400x1080 px at 2.75 dpr = 873x393 css
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: pw > 1000 ? 2.75 : 2, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    await p.addInitScript(() => localStorage.setItem('samguk-nick', '테스트'));
    if (process.env.INSETS) await p.addInitScript((v) => (window.__insets = v), JSON.parse(process.env.INSETS)); // a notch: {l,r,t,b} css px
    await p.goto(URL);
    await p.waitForSelector('#tgo', { timeout: 20000 });
    await p.waitForTimeout(1000);
    await p.screenshot({ path: path.join(OUT, `${pw}x${ph}_title.png`) });
    await p.tap('#tgo');
    await p.waitForSelector('#ohplay');
    await p.tap('#ohplay');
    await p.waitForSelector('#ohsolo');
    await p.tap('#ohsolo');
    await p.waitForFunction(() => window.td && window.td.sim);
    await p.waitForTimeout(2500);
    await p.screenshot({ path: path.join(OUT, `${pw}x${ph}${process.env.INSETS ? '_notch' : ''}.png`) });
    const info = await p.evaluate(() => ({ iw: innerWidth, ih: innerHeight, stage: document.getElementById('stage').getBoundingClientRect().toJSON(), canvas: document.querySelector('#game canvas').getBoundingClientRect().toJSON(), cls: document.documentElement.className }));
    console.log(pw, ph, JSON.stringify(info));
    await ctx.close();
  }
  await b.close();
})();
