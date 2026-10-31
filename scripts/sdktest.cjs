// ONE store H5 Game SDK integration check (onestore build), without the ONE store app: the CDN module is replaced by a
// stand-in with the same public API (sdk-context v1.1.0) that records the game's calls and lets the test fire the app's
// events. Checks: the boot order (listeners -> initializeAsync -> setLoadingProgress 0..100 -> startGameAsync), the
// player id as the records key, the safe area, silent mode (no BGM), pause / resume (sound held, a solo game paused,
// unpaused after), the back key (closes the newest popup -> true; nothing open -> false; synchronous), exit (prefs
// saved at once). Then a plain browser with the real CDN (info.err: the game still runs) and with the CDN blocked.
//   node scripts/sdktest.cjs [url=http://localhost:5196]
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');

const URL = process.argv[2] ?? 'http://localhost:5196';
const CDN = 'https://h5sdk.onestore.net/lib/v1.1.0/onestore-h5-sdk.min.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (name, pass, info = '') => (results.push(pass), console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${info ? ` - ${info}` : ''}`));
// checks that import a game module by its source path work on the dev server only (a built site has no /src)
const skip = (name) => console.log(`SKIP ${name} - the built site has no /src modules (passes on the dev server)`);
const dev = (p) => p.evaluate(async () => !!(await import('/src/game/audio.ts').then(() => 1, () => 0)));

// the stand-in SDK: window.__h5 records everything; window.__fire(event, payload) plays the app
const MOCK = `
const log = [];
const ls = { pause: [], resume: [], exit: [] };
let back = null;
const sdk = {
  getSDKVersion: () => 'v1.1.0-mock',
  on(ev, fn) { log.push('on:' + ev); (ls[ev] ||= []).push(fn); },
  onBackPressed(fn) { log.push('onBackPressed'); back = fn; },
  initializeAsync() { log.push('initializeAsync'); return new Promise((r) => setTimeout(() => r({ playerId: 'pTEST42', locale: 'ko-KR', ringerSilent: true, safeArea: { top: 0, bottom: 0, left: 30, right: 0 } }), 50)); },
  setLoadingProgress(p) { log.push('progress:' + p); },
  startGameAsync() { log.push('startGameAsync'); return Promise.resolve({ playerId: 'pTEST42' }); },
};
window.ONEstoreH5 = sdk;
window.__h5 = { log, back: () => { const t = performance.now(); const v = back ? back() : null; return { v, ms: performance.now() - t }; } };
window.__fire = (ev, payload) => { for (const f of ls[ev] || []) f(payload); };
export function createSDK() { return sdk; }
`;

(async () => {
  const b = await chromium.launch();
  const phone = { ...devices['Pixel 7 landscape'], defaultBrowserType: undefined, viewport: { width: 915, height: 412 }, isMobile: true, hasTouch: true };

  // ---- 1) inside the "app" (the stand-in SDK)
  {
    const ctx = await b.newContext(phone);
    await ctx.route(CDN, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: MOCK, headers: { 'access-control-allow-origin': '*' } }));
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(URL);
    await p.waitForFunction(() => window.__h5 && window.__h5.log.includes('startGameAsync'), null, { timeout: 30000 });
    const log = await p.evaluate(() => window.__h5.log);
    const i = (s) => log.indexOf(s);
    ok('listeners (pause, resume, exit, back) before initializeAsync', ['on:pause', 'on:resume', 'on:exit', 'onBackPressed'].every((s) => i(s) >= 0 && i(s) < i('initializeAsync')));
    const prog = log.filter((s) => s.startsWith('progress:')).map((s) => Number(s.slice(9)));
    ok('setLoadingProgress 0..100 rising, then startGameAsync', prog.length > 1 && prog.every((v, k) => k === 0 || v >= prog[k - 1]) && prog[prog.length - 1] === 100 && i('startGameAsync') > log.lastIndexOf('progress:100'), `progress ${prog.join(',')}`);
    await p.waitForSelector('#tgo', { timeout: 20000 });
    const isDev = await dev(p);
    if (isDev) {
      const uid = await p.evaluate(async () => (await import('/src/game/records-ui.ts')).myUid());
      ok('the records key is the ONE store player id', uid === 'os-pTEST42', uid);
    } else skip('the records key is the ONE store player id');
    const sal = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sal'));
    ok('the safe area (left 30 px) reaches the HUD insets', parseFloat(sal) > 40, `--sal ${sal} (stage px)`);
    // back with nothing open: false (the app asks to leave); synchronous
    let r = await p.evaluate(() => window.__h5.back());
    ok('back key, nothing open: false (the app shows its exit confirm), synchronous', r.v === false && r.ms < 50, JSON.stringify(r));
    // a window open (게임 방법 from the title): back closes it -> true
    await p.tap('#thelp');
    await sleep(500);
    const open1 = await p.evaluate(() => document.querySelectorAll('.modal.creditsmodal').length);
    r = await p.evaluate(() => window.__h5.back());
    await sleep(200);
    const open2 = await p.evaluate(() => [...document.querySelectorAll('.modal.creditsmodal')].filter((m) => m.getClientRects().length).length);
    ok('back key closes the open window (게임 방법) -> true', open1 > 0 && r.v === true && open2 === 0, `${JSON.stringify(r)}, windows ${open1} -> ${open2}`);
    // inside the app nothing opens beside the game: the privacy page in a window (back closes it), credits without links
    await p.tap('#tprivacy');
    await sleep(600);
    const pv = await p.evaluate(() => ({ pages: 1, frame: !!document.querySelector('.modal.creditsmodal iframe[src="privacy.html"]') }));
    r = await p.evaluate(() => window.__h5.back());
    await sleep(200);
    const pvGone = await p.evaluate(() => !document.querySelector('.modal.creditsmodal iframe'));
    ok('in the app: 개인정보 처리방침 opens in a window over the game; back closes it', pv.frame && r.v === true && pvGone && p.context().pages().length === 1);
    await p.tap('#tcred');
    await sleep(500);
    const links = await p.evaluate(() => document.querySelectorAll('.modal.creditsmodal a[target="_blank"]').length);
    ok('in the app: credits show the source sites as text (no links out)', links === 0, `${links} links`);
    await p.evaluate(() => window.__h5.back());
    await sleep(200);
    // a solo game: the in-game menu and a general's card close by back
    await p.tap('#tgo');
    await p.waitForSelector('#ohsolo');
    await p.tap('#ohsolo');
    await p.waitForFunction(() => window.td && window.td.sim && typeof window.__playRects === 'function');
    await sleep(800);
    await p.locator('.menubtn').first().tap();
    await sleep(300);
    const fullHidden = await p.evaluate(() => [...document.querySelectorAll('.hmenu button')].every((b) => !b.textContent.includes('전체 화면') || getComputedStyle(b).display === 'none'));
    ok('in the app: no 전체 화면 in the menu', fullHidden);
    r = await p.evaluate(() => window.__h5.back());
    const menuShut = await p.evaluate(() => getComputedStyle(document.querySelector('.hmenu')).display === 'none');
    ok('back key closes the in-game menu -> true', r.v === true && menuShut, JSON.stringify(r));
    await p.evaluate(() => {
      const td = window.td;
      td.sim.teams[td.team].gold = 50;
      td.send({ t: 'draw', seat: td.seat });
    });
    await sleep(500);
    await p.evaluate(() => {
      const u = window.td.sim.units.find((x) => x.team === window.td.team);
      window.td.selected = u.id;
      window.td.detail = true;
    });
    await sleep(200);
    r = await p.evaluate(() => window.__h5.back());
    const card = await p.evaluate(() => window.td.detail);
    ok("back key closes a general's card -> true", r.v === true && card === false, JSON.stringify(r));
    // silent mode at init (ringerSilent true): the BGM gain is 0 (the effects follow 설정); resume with false turns it on
    const gain = () => p.evaluate(async () => {
      const { audio } = await import('/src/game/audio.ts');
      return audio.ctx ? { bgm: Math.round(audio.musicOut.gain.value * 100) / 100, state: audio.ctx.state } : null;
    });
    await sleep(400);
    const g1 = isDev ? await gain() : null;
    if (isDev) ok('silent mode at start: no BGM', !!g1 && g1.bgm === 0, JSON.stringify(g1));
    else skip('silent mode at start: no BGM');
    // pause / resume: sound held, the solo game paused, back as it was after
    await p.evaluate(() => window.__fire('pause', { reason: 'background' }));
    await sleep(300);
    const paused = await p.evaluate(() => ({ paused: window.td.paused, tick: window.td.sim.tick }));
    if (isDev) {
      const gp = await gain();
      ok('pause: every sound held (the audio context suspended)', !!gp && gp.state === 'suspended', JSON.stringify(gp));
    } else skip('pause: every sound held');
    await sleep(700);
    const still = await p.evaluate(() => window.td.sim.tick);
    ok('pause: the solo game stops (no ticks)', paused.paused === true && still === paused.tick, `tick ${paused.tick} -> ${still}`);
    await p.evaluate(() => window.__fire('pause', { reason: 'ad' })); // (idempotent)
    await p.evaluate(() => window.__fire('resume', { ringerSilent: false }));
    await sleep(700);
    const after = await p.evaluate(() => ({ paused: window.td.paused, tick: window.td.sim.tick }));
    ok('resume: the solo game runs again (a second pause was harmless)', after.paused === false && after.tick > still, `tick ${still} -> ${after.tick}`);
    if (isDev) {
      const g2 = await gain();
      ok('resume with ringerSilent false: the BGM comes back; sound running', !!g2 && g2.bgm > 0 && g2.state === 'running', JSON.stringify(g2));
    } else skip('resume: the BGM comes back');
    // exit: the prefs are written at once (synchronously)
    const saved = await p.evaluate(() => {
      localStorage.removeItem('samguk-prefs');
      const t = performance.now();
      window.__fire('exit');
      return { ms: performance.now() - t, has: Object.keys(localStorage).filter((k) => k.includes('pref')) };
    });
    ok('exit: settings saved synchronously, well under 0.5 s', saved.has.length > 0 && saved.ms < 100, JSON.stringify(saved));
    ok('no page errors (in the app)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---- 2) a normal browser with the real SDK: info.err -> a plain web page
  {
    const ctx = await b.newContext(phone);
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(URL);
    await p.waitForSelector('#tgo', { timeout: 20000 });
    const sdk = await p.evaluate(async () => {
      const s = window.ONEstoreH5;
      if (!s) return null;
      const r = await s.initializeAsync();
      return { version: s.getSDKVersion?.(), err: r.err ?? null, state: s.getState?.() };
    });
    ok('normal browser: the real SDK loads and initializeAsync resolves with err', !!sdk && !!sdk.err, JSON.stringify(sdk));
    await p.tap('#tgo');
    await p.waitForSelector('#ohsolo');
    await p.tap('#ohsolo');
    const runs = await p.waitForFunction(() => window.td && window.td.sim && window.td.sim.tick > 20, null, { timeout: 20000 }).then(() => true, () => false);
    const uid = (await dev(p)) ? await p.evaluate(async () => (await import('/src/game/records-ui.ts')).myUid()) : '(built site)';
    ok('normal browser: the game plays; the records key stays the device one', runs && !uid.startsWith('os-'), uid);
    ok('no page errors (normal browser)', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // ---- 3) the CDN cannot be reached: the game still runs
  {
    const ctx = await b.newContext(phone);
    await ctx.route(CDN, (r) => r.abort());
    const p = await ctx.newPage();
    await p.goto(URL);
    const up = await p.waitForSelector('#tgo', { timeout: 20000 }).then(() => true, () => false);
    ok('the SDK cannot load (CDN down): the game still starts', up && (await p.evaluate(() => !window.ONEstoreH5)));
    await ctx.close();
  }

  // ---- 4) a real 2-player match (빠른 매칭): a pause does not stop the room's game; it runs on and is in step after
  {
    const mk = async (nick) => {
      const ctx = await b.newContext(phone);
      await ctx.route(CDN, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: MOCK, headers: { 'access-control-allow-origin': '*' } }));
      const p = await ctx.newPage();
      await p.goto(URL);
      await p.evaluate((n) => localStorage.setItem('samguk-nick', n), nick);
      await p.reload();
      await p.waitForSelector('#tgo', { timeout: 20000 });
      await p.tap('#tgo');
      await p.waitForSelector('#ohquick');
      return { ctx, p };
    };
    const A = await mk('앱가');
    const B = await mk('앱나');
    await A.p.tap('#ohquick');
    await sleep(300);
    await B.p.tap('#ohquick');
    await A.p.waitForFunction(() => window.td && window.td.netStarted && window.td.sim.tick > 40, null, { timeout: 40000 });
    const t0 = await A.p.evaluate(() => window.td.sim.tick);
    await A.p.evaluate(() => window.__fire('pause', { reason: 'background' }));
    await sleep(1500);
    const t1 = await A.p.evaluate(() => ({ tick: window.td.sim.tick, paused: window.td.paused }));
    ok('room game + pause: it keeps running (the others play on)', t1.tick > t0 + 10 && !t1.paused, `tick ${t0} -> ${t1.tick}`);
    await A.p.evaluate(() => window.__fire('resume', {}));
    await sleep(1500);
    const [ta, tb] = await Promise.all([A.p, B.p].map((p) => p.evaluate(() => window.td.sim.tick)));
    ok('room game after resume: both phones in step', Math.abs(ta - tb) < 40, `ticks ${ta} / ${tb}`);
    await A.ctx.close();
    await B.ctx.close();
  }

  const pass = results.filter(Boolean).length;
  console.log(JSON.stringify({ passed: pass, of: results.length }));
  await b.close();
  process.exit(pass === results.length ? 0 : 1);
})();
