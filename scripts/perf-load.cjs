// Load time on a phone (2026-12-11): a production build served by `vite preview`, a phone viewport, CPU x4 slower and a
// fast-4G network (CDP: 9 Mbps down, 150 ms latency), an empty cache. Times: navigation -> the title's start button
// (#tgo) and navigation (?solo, the offline 1인 game) -> the game scene running; the bytes fetched for each.
//   node scripts/perf-load.cjs [url=http://localhost:4173] [--runs 2]
const { chromium } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const a = process.argv.slice(2);
const URL = a[0] && !a[0].startsWith('--') ? a[0] : 'http://localhost:4173';
const RUNS = Number(a.includes('--runs') ? a[a.indexOf('--runs') + 1] : 2);

async function one(b, path, ready) {
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR' });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (9e6 / 8), uploadThroughput: (1.5e6 / 8) });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let bytes = 0;
  cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
  const t0 = Date.now();
  await p.goto(URL + path, { waitUntil: 'commit', timeout: 300000 });
  await p.waitForFunction(ready, null, { timeout: 300000, polling: 100 });
  const ms = Date.now() - t0;
  await ctx.close();
  return { ms, mb: +(bytes / 1048576).toFixed(1) };
}

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const [name, path, ready] of [
    ['title', '/', () => !!document.querySelector('#tgo') && document.querySelector('#tgo').getClientRects().length > 0],
    ['first game (?solo)', '/?solo', () => !!window.__game?.scene.getScene('game')?.sys.isActive() && (window.__game.loop.frame ?? 0) > 30],
  ]) {
    const r = [];
    for (let i = 0; i < RUNS; i++) r.push(await one(b, path, ready));
    console.log(JSON.stringify({ load: name, ms: r.map((x) => x.ms), mb: r[0].mb }));
  }
  await b.close();
})();
