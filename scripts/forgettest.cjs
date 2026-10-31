// 삭제 요청 end to end on the local onestore servers (node scripts/dev-one.mjs room + web; worker/.dev.vars holds the
// admin secret): two phones play a real 빠른 매칭 game past the 10 rounds a record needs (다음 웨이브 votes), both
// surrender; the game is recorded (rankings, profiles); `node scripts/admin.mjs forget <nick>` removes one player:
// gone from the rankings, the name search, the partner's 함께한 사람; the room's result row shows (삭제됨).
//   node scripts/forgettest.cjs
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const { execFileSync } = require('node:child_process');

const URL = 'http://localhost:5196';
const API = 'http://127.0.0.1:8789';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (name, pass, info = '') => (results.push(pass), console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${info ? ` - ${info}` : ''}`));

(async () => {
  const tag = Date.now().toString(36).slice(-4);
  const nickA = `지움${tag}`;
  const nickB = `남김${tag}`;
  const b = await chromium.launch();
  const phone = { ...devices['Pixel 7 landscape'], defaultBrowserType: undefined, viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true };
  const mk = async (nick) => {
    const ctx = await b.newContext(phone);
    const p = await ctx.newPage();
    await p.goto(URL);
    await p.evaluate((n) => localStorage.setItem('samguk-nick', n), nick);
    await p.reload();
    await p.waitForSelector('#tgo', { timeout: 20000 });
    await p.tap('#tgo');
    await p.waitForSelector('#ohquick');
    return { ctx, p };
  };
  const A = await mk(nickA);
  const B = await mk(nickB);
  await A.p.tap('#ohquick');
  await sleep(300);
  await B.p.tap('#ohquick');
  await A.p.waitForFunction(() => window.td && window.td.netStarted && window.td.sim.phase === 'running', null, { timeout: 40000 });
  // 다음 웨이브 by both, until round 12
  for (let i = 0; i < 200; i++) {
    const r = await A.p.evaluate(() => window.td.sim.round);
    if (r >= 12) break;
    // (a room: 다음 웨이브 is a vote of every seated player)
    for (const x of [A, B]) await x.p.evaluate(() => window.td.net.send({ t: 'next', on: true, r: window.td.sim.round }));
    await sleep(500);
  }
  const round = await A.p.evaluate(() => window.td.sim.round);
  for (const x of [A, B]) await x.p.evaluate(() => window.td.net.send({ t: 'surrender', on: true }));
  await A.p.waitForFunction(() => window.td.sim.phase === 'lost' || window.td.sim.phase === 'won', null, { timeout: 30000 });
  await sleep(4000); // (the records are written when the room ends the game)
  const hof = async () => (await fetch(`${API}/hof?me=`)).json();
  const before = await hof();
  const inHof = (h, n) => JSON.stringify(h).includes(n);
  ok(`a real game recorded (round ${round}): both in the rankings`, inHof(before, nickA) && inHof(before, nickB));
  const pubOf = (h, n) => ['avg', 'round', 'clears'].flatMap((k) => h[k] ?? []).find((r) => r.nick === n)?.pub;
  const pubA = pubOf(before, nickA);
  const pubB = pubOf(before, nickB);
  const profB0 = await (await fetch(`${API}/profile?p=${pubB}`)).json();
  ok('the partner lists the player under 함께한 사람', JSON.stringify(profB0).includes(nickA));

  // 삭제 요청
  const out = execFileSync('node', ['scripts/admin.mjs', 'forget', nickA], { env: { ...process.env, ROOM_HTTP: API }, encoding: 'utf8' });
  console.log('admin forget ->', out.trim());
  const res = JSON.parse(out.trim());
  ok('forget: the profile(s) and the name deleted, the room result row changed', res.pub === pubA && res.deleted >= 2 && res.roomResults >= 1, out.trim());
  const after = await hof();
  ok('gone from the rankings; the partner stays', !inHof(after, nickA) && inHof(after, nickB));
  const profA = await fetch(`${API}/profile?p=${pubA}`).then((r) => r.json()).catch(() => null);
  ok("the player's own record is gone", !profA || !profA.games, JSON.stringify(profA)?.slice(0, 80));
  const profB1 = await (await fetch(`${API}/profile?p=${pubB}`)).json();
  ok("not in the partner's 함께한 사람 any more", !JSON.stringify(profB1).includes(nickA) && !JSON.stringify(profB1).includes(pubA));
  const found = await fetch(`${API}/find?nick=${encodeURIComponent(nickA)}`).then((r) => r.text()).catch(() => '');
  ok('the name search no longer finds the player', !found.includes(pubA ?? '-'), found.slice(0, 80));
  console.log(JSON.stringify({ passed: results.filter(Boolean).length, of: results.length }));
  await b.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
