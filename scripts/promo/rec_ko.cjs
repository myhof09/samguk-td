// Korean 1-minute ad capture: needs the dev server (`npm run dev`, default :5190); Playwright from D:/ai-game/_tools/pw.
// GPU headless (ANGLE D3D11, 60 fps) + CDP screencast (JPEG frames with timestamps) -> raw/<name>/NNNNN.jpg + frames.json
// + segs.json (usable [start, end] seconds). ad_ko.py turns the segments into 30 fps clips and cuts the ad.
// node scripts/promo/rec_ko.cjs <scene|all>
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const fs = require('fs');
const RAW = 'D:/ai-game/samguk-td/store/videos/ad_ko/raw/';
const BASE = process.env.BASE || 'http://localhost:5190/';
const want = process.argv[2] || 'all';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function scene(name, url, fn) {
  if (want !== 'all' && !want.split(',').includes(name)) return;
  const dir = RAW + name + '/';
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, locale: 'ko-KR' });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('samguk-lang', 'ko');
      const p = JSON.parse(localStorage.getItem('samguk-prefs') || '{}');
      Object.assign(p, { music: 0, sfx: 0, reveal: true, reduceFlash: false, infoOpen: false, meterOpen: false });
      localStorage.setItem('samguk-prefs', JSON.stringify(p));
    } catch {}
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(name, 'pageerror', e.message.slice(0, 160)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await sleep(2000);
  if (url.includes('sandbox') || url.includes('coop4')) {
    await page.addStyleTag({ content: '#sandbox{display:none!important}' });
    await page.evaluate(() => { document.body.classList.remove('dev'); for (const b of document.querySelectorAll('button')) if (b.textContent.trim() === '새 게임' && b.parentElement) b.parentElement.style.display = 'none'; window.dispatchEvent(new Event('resize')); });
    await sleep(600);
  }
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  let n = 0, t0 = null;
  cdp.on('Page.screencastFrame', async (f) => {
    const t = f.metadata.timestamp;
    if (t0 === null) t0 = t;
    const file = String(n++).padStart(5, '0') + '.jpg';
    fs.writeFileSync(dir + file, Buffer.from(f.data, 'base64'));
    frames.push([file, +(t - t0).toFixed(4)]);
    try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch {}
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  const wall0 = Date.now();
  const segs = [];
  const api = {
    page,
    now: () => (Date.now() - wall0) / 1000,
    seg: async (label, fn2) => { const a = api.now(); await fn2(); segs.push([label, +a.toFixed(2), +api.now().toFixed(2)]); },
    put: (key, cell) => page.evaluate(([k, c]) => { document.querySelector('#sbdef').value = k; document.querySelector('#sbcell').value = String(c); document.querySelector('#sbput').click(); }, [key, cell]),
    spawn: (what, k = 1) => page.evaluate(([w, m]) => { for (let i = 0; i < m; i++) document.querySelector(`[data-spawn="${w}"]`).click(); }, [what, k]),
    js: (code) => page.evaluate(`(async () => { const sc = window.__game.scene.getScene('game'); const c = sc.client; ${code} })()`),
  };
  await sleep(300);
  try { await fn(api); } catch (e) { console.log(name, 'ERROR', String(e).slice(0, 300)); }
  await sleep(300);
  await cdp.send('Page.stopScreencast');
  await sleep(300);
  fs.writeFileSync(dir + 'frames.json', JSON.stringify(frames));
  fs.writeFileSync(dir + 'segs.json', JSON.stringify(segs));
  await browser.close();
  const dur = frames.length ? frames[frames.length - 1][1] : 0;
  console.log(name, 'frames', frames.length, 'fps', (frames.length / Math.max(dur, 0.01)).toFixed(1), 'segs', JSON.stringify(segs));
}

const G = (s) => s.split(' ').map((x) => 'g:' + x);
const STARS = G('관우 조운 황충 제갈량 주유 조조 여포 마초 장비 유비 손권 하후돈');
const SB = BASE + '?sandbox=1';

(async () => {
  // 1 뽑기: the barracks fill one draw at a time, then a 전설 / 고대 reveal (found off-camera, cut later)
  await scene('summon', SB, async (a) => {
    await a.js('c.sim.units = [];');
    await sleep(500);
    await a.seg('draws', async () => { for (let i = 0; i < 9; i++) { await a.page.keyboard.press('d'); await sleep(480); } await sleep(600); });
    await a.js('c.sim.units = [];');
    const found = await a.page.evaluate(async () => {
      const c = window.__game.scene.getScene('game').client;
      for (let i = 0; i < 6000; i++) {
        c.sim.units = [];
        c.send({ t: 'draw', seat: c.seat ?? 1 });
        for (let k = 0; k < 3; k++) c.update(50);
        await new Promise((r) => setTimeout(r, 6));
        if (document.querySelector('.announce .ann-ancient')) return i;
      }
      return -1;
    });
    console.log('ancient after', found);
    await a.seg('reveal', async () => { await sleep(4500); });
  });

  // 2 대군: 12 star generals against a big wave (the main battle shot)
  await scene('battle', SB, async (a) => {
    await a.js('c.sim.round = 30;');
    for (let i = 0; i < STARS.length; i++) await a.put(STARS[i], 2 + i * 3);
    await sleep(400);
    await a.seg('fight', async () => { await a.spawn('normal:10', 3); await a.spawn('elite:4', 2); await a.spawn('legend:2'); await sleep(4000); await a.spawn('normal:10', 3); await a.spawn('elite:4', 2); await sleep(5000); });
  });

  // 3 조선 / 일본 lineup
  await scene('battle2', SB, async (a) => {
    await a.js('c.sim.round = 60;');
    const L = ['이순신', '우에스기 겐신', '오다 노부나가', '광개토대왕', '다케다 신겐', '을지문덕', '사나다 유키무라', '권율', '혼다 다다카쓰', '김시민', '미야모토 무사시', '계백'].map((x) => 'g:' + x);
    for (let i = 0; i < L.length; i++) await a.put(L[i], 2 + i * 3);
    await sleep(400);
    await a.seg('fight', async () => { await a.spawn('normal:10', 3); await a.spawn('elite:4', 2); await a.spawn('legend:2', 2); await sleep(4000); await a.spawn('normal:10', 3); await a.spawn('elite:4', 2); await sleep(5000); });
  });

  // 4 조합: 도원결의 (the combo card)
  await scene('combo', SB, async (a) => {
    await a.put('g:조조', 6); await a.put('g:손견', 10); await a.put('g:관우', 14); await sleep(800);
    await a.spawn('normal:10', 2);
    await a.seg('oath', async () => { await a.put('g:장비', 20); await sleep(500); await a.put('g:유비', 25); await sleep(5200); });
    await a.seg('imjin', async () => { await a.put('g:이순신', 30); await sleep(300); await a.put('g:권율', 33); await sleep(300); await a.put('g:김시민', 36); await a.spawn('normal:10', 2); await sleep(5200); });
  });

  // 5 진영 통일 오: 적벽대화 (fire along every road)
  await scene('chibi', SB, async (a) => {
    const W = G('주유 손권 손책 육손 노숙 여몽 황개 주태 태사자 감녕 능통 손상향 정보 서성 정봉 손견 육항');
    for (let i = 0; i < W.length; i++) await a.put(W[i], 1 + i * 2);
    await a.spawn('normal:10', 4); await a.spawn('elite:4', 2);
    await a.seg('fire', async () => { await sleep(9000); await a.spawn('normal:10', 4); await sleep(6000); });
  });

  // 6 무기 각성: 관우
  await scene('awaken', SB, async (a) => {
    for (let i = 0; i < 8; i++) await a.put(STARS[i], 3 + i * 5);
    await a.spawn('normal:10', 2); await sleep(2500);
    await a.seg('awaken', async () => { await a.js("sc.awakenShow(0, '관우');"); await sleep(5500); });
  });

  // 7 보스: round 50, round 100 치우
  await scene('boss50', SB, async (a) => {
    const R2 = G('제갈량 주유 조조 여포 손권 하후돈 위연 감녕 태사자 손견 사마의 장료');
    for (let i = 0; i < 10; i++) await a.put(R2[i], 2 + i * 4);
    await a.js('c.sim.round = 50;'); await sleep(500);
    await a.seg('boss', async () => { await a.spawn('boss:1'); await a.spawn('normal:10'); await sleep(9000); });
  });
  await scene('chiyou', SB, async (a) => {
    const R2 = G('제갈량 주유 조조 여포 손권 하후돈 위연 감녕 태사자 손견 사마의 장료');
    for (let i = 0; i < 12; i++) await a.put(R2[i], 2 + i * 3);
    await a.js('c.sim.round = 100;'); await sleep(500);
    await a.seg('boss', async () => { await a.spawn('boss:1'); await sleep(12000); });
  });

  // 8 4인 협동 climax: the 9 cells in the middle of the map full of awakened 고대 generals, 전설 generals here and there
  // on the roadside (shared) cells, the zones empty; swarms pour in on all four roads and melt in the middle. The
  // castle is kept full by an interval; the camera (after the scene's own update) looks at the middle of the map.
  await scene('coop4', BASE + '?coop4', async (a) => {
    await a.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /전체 보기/.test(x.textContent)); if (b) b.click(); });
    await sleep(800);
    await a.js(`
      const S = await import('/src/sim/index.ts');
      const s = c.sim, geo = S.geoOf(s);
      const ANC = ['관우', '여포', '제갈량', '주유', '조조', '이순신', '항우', '우에스기 겐신', '광개토대왕'];
      const LEG = ['조운', '장비', '마초', '손책', '사마의', '육손', '강유', '이성계', '다케다 신겐', '사나다 유키무라', '장료', '유비'];
      s.round = 60;
      const cc = geo.centerCells.map((p, i) => ({ p, i }));
      const mx = cc.reduce((t, o) => t + o.p.x, 0) / cc.length, my = cc.reduce((t, o) => t + o.p.y, 0) / cc.length;
      cc.sort((u, v) => Math.hypot(u.p.x - mx, u.p.y - my) - Math.hypot(v.p.x - mx, v.p.y - my));
      s.units = [];
      const put = (def, i) => s.units.push({ id: s.nextId++, team: c.team, def: 'g:' + def, cell: S.CENTER_BASE + i, slot: -1, cooldown: 0, born: s.round });
      cc.slice(0, 9).forEach((o, k) => put(ANC[k], o.i));
      cc.slice(9).forEach((o, k) => { if (k % 3 === 0) put(LEG[(k / 3) % LEG.length], o.i); });
      for (const T of s.teams) T.awakened = ANC.slice();
      window.__keep = setInterval(() => { s.wave = []; s.castleHp = 100; if (s.phase === 'lost') s.phase = 'running'; s.units = s.units.filter((u) => u.cell >= S.CENTER_BASE); }, 100);
      // a steady stream: the zone loops fill from every road's entrance, and (hidden in that crowd) enemies join just
      // before each road leaves its zone, so the shared roads keep pouring into the middle where the 고대 melt them
      const exitAt = geo.paths.map((P) => { const a0 = S.pointAt(P, 0).area; for (let d = 0; d < 200; d += 0.1) if (S.pointAt(P, d).area !== a0) return Math.max(0, d - 1.2); return 0; });
      let k = 0;
      const one = (side, dist, tier) => { const P = geo.paths[side]; const p = S.pointAt(P, dist); const hp = S.enemyMaxHp(12, tier); s.enemies.push({ id: s.nextId++, side, tier, category: ['spear', 'sword', 'bow', 'cavalry', 'strategy'][(k + side) % 5], faction: 0, hp, maxHp: hp, dist, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, leak: 1, share: 0 }); };
      window.__stream = () => setInterval(() => {
        k++;
        for (let side = 0; side < geo.paths.length; side++) {
          one(side, exitAt[side] - (k % 4) * 0.25, k % 7 === 0 ? 'legend' : k % 3 === 0 ? 'elite' : 'normal');
          if (k % 2 === 0) one(side, 0, k % 10 === 0 ? 'legend' : 'normal');
        }
      }, 120);
      console.log('exitAt', exitAt.join(','));
      // the camera: the full view's frame, zoomed in on the middle of the map
      const cam = sc.cameras.main;
      const z0 = cam.zoom, w = cam.worldView;
      const midX = w.x + (778 / 1920) * w.width, midY = w.y + (412 / 1080) * w.height;
      window.__camz = 2.0;
      sc.events.on('postupdate', () => { cam.setZoom(z0 * window.__camz); cam.centerOn(midX, midY + 10 / (z0 * window.__camz)); });
    `);
    await a.page.addStyleTag({ content: '.meter, #meter, .vault, .pool4, .lpanel4 {display:none!important}' });
    await a.page.evaluate(() => window.__stream());
    await a.seg('fill', async () => { await sleep(8000); });
    await a.seg('climax', async () => { await sleep(14000); });
  });

  // 9 장수 도감 from the title screen
  await scene('codex', BASE, async (a) => {
    await sleep(1500);
    await a.seg('title', async () => { await sleep(3000); });
    const ok = await a.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /장수\s*도감/.test(x.textContent)); if (b) { b.click(); return true; } return false; });
    console.log('codex button', ok);
    await sleep(1200);
    await a.seg('codex', async () => {
      for (let i = 0; i < 12; i++) { await a.page.mouse.move(960, 600); await a.page.mouse.wheel(0, 220); await sleep(350); }
    });
  });
})();
