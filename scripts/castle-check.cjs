// node scripts/castle-check.cjs [dev url]  (Q=solo,room1,... SHOT=1) - phones, portrait: at the default fit my castle
// (its picture and HP bar, window.__castle from scene.ts framePhone) lies wholly inside the free area, per width and mode.
// room1 = 방 만들기 → 1인, practice = 혼자 연습 (needs npm run dev:room). Exit code 1 on any FAIL.
// the castle (picture + HP bar) fully inside the free area at the default fit: per width and mode
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL0 = process.argv[2] || 'http://localhost:5190';
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let bad = 0;
  for (const [w, h, t, bt] of [[360, 740, 24, 0], [393, 852, 59, 34], [430, 932, 59, 34]]) for (const q of (process.env.Q || 'solo,room1,practice,vs,coop4').split(',')) {
    const ctx = await b.newContext({ ...devices['iPhone 15'], viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
    await ctx.addInitScript(([t, bt]) => { window.__insets = { l: 0, r: 0, t, b: bt }; try { localStorage.setItem('samguk-ios-tip', '1'); } catch {} }, [t, bt]);
    const p = await ctx.newPage();
    if (q === 'room1' || q === 'practice') {
      await p.goto(URL0 + '/', { timeout: 120000, waitUntil: 'domcontentloaded' });
      await p.waitForSelector('#tgo', { timeout: 90000 }); await p.tap('#tgo'); await sleep(2500);
      if (q === 'practice') await p.evaluate(() => document.querySelector('#solo')?.click());
      else { await p.evaluate(() => document.querySelector('#mkroom')?.click()); await sleep(500); await p.evaluate(() => document.querySelector('#mkpick [data-mode="solo"]')?.click()); await sleep(300); await p.evaluate(() => document.querySelector('#mkpick .lmkgo')?.click()); }
      await sleep(3000);
      const go = p.locator('#go:not([disabled])'); if (await go.count()) await go.click().catch(() => {});
    } else await p.goto(`${URL0}/?${q}`, { timeout: 120000, waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__castle && !document.body.classList.contains('in-lobby') && !document.body.classList.contains('on-title'), null, { timeout: 40000 }).catch(() => {});
    await sleep(2500);
    const c = await p.evaluate(() => window.__castle);
    const ok = c && c.x0 >= 0 && c.x1 <= c.vw && c.y0 >= c.top && c.y1 <= c.bottom;
    if (!ok) bad++;
    console.log(ok ? 'PASS' : 'FAIL', w, q, c ? `x ${c.x0.toFixed(0)}..${c.x1.toFixed(0)}/${c.vw.toFixed(0)} y ${c.y0.toFixed(0)}..${c.y1.toFixed(0)} in ${c.top.toFixed(0)}..${c.bottom.toFixed(0)}` : 'no castle');
    if (process.env.SHOT) await p.screenshot({ path: `shots/portrait/cc-${w}-${q}.png` });
    await ctx.close();
  }
  await b.close();
  process.exit(bad ? 1 : 0);
})();
