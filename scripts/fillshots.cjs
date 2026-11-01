// Phone-landscape layout check (both builds share it): each map at 2400x1080 / 2340x1080 (2.75 dpr) and 844x390, the
// default view and fully zoomed out.  node scripts/fillshots.cjs [url=http://localhost:5196] -> shots/fill/
//   INSETS='{"l":47,"r":0,"t":0,"b":14}' simulates a notch (css px, window.__insets in src/game/stage.ts)
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const fs = require('node:fs');
const path = require('node:path');
const URL = process.argv[2] ?? 'http://localhost:5196';
const OUT = path.join(__dirname, '..', 'shots', 'fill');
fs.mkdirSync(OUT, { recursive: true });
const SIZES = [['2400x1080', 873, 393, 2.75], ['2340x1080', 851, 393, 2.75], ['844x390', 844, 390, 2]];
const MODES = (process.env.MODES ?? 'solo,coop,vs,coop4').split(',');
const Q = { solo: '?solo', coop: '?dev=1', vs: '?vs', coop4: '?coop4' };
(async () => {
  const b = await chromium.launch();
  for (const [name, w, h, dpr] of SIZES) {
    for (const m of MODES) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      await p.addInitScript(() => localStorage.setItem('samguk-nick', '테스트'));
      if (process.env.INSETS) await p.addInitScript((v) => (window.__insets = v), JSON.parse(process.env.INSETS));
      await p.goto(URL + Q[m]);
      await p.waitForFunction(() => window.td && window.td.sim && window.__cam, { timeout: 30000 });
      await p.waitForTimeout(2000);
      const tag = `${name}_${m}${process.env.INSETS ? '_notch' : ''}`;
      await p.screenshot({ path: path.join(OUT, `${tag}.png`) });
      const r = (sel) => p.evaluate((s) => document.querySelector(s)?.getBoundingClientRect().toJSON(), sel);
      const info = { col: await r('#hud .phcol.l'), bar: await r('#hud .topbar'), zoom: await r('#hud .zoomctl'), cam: await p.evaluate(() => window.__cam) };
      for (let i = 0; i < 8; i++) await p.evaluate(() => document.querySelector("#hud .zoomctl .wbtn[data-z='-'], #hud .zoomctl .wbtn[data-z='out']")?.click());
      await p.waitForTimeout(400);
      await p.screenshot({ path: path.join(OUT, `${tag}_out.png`) });
      console.log(tag, 'col.x', info.col?.x?.toFixed(1), 'bar.x', info.bar?.x?.toFixed(1), 'bar.w', info.bar?.width?.toFixed(0), 'zoom.right', info.zoom && (w - info.zoom.right).toFixed(1), 'cam', JSON.stringify(info.cam));
      await ctx.close();
    }
  }
  await b.close();
})();
