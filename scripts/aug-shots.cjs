// 증강 개인 card panel screenshots (dev server only: window.__augOffer / __augFit from src/game/aug-cards.ts).
//   node scripts/aug-shots.cjs [url=http://localhost:5199]  -> shots/aug/pc-<rarity>.png, phone-<rarity>.png, side-by-side
//   pc-mix.png / phone-mix.png, *-flip.png (mid-flip), fit.json (cards whose text overflows)
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');
const URL = process.argv[2] ?? 'http://localhost:5199';
const OUT = path.join(__dirname, '..', 'shots', 'aug');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function start(ctx) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(`${URL}/?aug`, { waitUntil: 'load' });
  await p.waitForSelector('.augtile', { timeout: 30000 });
  await p.click('.augtile');
  await p.click('.augpick .hero');
  await sleep(1500);
  await p.evaluate(() => document.fonts.ready);
  return p;
}

async function run(label, ctxOpts) {
  const b = await chromium.launch();
  const ctx = await b.newContext(ctxOpts);
  const p = await start(ctx);
  const fit = {};
  for (const r of ['silver', 'gold', 'prism']) {
    console.log(label, r, await p.evaluate((r) => window.__augOffer(r), r));
    await sleep(700);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: path.join(OUT, `${label}-${r}.png`) });
  }
  // one of each rarity side by side (the slot check)
  console.log(label, 'mix', await p.evaluate(() => window.__augOffer('mix')));
  await sleep(700);
  await p.screenshot({ path: path.join(OUT, `${label}-mix.png`) });
  // a reroll mid-flip
  await p.click('.augslot:nth-child(2) .augrrbtn');
  await sleep(120);
  await p.screenshot({ path: path.join(OUT, `${label}-flip.png`) });
  await sleep(600);
  for (const lang of ['ko']) fit[lang] = await p.evaluate(() => window.__augFit());
  await b.close();
  return fit;
}

(async () => {
  const fit = {};
  fit.pc = await run('pc', { viewport: { width: 1280, height: 720 } });
  fit.phone = await run('phone', { ...devices['iPhone 14 Pro'], viewport: { width: 393, height: 852 } });
  fs.writeFileSync(path.join(OUT, 'fit.json'), JSON.stringify(fit, null, 1));
  console.log(JSON.stringify(fit).slice(0, 2000));
})();
