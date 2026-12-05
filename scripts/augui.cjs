// 증강 개인 UI screenshots (dev server, offline ?aug): the general pick screen, the card panel, the HUD, on PC and phone.
//   node scripts/augui.cjs [url=http://localhost:5198/] -> shots/aug/ (Playwright from D:/ai-game/_tools/pw)
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const URL = process.argv[2] ?? 'http://localhost:5198/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  for (const [name, ctx] of [['pc', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]]) {
    const p = await (await b.newContext(ctx)).newPage();
    p.on('pageerror', (e) => console.log(name, 'pageerror', e.message));
    p.on('console', (m) => m.type() === 'error' && console.log(name, 'console', m.text()));
    await p.goto(URL + '?aug&seed=7');
    await sleep(4000);
    await p.screenshot({ path: `shots/aug/${name}_1_pick.png` });
    await p.click('.augtile:nth-child(3)');
    await p.click('.augpick .hero');
    await sleep(500);
    // run to the first offer: fast-forward the sim
    await p.evaluate(() => { window.td.speed = 8; });
    await p.waitForFunction(() => window.td.sim.ag.off && ((window.td.speed = 1), true), null, { timeout: 120000, polling: 'raf' });
    await sleep(600);
    await p.screenshot({ path: `shots/aug/${name}_2_cards.png` });
    await p.click('.augcard:nth-child(2)');
    await p.evaluate(() => { window.td.paused = false; });
    await sleep(500);
    await p.click('.aughud > .wbtn').catch(() => {});
    await sleep(400);
    await p.screenshot({ path: `shots/aug/${name}_3_hud.png` });
  }
  await b.close();
})();
