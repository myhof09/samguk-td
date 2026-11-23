// Phones: a second touch (a palm, the other thumb) during a general's drag must not cancel the drag, and the camera
// never zooms (no pinch on phones). Real touch events through the DevTools protocol, portrait iPhone and Android sizes.
//   node scripts/palmdrag.cjs [url=http://localhost:5190]      -> PASS / FAIL per size (exit 1 on a FAIL)
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const BASE = process.argv[2] ?? 'http://localhost:5190';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(b, name, dev, w, h) {
  const ctx = await b.newContext({ ...dev, viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  await p.goto(`${BASE}/?solo`);
  await p.waitForFunction(() => window.td && window.td.sim && window.__cam && window.__game);
  await sleep(1200);
  await p.evaluate(async () => {
    const td = window.td;
    td.holdUntil = performance.now() + 600000;
    td.sim.teams[td.team].gold = 100;
    td.send({ t: 'draw', seat: td.seat });
    await new Promise((r) => setTimeout(r, 600));
  });
  await sleep(600);
  // the drawn general's sprite and a board spot above it, in page px
  const at = await p.evaluate(() => {
    const g = window.__game;
    const cam = g.scene.getScene('game').cameras.main;
    const r = g.canvas.getBoundingClientRect();
    const toPage = (wx, wy) => [r.left + (((wx - cam.worldView.x) * cam.zoom + cam.x) / g.canvas.width) * r.width, r.top + (((wy - cam.worldView.y) * cam.zoom + cam.y) / g.canvas.height) * r.height];
    const img = g.scene.getScene('game').children.list.find((o) => o.type === 'Image' && o.texture?.key?.startsWith('spr_') && o.visible && o.y > 300);
    const u = window.td.sim.units.find((x) => x.team === window.td.team);
    return { id: u.id, from: toPage(img.x, img.y - 10), to: toPage(img.x + 60, img.y - 200), zoom: cam.zoom };
  });
  const [fx, fy] = at.from;
  const [tx, ty] = at.to;
  const step = (i) => [fx + ((tx - fx) * i) / 12, fy + ((ty - fy) * i) / 12];
  await touch('touchStart', [[fx, fy, 1]]);
  for (let i = 1; i <= 6; i++) (await touch('touchMove', [[...step(i), 1]]), await sleep(25));
  // the palm: lands, spreads (a pinch if it were one), lifts
  await touch('touchStart', [[...step(6), 1], [30, h - 120, 2]]);
  for (let i = 1; i <= 4; i++) (await touch('touchMove', [[...step(6), 1], [30 - i * 6, h - 120 + i * 20, 2]]), await sleep(25));
  const zMid = await p.evaluate(() => window.__game.scene.getScene('game').cameras.main.zoom);
  await touch('touchEnd', [[...step(6), 1]]);
  for (let i = 7; i <= 12; i++) (await touch('touchMove', [[...step(i), 1]]), await sleep(25));
  await touch('touchEnd', []);
  await sleep(500);
  const end = await p.evaluate((id) => ({ cell: window.td.sim.units.find((x) => x.id === id).cell, zoom: window.__game.scene.getScene('game').cameras.main.zoom }), at.id);
  const ok = end.cell >= 0 && Math.abs(zMid - at.zoom) < 1e-6 && Math.abs(end.zoom - at.zoom) < 1e-6;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: placed on cell ${end.cell}, zoom ${at.zoom.toFixed(3)} -> ${zMid.toFixed(3)} -> ${end.zoom.toFixed(3)}`);
  await ctx.close();
  return ok;
}

(async () => {
  const b = await chromium.launch();
  const a = await run(b, 'iPhone 390x844', devices['iPhone 13'], 390, 844);
  const c = await run(b, 'Android 412x915', devices['Pixel 7'], 412, 915);
  await b.close();
  process.exit(a && c ? 0 : 1);
})();
