// 일기토 frame rate on a phone-like screen: a 1인 game played by the bot to round 45, then a 5v5 swarm duel; the
// page's frames per second during the fight (requestAnimationFrame), landscape phone viewport, touch, CPU slowed
// down CPU x times (CDP). Needs the dev server (default :5190) and Playwright from D:/ai-game/_tools/pw.
//   node scripts/duel-fps.cjs [cpu=4] [gif]     (gif: also store/duel.gif from a desktop run, ffmpeg from imageio)
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:5190/';
const CPU = Number(process.argv[2] ?? 4);
const GIF = process.argv.includes('gif');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setup(p, kind, n) {
  await p.goto(BASE + '?solo');
  await sleep(2500);
  return p.evaluate(
    async ([kind, n]) => {
      const S = await import('/src/sim/index.ts');
      const c = window.__game.scene.getScene('game').client;
      c.stop();
      const s = c.sim;
      delete s.duelSeed;
      while (s.round < 45) {
        const cmds = [];
        if (s.tick % 5 === 0) {
          const x = S.smartBotCommand(s, 0, 1);
          if (x) cmds.push(x);
        }
        S.step(s, cmds);
        if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = 100));
      }
      const d = S.forceDuel(s, n, kind, 'mengyou', 3);
      const gens = S.fieldGenerals(s).slice(0, d.n);
      const free = S.DUEL_CELLS.map((_, i) => i);
      const cmds = gens.map((u, i) => ({ t: 'duelPlace', seat: 1, unit: u.id, cell: free[(i * 3 + 2) % free.length] }));
      c.start();
      return { n: d.n, cmds };
    },
    [kind, n],
  );
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu'] });
  // phone: landscape, touch, CPU slowed
  const ctx = await b.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 2.6, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  await ctx.addInitScript(() => localStorage.setItem('samguk-prefs', JSON.stringify({ music: 0, sfx: 0 })));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  const cdp = await ctx.newCDPSession(p);
  const info = await setup(p, 'swarm', 5);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await p.evaluate((cmds) => {
    const c = window.__game.scene.getScene('game').client;
    for (const x of cmds) c.send(x);
    c.send({ t: 'duelStart', seat: 1 });
  }, info.cmds);
  await p.waitForFunction(() => window.__game.scene.getScene('game').client.sim.duel?.phase === 'fight', null, { timeout: 30000 });
  const fps = await p.evaluate(
    () =>
      new Promise((res) => {
        const t0 = performance.now();
        const gaps = [];
        let last = t0;
        const f = (t) => {
          gaps.push(t - last);
          last = t;
          const d = window.__game.scene.getScene('game').client.sim.duel;
          if (t - t0 < 8000 && d?.phase === 'fight') requestAnimationFrame(f);
          else {
            gaps.sort((a, b) => a - b);
            res({ sec: (t - t0) / 1000, fps: gaps.length / ((t - t0) / 1000), p95ms: gaps[Math.floor(gaps.length * 0.95)], foes: d?.sub.enemies.length ?? 0 });
          }
        };
        requestAnimationFrame(f);
      }),
  );
  console.log(JSON.stringify({ phone: '915x412 landscape, touch', cpuSlowdown: CPU, size: `${info.n}v${info.n} swarm`, ...fps }));
  await ctx.close();

  if (GIF) {
    // a desktop duel (mix 3v3: a champion's skills too) as a short GIF
    const dctx = await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'ko-KR' });
    await dctx.addInitScript(() => localStorage.setItem('samguk-prefs', JSON.stringify({ music: 0, sfx: 0 })));
    const q = await dctx.newPage();
    const inf = await setup(q, 'mix', 3);
    await q.evaluate((cmds) => (window.__cmds = cmds), inf.cmds);
    const dir = 'store/videos/duel_gif/';
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    await q.evaluate(() => {
      // (a forced duel opens without the sim's event: the scene gets it here, for its banner)
      const sc = window.__game.scene.getScene('game');
      const d = sc.client.sim.duel;
      sc.applyEvent({ e: 'duelOpen', n: d.n, kind: d.kind, champ: d.champ, cat: d.cat });
    });
    await sleep(600);
    let n = 0;
    const shot = async () => q.screenshot({ path: `${dir}${String(n++).padStart(4, '0')}.png`, clip: { x: 160, y: 40, width: 1040, height: 585 } });
    for (let i = 0; i < 12; i++) (await shot(), await sleep(80));
    await q.evaluate(() => {
      const c = window.__game.scene.getScene('game').client;
      const d = c.sim.duel;
      const S = window.__game.scene.getScene('game');
      void S;
      void d;
      for (const x of window.__cmds) c.send(x);
      c.send({ t: 'duelStart', seat: 1 });
    });
    for (let i = 0; i < 160; i++) {
      await shot();
      await sleep(60);
      if (!(await q.evaluate(() => !!window.__game.scene.getScene('game').client.sim.duel))) break;
    }
    console.log('gif frames', n);
    await dctx.close();
  }
  await b.close();
})();
