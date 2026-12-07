// 증강 개인 phone FPS: the offline ?aug game on a phone viewport (393x852, CPU x4 slower via CDP), a saved late state
// loaded (window.__augLoad, dev server only; states from scripts/aug-perf.ts --save), FPS over --secs seconds.
//   node scripts/aug-fps.cjs drafts/perf-r80.json [url=http://localhost:5201] [--secs 10] [--rate 4]
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const fs = require('node:fs');
const a = process.argv.slice(2);
const arg = (k, d) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const STATE = a[0];
const URL = a[1] && !a[1].startsWith('--') ? a[1] : 'http://localhost:5201';
const SECS = Number(arg('--secs', '10'));
const RATE = Number(arg('--rate', '4'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  // --gpu: the real GPU (D3D11 through ANGLE) instead of the software renderer (a phone has a GPU)
  const b = await chromium.launch(a.includes('--gpu') ? { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader=false'] } : {});
  const ctx = await b.newContext(a.includes('--pc') ? { viewport: { width: 1600, height: 960 } } : { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); // (--pc: a desktop window, use with --rate 1)
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(`${URL}/?aug`, { timeout: 150000, waitUntil: 'domcontentloaded' });
  await p.waitForSelector('.augtile', { timeout: 60000 });
  await p.click('.augtile');
  await p.click('.augpick .hero');
  await sleep(1500);
  if (a.includes('--gpu')) console.log('gl', await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl'); const d = g && g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : String(!!g); }));
  console.log('loaded', JSON.stringify(await p.evaluate((j) => window.__augLoad(j), fs.readFileSync(STATE, 'utf8'))));
  if (a.includes('--partner')) console.log('partner', JSON.stringify(await p.evaluate((j) => window.__augPartner(j), fs.readFileSync(arg('--partner', STATE), 'utf8'))));
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  await sleep(Number(arg('--warm', '2')) * 1000); // (the page warms up first: JIT, textures, the loaded state's first ticks)
  if (a.includes('--paused')) await p.evaluate(() => window.__augPause(true)); // (the drawing alone)
  if (a.includes('--hidedom')) await p.evaluate(() => { const c = document.querySelector('canvas'); for (const el of document.body.children) if (el !== c && !el.contains(c)) el.style.display = 'none'; }); // (diagnosis: is the page's HTML part of the cost)
  // frames counted in the page (a counter read after the wait: a frame of several seconds still finishes the run)
  await p.evaluate(() => {
    const w = window;
    w.__fps = { n: 0, t: [] };
    const f = (now) => {
      w.__fps.n++;
      w.__fps.t.push(now);
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  // the main thread's busy time per frame (CDP TaskDuration, throttled ms): steadier than fps, which snaps to the screen's refresh steps
  await cdp.send('Performance.enable');
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
  // --reps N: N windows of --secs; the best one is reported too (another process on the machine only ever adds time)
  const REPS = Number(arg('--reps', '1'));
  const wins = [];
  for (let k = 0; k < REPS; k++) {
    await p.evaluate(() => { window.__fps.n = 0; window.__fps.t = []; });
    const b0 = await busy();
    await sleep(SECS * 1000);
    const busyMs = (await busy()) - b0;
    const t = await p.evaluate(() => window.__fps.t.slice());
    wins.push({ t, busyMs });
  }
  const best = wins.reduce((x, y) => (y.t.length / y.busyMs > x.t.length / x.busyMs ? y : x));
  if (REPS > 1) console.log('windows fps', wins.map((w) => +((w.t.length - 1) / ((w.t[w.t.length - 1] - w.t[0]) / 1000)).toFixed(1)).join(' '));
  const { t, busyMs } = best;
  console.log('augQuality', await p.evaluate(() => JSON.stringify(window.__augQ ?? null)));
  const d = t.slice(1).map((x, i) => x - t[i]).sort((x, y) => x - y);
  const r = d.length
    ? { frames: t.length, fps: +((t.length - 1) / ((t[t.length - 1] - t[0]) / 1000)).toFixed(1), p50: +d[Math.floor(d.length / 2)].toFixed(0), p95: +d[Math.floor(d.length * 0.95)].toFixed(0), worst: +d[d.length - 1].toFixed(0) }
    : { frames: t.length, fps: 0 };
  console.log(JSON.stringify({ state: STATE, cpuSlowdown: RATE, secs: SECS, ...r, busyMsPerFrame: +(busyMs / Math.max(1, t.length - 1)).toFixed(1) }));
  await b.close();
})();
