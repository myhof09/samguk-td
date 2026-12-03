// 개인 모드 together in real browsers (dev server + local room server): A makes a 개인 room, B sits and gets ready, A
// starts -> each lands in a game of their own; the 넘겨 보기 squares under the round chip (홍 청) show, a click on 청 draws
// B's game on A's screen, 홍 brings A's own back. Screenshots in shots/party/.
//   node scripts/partyui.cjs [url=http://localhost:5197] [w=1280] [h=720]   (Playwright from D:/ai-game/_tools/pw)
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');

const URL = process.argv[2] ?? 'http://localhost:5197/';
const W = Number(process.argv[3] ?? 1280);
const H = Number(process.argv[4] ?? 720);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (ok, what) => (console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`), ok || fails++);

(async () => {
  const b = await chromium.launch();
  const mk = async (name) => {
    const p = await (await b.newContext(W < 700 ? { viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: W, height: H } })).newPage();
    p.on('pageerror', (e) => console.log(name, 'pageerror', e.message));
    await p.goto(URL);
    await p.waitForSelector('#tgo', { state: 'visible' });
    await p.click('#tgo');
    await p.waitForSelector('#mkroom', { state: 'visible' });
    return p;
  };
  const click = (p, sel) => p.evaluate((s) => document.querySelector(s).click(), sel);
  const A = await mk('A');
  const B = await mk('B');
  await A.click('#mkroom');
  await A.click('#mkpick [data-mode="solo"]');
  await sleep(300);
  await A.click('.lmkgo');
  await A.waitForSelector('.lteams', { timeout: 15000 });
  await sleep(1500);
  const room = await A.evaluate(() => sessionStorage.getItem('samguk-roomno'));
  await B.click('#refeed').catch(() => {});
  await sleep(1500);
  await B.click(`button[data-room="${room}"]`);
  await B.waitForSelector('.lteams', { timeout: 15000 });
  await sleep(1000);
  await click(B, '.lseat.can');
  await sleep(800);
  await click(B, '#ready');
  await sleep(1000);
  await A.screenshot({ path: 'shots/party/1_room.png' });
  await click(A, '#go');
  await sleep(9000);
  const info = (p) => p.evaluate(() => {
    const sq = [...document.querySelectorAll('.pvbar .pvsq')].map((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { pv: e.dataset.pv, on: e.classList.contains('on'), text: e.textContent, w: Math.round(r.width), h: Math.round(r.height), hit: top === e || e.contains(top) };
    });
    return { room: sessionStorage.getItem('samguk-roomno'), sq, who: document.querySelector('.pvwho')?.textContent ?? '' };
  });
  const a0 = await info(A);
  const b0 = await info(B);
  console.log('A', JSON.stringify(a0));
  console.log('B', JSON.stringify(b0));
  check(a0.room !== b0.room, `two games in two rooms (${a0.room}, ${b0.room})`);
  check(a0.sq.length === 2 && b0.sq.length === 2, 'two squares (홍 청) on both screens');
  check(a0.sq.every((s) => s.w >= 24 && s.hit), 'the squares are visible and clickable');
  await A.screenshot({ path: 'shots/party/2_A_mine.png' });
  await B.screenshot({ path: 'shots/party/2_B_mine.png' });
  const tick = (p) => p.evaluate(() => window.td?.sim?.tick ?? -1);
  // (the chips are redrawn often: the square's place is read right before the real mouse click)
  const press = async (p, pv) => {
    const r = await p.evaluate((v) => { const b = document.querySelector(`.pvbar [data-pv="${v}"]`)?.getBoundingClientRect(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, pv);
    if (r) await p.mouse.click(r.x, r.y);
    return !!r;
  };
  await press(A, b0.room);
  await sleep(6000);
  const a1 = await info(A);
  console.log('A after 청', JSON.stringify(a1));
  check(a1.sq.find((s) => s.pv === b0.room)?.on === true && !!a1.who, `A watches B's game (${a1.who})`);
  const t0 = await tick(A);
  await sleep(1500);
  check((await tick(A)) > t0, 'A\'s own game keeps running while A watches');
  await A.screenshot({ path: 'shots/party/3_A_watching_B.png' });
  await press(A, a0.room);
  await sleep(3000);
  const a2 = await info(A);
  check(a2.sq.find((s) => s.pv === a0.room)?.on === true && !a2.who, 'A is back on their own game');
  await A.screenshot({ path: 'shots/party/4_A_back.png' });
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
