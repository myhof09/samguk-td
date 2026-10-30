// Live matchmaking check on the local onestore servers (node scripts/dev-one.mjs room + web): several headless
// browsers on phone viewports. 1) 빠른 매칭 pair -> both in one room, the game starts by itself; 2) 취소 -> the other
// searcher's count drops; 3) alone 25 s -> 혼자 시작 -> a newcomer is offered -> 함께 하기 -> both in a room;
// 4) 경쟁: ratings 1000 vs 1450 are not paired at once, later yes (the gap widens).
//   node scripts/matchtest.cjs [url=http://localhost:5196]   (Playwright from D:/ai-game/_tools/pw)
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');

const URL = process.argv[2] ?? 'http://localhost:5196';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (name, pass, info = '') => (results.push({ name, pass, info }), console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${info ? ` - ${info}` : ''}`));

(async () => {
  const b = await chromium.launch();
  const phone = { ...devices['Pixel 7'], viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true };
  const open = async (nick, rating) => {
    const ctx = await b.newContext(phone);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(`[${nick}] pageerror`, e.message));
    await p.goto(URL);
    await p.evaluate(([n, r]) => {
      localStorage.setItem('samguk-nick', n);
      if (r) localStorage.setItem('samguk-rating', String(r));
    }, [nick, rating]);
    await p.reload();
    await p.waitForSelector('#tgo', { timeout: 20000 });
    await p.tap('#tgo');
    await p.waitForSelector('#ohquick', { timeout: 10000 });
    return { p, ctx, nick };
  };
  const started = (x) => x.p.evaluate(() => !!(window.td && window.td.netStarted));
  const until = async (f, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await f()) return Date.now() - t0;
      await sleep(250);
    }
    return -1;
  };

  // 1) 빠른 매칭: two players -> one room, the game starts by itself
  const A = await open('알파');
  const B = await open('베타');
  await A.p.tap('#ohquick');
  await sleep(600);
  await B.p.tap('#ohquick');
  const tAB = await until(async () => (await started(A)) && (await started(B)), 20000);
  const roomA = await A.p.evaluate(() => sessionStorage.getItem('samguk-roomno'));
  const roomB = await B.p.evaluate(() => sessionStorage.getItem('samguk-roomno'));
  ok('빠른 매칭: two players matched, same room, game started', tAB >= 0 && roomA === roomB, `room ${roomA}/${roomB}, ${tAB} ms`);
  const seats = await Promise.all([A, B].map((x) => x.p.evaluate(() => window.td.seat)));
  ok('빠른 매칭: one in each seat', seats.sort().join() === '1,2', `seats ${seats}`);

  // 2) 취소: C and D search; C cancels -> D's count goes 2 -> 1
  const C = await open('감마');
  const D = await open('델타');
  await C.p.tap('#ohquick');
  // (D must not pair with C: D searches 경쟁 with a far rating; C's count is for 빠른 매칭) -> use two 빠른 searchers? they'd pair.
  // so: the count check uses 경쟁 with a big rating gap (no pair for the first seconds)
  await C.p.tap('#ohcancel');
  await C.p.evaluate(() => localStorage.setItem('samguk-rating', '1000'));
  await D.p.evaluate(() => localStorage.setItem('samguk-rating', '1900'));
  await C.p.reload();
  await D.p.reload();
  for (const x of [C, D]) {
    await x.p.waitForSelector('#tgo');
    await x.p.tap('#tgo');
    await x.p.waitForSelector('#ohvs');
  }
  await C.p.tap('#ohvs');
  await sleep(500);
  await D.p.tap('#ohvs');
  const countText = (x) => x.p.evaluate(() => document.querySelector('.ohsearch .dim')?.textContent ?? '');
  const t2 = await until(async () => (await countText(D)).includes('약 2명'), 5000);
  ok('검색 인원: both see 2 searching', t2 >= 0, await countText(D));
  await C.p.tap('#ohcancel');
  const t1 = await until(async () => (await countText(D)).includes('약 1명'), 5000);
  ok('취소: the other searcher sees the count drop to 1', t1 >= 0, `${await countText(D)} (${t1} ms)`);
  await D.p.tap('#ohcancel');

  // 4) 경쟁 rating widening: 1000 vs 1450 -> not at once; matched after the gap reaches 450 (~12 s)
  await C.p.evaluate(() => localStorage.setItem('samguk-rating', '1000'));
  await D.p.evaluate(() => localStorage.setItem('samguk-rating', '1450'));
  for (const x of [C, D]) {
    await x.p.reload();
    await x.p.waitForSelector('#tgo');
    await x.p.tap('#tgo');
    await x.p.waitForSelector('#ohvs');
  }
  await C.p.tap('#ohvs');
  await D.p.tap('#ohvs');
  const t0 = Date.now();
  await sleep(4000);
  const early = (await started(C)) || (await started(D));
  ok('경쟁: a 450 rating gap is not paired in the first 4 s', !early);
  const tCD = await until(async () => (await started(C)) && (await started(D)), 30000);
  const after = (Date.now() - t0) / 1000;
  ok('경쟁: paired later as the allowed gap widens (expected ~12 s)', tCD >= 0 && after > 8 && after < 20, `matched after ${after.toFixed(1)} s`);

  // 3) alone after 25 s -> 혼자 시작 -> a newcomer -> offer -> 함께 하기 -> both in a room
  for (const x of [A, B, C, D]) await x.ctx.close(); // (their games would slow the page loads below)
  const E = await open('엡실론');
  const F = await open('제타'); // loaded now; searches only after E started alone
  await E.p.tap('#ohquick');
  const tAsk = await until(() => E.p.evaluate(() => !!document.querySelector('#ohalone')), 32000);
  ok('혼자 시작할까요? shown after ~25 s alone', tAsk >= 20000 && tAsk <= 30000, `${(tAsk / 1000).toFixed(1)} s`);
  await E.p.tap('#ohalone');
  const soloOn = await until(() => E.p.evaluate(() => !!window.td && !window.td.net && window.td.sim.round === 0), 5000);
  ok('혼자 시작: the alone game runs (before round 1)', soloOn >= 0);
  const held = await until(() => E.p.evaluate(() => !!document.querySelector('.ohhold #ohnow')), 3000);
  ok('혼자 시작: the waiting card (상대를 기다리는 중 · 바로 시작) shows', held >= 0);
  await F.p.tap('#ohquick');
  const tOffer = await until(() => E.p.evaluate(() => !!document.querySelector('#ohyes')), 8000);
  ok('started alone: a newcomer is offered before round 1', tOffer >= 0, `${tOffer} ms`);
  if (tOffer >= 0) await E.p.tap('#ohyes');
  const tEF = await until(async () => (await started(E)) && (await started(F)), 20000);
  ok('함께 하기: both in one room, the game starts', tEF >= 0, `${tEF} ms`);
  const ef = await Promise.all([E, F].map((x) => x.p.evaluate(() => sessionStorage.getItem('samguk-roomno'))));
  ok('함께 하기: the same room', ef[0] === ef[1] && !!ef[0], `room ${ef}`);

  // 5) alone, 바로 시작: round 1 begins at once (no partner)
  const G = await open('에타');
  await G.p.tap('#ohquick');
  await until(() => G.p.evaluate(() => !!document.querySelector('#ohalone')), 32000);
  await G.p.tap('#ohalone');
  await until(() => G.p.evaluate(() => !!document.querySelector('#ohnow')), 3000);
  await sleep(5500); // past the 5 s prep: held on round 0
  const r0 = await G.p.evaluate(() => window.td.sim.round);
  await G.p.tap('#ohnow');
  const r1 = await until(() => G.p.evaluate(() => window.td.sim.round >= 1), 3000);
  ok('혼자 시작: round 1 waits for a partner, 바로 시작 begins it', r0 === 0 && r1 >= 0, `round ${r0} -> 1 in ${r1} ms`);

  console.log(JSON.stringify({ passed: results.filter((r) => r.pass).length, of: results.length }));
  await b.close();
})();
