// ONE store screenshots (landscape 1920x1080, a phone-like 1280x720 screen at 1.5x) from the onestore build:
// 1 title, 2 home (the five main menus), 3 게임하기 (the six modes), 4-6 a game played by the smart bot
// (the castle kept up) at rounds ~22 / ~50 / ~82. No event-card pop-up in a shot.
// Out: store/onestore/screenshots/
//   node scripts/storeshots.cjs [url=http://localhost:5196]
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const URL = process.argv[2] ?? 'http://localhost:5196';
const OUT = path.join(__dirname, '..', 'store', 'onestore', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.addInitScript(() => localStorage.setItem('samguk-nick', '조자룡팬'));
  const shot = (n) => p.screenshot({ path: path.join(OUT, `${n}.png`) });
  await p.goto(URL);
  await p.waitForSelector('#tgo', { timeout: 20000 });
  await sleep(1500);
  await shot('1_title');
  await p.tap('#tgo');
  await p.waitForSelector('#ohplay');
  await sleep(800);
  await shot('2_home');
  await p.tap('#ohplay');
  await p.waitForSelector('#ohquick');
  await sleep(800);
  await shot('3_modes');
  await p.tap('#ohsolo');
  await p.waitForFunction(() => window.td && window.td.sim && !window.td.net);
  const normal = await p.evaluate(() => {
    for (let i = 0; i < window.td.auto.length; i++) window.td.auto[i] = true;
    const sp = window.td.speed;
    window.td.speed = 30;
    return sp;
  });
  for (const [n, round] of [
    ['4_battle', 22],
    ['5_boss', 50],
    ['6_late', 82],
  ]) {
    while ((await p.evaluate(() => (window.td.sim.teams.forEach((t) => (t.gold = Math.max(t.gold, 600))), (window.td.sim.castleHp = 1e6), window.td.sim.round))) < round) {
      if (await p.evaluate(() => window.td.sim.phase === 'lost')) throw new Error(`lost at round ${await p.evaluate(() => window.td.sim.round)}`);
      await sleep(100);
    }
    await p.evaluate((sp) => ((window.td.speed = sp), (window.td.sim.castleHp = 100)), normal);
    // a moment at normal speed (effects on screen; the castle kept from falling), then no event pop-up
    for (let i = 0; i < 25; i++) {
      await p.evaluate(() => (window.td.sim.castleHp = 1e6));
      await sleep(200);
    }
    for (let i = 0; i < 40 && (await p.evaluate(() => !!document.querySelector('.combofx > *, .inkfx > *, .announce > *, .awkfx > *, .eventcard'))); i++) await (p.evaluate(() => (window.td.sim.castleHp = 1e6)), sleep(500));
    await p.evaluate(() => (window.td.sim.castleHp = 86));
    await sleep(400);
    await shot(n);
    console.log('shot', n);
    await p.evaluate(() => (window.td.speed = 30));
  }
  console.log('shots in', OUT, fs.readdirSync(OUT));
  await b.close();
})();
