// 증강 개인 card texts fit their card: every card's text within 3 lines, PC and phone, ko / en / zh / ja, with the real
// fonts and card layout (window.__augFit on a dev server of the global edition: EDITION=global npx vite).
//   node scripts/aug-fit.cjs [url=http://localhost:5197]   -> one line per language / device; exit 1 on any overflow
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const URL = process.argv[2] ?? 'http://localhost:5197';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const devs = [['pc', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }]];
  for (const lang of ['ko', 'en', 'zh', 'ja'])
    for (const [dev, ctx] of devs) {
      const p = await (await b.newContext(ctx)).newPage();
      await p.addInitScript((l) => localStorage.setItem('samguk-lang', l), lang);
      await p.goto(`${URL}/?aug`, { waitUntil: 'domcontentloaded', timeout: 200000 });
      await p.waitForSelector('.augtile', { timeout: 150000 });
      await p.click('.augtile');
      await p.click('.augpick .hero');
      await sleep(1200);
      await p.evaluate(() => window.__augOffer('silver'));
      await sleep(800);
      const r = await p.evaluate(() => window.__augFit());
      bad += r.desc.length;
      console.log(`${lang} ${dev}: ${r.desc.length} over 3 lines`);
      for (const d of r.desc) console.log(`   ${d.slice(0, 160)}`);
      await p.close();
    }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
