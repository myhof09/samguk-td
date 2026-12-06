// 증강 개인 synergy UI screenshots (dev server only: window.__augHold / __augOffer / __augList / __augCombo).
//   node scripts/aug-syn-shots.cjs [url=http://localhost:5199] -> shots/aug/syn-<pc|phone>-{hint,hud,combo,dex}.png
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');
const URL = process.argv[2] ?? 'http://localhost:5199';
const OUT = path.join(__dirname, '..', 'shots', 'aug');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(label, opts) {
  const b = await chromium.launch();
  const p = await (await b.newContext(opts)).newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(`${URL}/?aug`);
  await p.waitForSelector('.augtile', { timeout: 60000 });
  await p.click('.augtile');
  await p.click('.augpick .hero');
  await sleep(1500);
  console.log(label, JSON.stringify(await p.evaluate(() => window.__augHold({ fire: 3, frost: 2, rapid: 4, bounce: 1, execute: 2 }))));
  console.log(label, await p.evaluate(() => window.__augOffer('hint')));
  await sleep(800);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, `syn-${label}-hint.png`) });
  await p.keyboard.press('1'); // (pick one: the panel closes)
  await sleep(600);
  await p.evaluate(() => window.__augList('fire'));
  await sleep(400);
  await p.screenshot({ path: path.join(OUT, `syn-${label}-hud.png`) });
  await p.evaluate(() => window.__augCombo('steam'));
  await sleep(450);
  await p.screenshot({ path: path.join(OUT, `syn-${label}-combo.png`) });
  await sleep(2600);
  await p.evaluate(() => window.__augList('', true));
  await sleep(500);
  await p.screenshot({ path: path.join(OUT, `syn-${label}-dex.png`) });
  await b.close();
}

(async () => {
  await run('pc', { viewport: { width: 1280, height: 720 } });
  await run('phone', { ...devices['iPhone 14 Pro'], viewport: { width: 393, height: 852 } });
})();
