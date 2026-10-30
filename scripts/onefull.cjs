// Onestore edition, phone landscape: home -> 혼자 하기 -> a whole game (the smart bot plays every side, sped up) -> the
// result screen -> back home. Checks the game reaches its end (round 90 / a loss) without a page error.
//   node scripts/onefull.cjs [url=http://localhost:5196] [speed=60]
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');

const URL = process.argv[2] ?? 'http://localhost:5196';
const SPEED = Number(process.argv[3] ?? 60);
const KEEP = !process.argv.includes('--fair'); // (default) the castle is topped up each second: all 90 rounds play out on the phone UI; --fair: the bot alone
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7 landscape'], defaultBrowserType: undefined, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL);
  await p.waitForSelector('#tgo', { timeout: 20000 });
  await p.tap('#tgo');
  await p.waitForSelector('#ohsolo');
  await p.tap('#ohsolo');
  await p.waitForFunction(() => window.td && window.td.sim && !window.td.net);
  await p.evaluate((sp) => {
    for (let i = 0; i < window.td.auto.length; i++) window.td.auto[i] = true; // the smart bot on every side
    window.td.speed = sp;
  }, SPEED);
  const t0 = Date.now();
  let last = -1;
  for (;;) {
    if (KEEP) await p.evaluate(() => (window.td.sim.castleHp = 1e6));
    const st = await p.evaluate(() => ({ round: window.td.sim.round, phase: window.td.sim.phase, cleared: !!window.td.sim.cleared }));
    if (st.round !== last && st.round % 10 === 0) console.log(`round ${st.round} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    last = st.round;
    if (st.phase === 'won' || st.phase === 'lost') {
      console.log('end', JSON.stringify(st));
      break;
    }
    if (Date.now() - t0 > 15 * 60_000) throw new Error('timeout');
    await sleep(1000);
  }
  await sleep(2500);
  const result = await p.evaluate(() => !!document.querySelector('.result, .resultbox, .rmodal, [class*=result]'));
  console.log('result screen shown:', result);
  await p.screenshot({ path: 'shots/touch/onestore-end.png' });
  console.log('page errors:', errors.length ? errors : 'none');
  await b.close();
})();
