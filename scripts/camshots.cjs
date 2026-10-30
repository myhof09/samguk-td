// Phone camera screenshots (onestore): my camp, mid-drag toward the other camp, the other camp after the snap, at three
// phone sizes. Out: shots/phone/cam-<w>x<h>-{mine,drag,other}.png
//   node scripts/camshots.cjs [url=http://localhost:5196]
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const URL = process.argv[2] ?? 'http://localhost:5196';
const OUT = path.join(__dirname, '..', 'shots', 'phone');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  for (const [w, h, dev] of [[915, 412, devices['Pixel 7 landscape']], [844, 390, devices['iPhone 13 landscape']], [932, 430, devices['iPhone 13 landscape']]]) {
    const ctx = await b.newContext({ ...dev, defaultBrowserType: undefined, viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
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
      td.sim.units.filter((u) => u.team === td.team).slice(0, 3).forEach((u, i) => td.send({ t: 'place', seat: td.seat, unit: u.id, cell: [0, 2, 4][i] }));
      td.sim.teams[td.team].gold = 37;
    });
    await sleep(1000);
    const shot = (n) => p.screenshot({ path: path.join(OUT, `cam-${w}x${h}-${n}.png`) });
    await shot('mine');
    // a finger on the empty road between the camps, dragged left: the view moves right
    const a = [w * 0.62, h * 0.55];
    const z = [w * 0.2, h * 0.55];
    await touch('touchStart', [a]);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', [[a[0] + ((z[0] - a[0]) * i) / 16, a[1]]]);
      await sleep(16);
    }
    await sleep(100);
    await shot('drag');
    for (let i = 9; i <= 16; i++) {
      await touch('touchMove', [[a[0] + ((z[0] - a[0]) * i) / 16, a[1]]]);
      await sleep(16);
    }
    await touch('touchEnd', []);
    await sleep(900);
    await shot('other');
    console.log('shots', `cam-${w}x${h}-*`);
    await ctx.close();
  }
  await b.close();
})();
