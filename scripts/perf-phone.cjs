// Phone performance (2026-12-11): three heavy scenes on a phone viewport (393x852, touch, CPU x4 slower via CDP) on the
// dev server (its test hooks): (a) 증강 개인 late game from a saved state (default drafts/perf-lubu-r92.json: round 92,
// 인중여포), (b) 4인 협동 (?coop4: my zone + 3 bot zones) fast-forwarded to a late wave by the smart bots, (c) 일기토 5v5
// swarm after a 1인 game to round 45. Per scene: fps, frame time p50 / p95 / worst, the main thread's busy ms per frame,
// the JS heap peak and the GPU texture memory (every loaded texture source, w x h x 4 bytes).
//   node scripts/perf-phone.cjs [url=http://localhost:5190] [--only aug,coop4,duel] [--secs 10] [--state file]
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const fs = require('node:fs');
const a = process.argv.slice(2);
const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const URL = a[0] && !a[0].startsWith('--') ? a[0] : 'http://localhost:5190';
const ONLY = arg('--only', 'aug,coop4,duel').split(',');
const SECS = Number(arg('--secs', '10'));
const STATE = arg('--state', 'drafts/perf-lubu-r92.json');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function measure(p, cdp, label, extra = () => ({}), secs = SECS, warm = 2500) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await sleep(warm); // (warm up: JIT, textures)
  await cdp.send('Performance.enable');
  const metric = async (n) => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === n).value;
  await p.evaluate(() => {
    window.__fps = { t: [] };
    const f = (now) => (window.__fps.t.push(now), requestAnimationFrame(f));
    requestAnimationFrame(f);
  });
  if (a.includes('--profile')) {
    // the busiest functions (self time) over a few seconds of this scene
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
    await sleep(5000);
    const { profile } = await cdp.send('Profiler.stop');
    const self = new Map();
    const dt = profile.timeDeltas;
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const tick = new Map();
    profile.samples.forEach((id, i) => tick.set(id, (tick.get(id) ?? 0) + (dt[i] ?? 0)));
    for (const [id, us] of tick) {
      const n = byId.get(id);
      const k = `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`;
      self.set(k, (self.get(k) ?? 0) + us);
    }
    const total = [...self.values()].reduce((x, y) => x + y, 0);
    console.log(`profile ${label} (self time, ${(total / 1e6).toFixed(1)} s):`);
    for (const [k, us] of [...self].sort((x, y) => y[1] - x[1]).slice(0, 25)) console.log(`  ${((us / total) * 100).toFixed(1).padStart(5)}%  ${k}`);
    const byFile = new Map();
    for (const [k, us] of self) { const f = k.split(' ').pop().split(':')[0] || '(native)'; byFile.set(f, (byFile.get(f) ?? 0) + us); }
    console.log('  by file: ' + [...byFile].sort((x, y) => y[1] - x[1]).slice(0, 14).map(([f, us]) => `${f} ${((us / total) * 100).toFixed(1)}%`).join(', '));
  }
  const b0 = await metric('TaskDuration');
  let heap = 0;
  for (let i = 0; i < secs * 2; i++) (await sleep(500), (heap = Math.max(heap, await metric('JSHeapUsedSize'))));
  const busy = ((await metric('TaskDuration')) - b0) * 1000;
  const t = await p.evaluate(() => window.__fps.t.slice());
  const tex = await p.evaluate(() => {
    const g = window.__game;
    let bytes = 0, n = 0;
    for (const key of g.textures.getTextureKeys()) for (const src of g.textures.get(key).source) (bytes += (src.width || 0) * (src.height || 0) * 4, n++);
    const top = window.__texTop ? g.textures.getTextureKeys().map((k) => [k, g.textures.get(k).source.reduce((x, s) => x + (s.width || 0) * (s.height || 0) * 4, 0), g.textures.get(k).source.map((s) => `${s.width}x${s.height}`).join('+')]).sort((x, y) => y[1] - x[1]).slice(0, 25).map(([k, b, d]) => `${(b / 1048576).toFixed(1)}MB ${k} ${d}`) : undefined;
    return { mb: +(bytes / 1048576).toFixed(1), sources: n, top };
  });
  if (tex.top) console.log(`textures ${label}:\n  ` + tex.top.join('\n  '));
  delete tex.top;
  const q = await p.evaluate(() => JSON.stringify(window.__augQ ?? null));
  const d = t.slice(1).map((x, i) => x - t[i]).sort((x, y) => x - y);
  const r = { scene: label, fps: +((t.length - 1) / ((t[t.length - 1] - t[0]) / 1000)).toFixed(1), p50: Math.round(d[Math.floor(d.length / 2)]), p95: Math.round(d[Math.floor(d.length * 0.95)]), worst: Math.round(d[d.length - 1]), busyMsPerFrame: +(busy / Math.max(1, t.length - 1)).toFixed(1), q, heapMB: +(heap / 1048576).toFixed(1), texMB: tex.mb, textures: tex.sources, ...(await extra()) };
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  return r;
}

async function page(b) {
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  await ctx.addInitScript(() => localStorage.setItem('samguk-prefs', JSON.stringify({ music: 0, sfx: 0 })));
  if (a.includes('--tex')) await ctx.addInitScript(() => (window.__texTop = true));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  return { ctx, p, cdp: await ctx.newCDPSession(p) };
}

(async () => {
  // (the real GPU, D3D11 through ANGLE, as a phone draws on its GPU; --soft: the software renderer)
  const b = await chromium.launch(a.includes('--soft') ? {} : { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const out = [];
  if (ONLY.includes('aug')) {
    const { ctx, p, cdp } = await page(b);
    await p.goto(`${URL}/?aug`, { timeout: 180000, waitUntil: 'domcontentloaded' });
    await p.waitForSelector('.augtile', { timeout: 120000 });
    await p.click('.augtile');
    await p.click('.augpick .hero');
    await sleep(1500);
    await p.evaluate((j) => window.__augLoad(j), fs.readFileSync(STATE, 'utf8'));
    out.push(await measure(p, cdp, 'aug late', () => p.evaluate(() => ({ round: window.td.sim.round, enemies: window.td.sim.enemies.filter((e) => e.hp > 0).length }))));
    await ctx.close();
  }
  if (ONLY.includes('coop4')) {
    const { ctx, p, cdp } = await page(b);
    await p.goto(`${URL}/?coop4&seed=7`, { timeout: 180000, waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__game?.scene.getScene('game')?.sys.isActive(), null, { timeout: 120000 });
    await sleep(1500);
    // the smart bots play all four zones to a late wave (castles held), then the game runs on by itself
    await p.evaluate(async () => {
      const S = await import('/src/sim/index.ts');
      const c = window.__game.scene.getScene('game').client;
      c.stop();
      const s = c.sim;
      while (s.round < 70) {
        const cmds = [];
        if (s.tick % 5 === 0) for (const seat of [1, 2, 3, 4]) { const x = S.smartBotCommand(s, S.seatTeam(seat), seat); if (x) cmds.push(x); }
        S.step(s, cmds);
        if (s.castles) s.castles = s.castles.map((h) => Math.max(h, 50));
        if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = 100));
      }
      c.start();
    });
    if (a.includes('--paused')) await p.evaluate(() => (window.__game.scene.getScene('game').client.paused = true)); // (the drawing alone: the sim stands still)
    if (a.includes('--q0')) await p.evaluate(() => setInterval(() => window.__augQ && (window.__augQ.level = 0, window.__augQ.ema = 16), 50)); // (diagnosis: the quality step held at full)
    if (a.includes('--noglow')) console.log('glows cleared', await p.evaluate(() => { let n = 0; for (const o of window.__game.scene.getScene('game').children.list) if (o.preFX && o.preFX.list.length) (o.preFX.clear(), n++); return n; }));
    out.push(await measure(p, cdp, '4인 late', () => p.evaluate(() => { const s = window.__game.scene.getScene('game').client.sim; return { round: s.round, enemies: s.enemies.filter((e) => e.hp > 0).length, units: s.units.filter((u) => u.cell >= 0).length }; })));
    await ctx.close();
  }
  if (ONLY.includes('duel')) {
    const { ctx, p, cdp } = await page(b);
    await p.goto(`${URL}/?solo`, { timeout: 180000, waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__game?.scene.getScene('game')?.sys.isActive(), null, { timeout: 120000 });
    await sleep(1500);
    const cmds = await p.evaluate(async () => {
      const S = await import('/src/sim/index.ts');
      const c = window.__game.scene.getScene('game').client;
      c.stop();
      const s = c.sim;
      delete s.duelSeed;
      while (s.round < 45) {
        const x = s.tick % 5 === 0 ? S.smartBotCommand(s, 0, 1) : undefined;
        S.step(s, x ? [x] : []);
        if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = 100));
      }
      const d = S.forceDuel(s, 5, 'swarm', 'mengyou', 3);
      const gens = S.fieldGenerals(s).slice(0, d.n);
      c.start();
      return gens.map((u, i) => ({ t: 'duelPlace', seat: 1, unit: u.id, cell: (i * 3 + 2) % S.DUEL_CELLS.length }));
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); // (slowed before the fight: it lasts only seconds)
    await p.evaluate((cmds) => {
      const c = window.__game.scene.getScene('game').client;
      for (const x of cmds) c.send(x);
      c.send({ t: 'duelStart', seat: 1 });
    }, cmds);
    await p.waitForFunction(() => window.__game.scene.getScene('game').client.sim.duel?.phase === 'fight', null, { timeout: 30000 });
    out.push(await measure(p, cdp, '일기토 5v5', () => p.evaluate(() => ({ foes: window.__game.scene.getScene('game').client.sim.duel?.sub.enemies.length ?? 0, stillFighting: window.__game.scene.getScene('game').client.sim.duel?.phase === 'fight' })), 4, 200)); // (the fight is short: 4 s right away)
    await ctx.close();
  }
  for (const r of out) console.log(JSON.stringify(r));
  await b.close();
})();
