// Phone layout screenshots (onestore): a solo game with a few generals at the four phone sizes, landscape.
//   node scripts/phoneshots.cjs <label> [url=http://localhost:5196]   -> shots/phone/<label>-<w>x<h>.png
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const LABEL = process.argv[2] ?? 'now';
const URL = process.argv[3] ?? 'http://localhost:5196';
const OUT = path.join(__dirname, '..', 'shots', 'phone');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = [
  [915, 412, devices['Pixel 7 landscape']],
  [844, 390, devices['iPhone 13 landscape']],
  [932, 430, devices['iPhone 14 Pro Max landscape'] ?? devices['iPhone 13 landscape']],
  [740, 360, devices['Galaxy S9+ landscape'] ?? devices['Pixel 7 landscape']],
];

(async () => {
  const b = await chromium.launch();
  for (const [w, h, dev] of SIZES) {
    const ctx = await b.newContext({ ...dev, defaultBrowserType: undefined, viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    await p.goto(URL);
    await p.waitForSelector('#tgo', { timeout: 20000 });
    await p.tap('#tgo');
    await p.waitForSelector('#ohsolo');
    await p.tap('#ohsolo');
    await p.waitForFunction(() => window.td && window.td.sim && document.querySelector('#game canvas'));
    await sleep(600);
    await p.evaluate(() => {
      const td = window.td;
      td.holdUntil = performance.now() + 600000;
      td.sim.teams[td.team].gold = 200;
      for (let i = 0; i < 6; i++) td.send({ t: 'draw', seat: td.seat });
    });
    await sleep(500);
    await p.evaluate(() => {
      const td = window.td;
      const mine = td.sim.units.filter((u) => u.team === td.team);
      mine.slice(0, 3).forEach((u, i) => td.send({ t: 'place', seat: td.seat, unit: u.id, cell: [0, 2, 4][i] }));
      td.sim.teams[td.team].gold = 37;
    });
    await sleep(1200);
    await p.screenshot({ path: path.join(OUT, `${LABEL}-${w}x${h}.png`) });
    console.log('shot', `${LABEL}-${w}x${h}.png`);
    await ctx.close();
  }
  await b.close();
})();
