// A REAL 2-player co-op match on phones (onestore): two clients press 빠른 매칭, get paired, the game starts; then on
// one of them, with real touch events (DevTools protocol): pan the view left / right / up / down from empty ground,
// release (the view stays), the 내 진영 button (shown away from my camp, brings it back), and barracks -> board by
// drag. Optional GIF frames of the panning (--frames: shots/coopcam/<size>-NNN.png).
//   node scripts/coopcam.cjs [url=http://localhost:5196] [--frames]
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const URL = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5196';
const FRAMES = process.argv.includes('--frames');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (dev, name, pass, info = '') => (results.push({ pass }), console.log(`${pass ? 'PASS' : 'FAIL'} [${dev}] ${name}${info ? ` - ${info}` : ''}`));

(async () => {
  const b = await chromium.launch();
  for (const [w, h, dev] of [[915, 412, devices['Pixel 7 landscape']], [844, 390, devices['iPhone 13 landscape']]]) {
    const name = `${w}x${h}`;
    const open = async (nick) => {
      const ctx = await b.newContext({ ...dev, defaultBrowserType: undefined, viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => console.log(`[${nick}] pageerror`, e.message));
      await p.goto(URL);
      await p.evaluate((n) => localStorage.setItem('samguk-nick', n), nick);
      await p.reload();
      await p.waitForSelector('#tgo', { timeout: 20000 });
      await p.tap('#tgo');
      await p.waitForSelector('#ohquick');
      return { p, ctx };
    };
    const A = await open(`가${w}`);
    const B = await open(`나${w}`);
    await A.p.tap('#ohquick');
    await sleep(400);
    await B.p.tap('#ohquick');
    await A.p.waitForFunction(() => window.td && window.td.netStarted && window.td.sim && window.__cam && typeof window.__playRects === 'function', null, { timeout: 30000 });
    await B.p.waitForFunction(() => window.td && window.td.netStarted, null, { timeout: 30000 });
    const seat = await A.p.evaluate(() => window.td.seat);
    ok(name, '빠른 매칭: a real 2-player co-op game started on both phones', true, `seat ${seat}, mode ${await A.p.evaluate(() => window.td.sim.mode ?? 2)}`);
    await sleep(1500);
    const p = A.p;
    const cdp = await A.ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
    let frame = 0;
    const dir = path.join(__dirname, '..', 'shots', 'coopcam');
    if (FRAMES) fs.mkdirSync(dir, { recursive: true });
    const snap = async () => FRAMES && (await p.screenshot({ path: path.join(dir, `${name}-${String(frame++).padStart(3, '0')}.png`) }));
    const cam = () => p.evaluate(() => window.__cam);
    /** One finger from a to z on the screen, in steps (frames on the way). */
    const drag = async (a, z, steps = 14) => {
      await touch('touchStart', [a]);
      for (let i = 1; i <= steps; i++) {
        await touch('touchMove', [[a[0] + ((z[0] - a[0]) * i) / steps, a[1] + ((z[1] - a[1]) * i) / steps]]);
        await sleep(30);
        if (i % 2 === 0) await snap();
      }
      await touch('touchEnd', []);
      await sleep(250);
    };
    // empty ground: the center road between the two boards (no general there), in screen px
    const ground = () =>
      p.evaluate(() => {
        const c = document.querySelector('#game canvas').getBoundingClientRect();
        const k = c.width / parseFloat(document.querySelector('#game canvas').style.width);
        const road = window.__playRects().filter((r) => r.kind === 'road');
        const mid = road.sort((a, b) => Math.abs(a.x + a.w / 2 - (window.innerWidth / k) * 0.5) - Math.abs(b.x + b.w / 2 - (window.innerWidth / k) * 0.5))[0];
        return [c.left + (mid.x + mid.w / 2) * k, c.top + (mid.y + mid.h / 2) * k];
      });
    const home = async () => p.evaluate(() => !!document.querySelector('.homecam') && getComputedStyle(document.querySelector('.homecam')).display !== 'none');

    const c0 = await cam();
    await snap();
    ok(name, 'starts on my camp, no 내 진영 button', !(await home()), `center ${c0.cx},${c0.cy}`);
    // right (finger to the left): toward the other camp
    let g = await ground();
    await drag(g, [g[0] - w * 0.45, g[1]]);
    const c1 = await cam();
    ok(name, 'pan right (finger left): toward the other camp', c1.cx > c0.cx + 50, `cx ${c0.cx} -> ${c1.cx}`);
    await sleep(700);
    const c1b = await cam();
    ok(name, 'released: the view stays (no snap back)', Math.abs(c1b.cx - c1.cx) < 2 && Math.abs(c1b.cy - c1.cy) < 2, `cx ${c1.cx} -> ${c1b.cx} after 0.7 s`);
    ok(name, '내 진영 button shows away from my camp', await home());
    // down (finger up): toward the castle at the bottom center
    g = [w * 0.5, h * 0.7];
    await drag(g, [g[0], g[1] - h * 0.6]);
    const c2 = await cam();
    ok(name, 'pan down (finger up): toward the castle', c2.cy > c1b.cy + 40, `cy ${c1b.cy} -> ${c2.cy} (world height ${c2.world[1]})`);
    await snap();
    const castleOn = await p.evaluate(() => {
      const v = window.__cam;
      return v.cy + 720 / v.zoom / 2 >= window.__cam.world[1] - 2;
    });
    ok(name, 'the bottom edge (castle) can be reached', castleOn);
    // up and left
    g = [w * 0.5, h * 0.35];
    await drag(g, [g[0] + w * 0.4, g[1] + h * 0.55]);
    const c3 = await cam();
    ok(name, 'pan up-left (finger down-right)', c3.cy < c2.cy - 40 && c3.cx < c2.cx - 40, `(${c2.cx},${c2.cy}) -> (${c3.cx},${c3.cy})`);
    // clamped at the map's edges: a long drag cannot leave the map
    g = [w * 0.5, h * 0.5];
    await drag(g, [g[0] + w * 0.9, g[1] + h * 0.9]);
    const c4 = await cam();
    const vw = parseFloat(await p.evaluate(() => document.querySelector('#game canvas').style.width)) / c4.zoom;
    ok(name, 'clamped at the map edge', Math.abs(c4.cx - vw / 2) < 2 && Math.abs(c4.cy - 720 / c4.zoom / 2) < 2, `(${c4.cx},${c4.cy})`);
    // 내 진영: back home
    if (await home()) await p.tap('.homecam');
    await sleep(900);
    await snap();
    const c5 = await cam();
    ok(name, '내 진영 button returns to my camp (and hides)', Math.abs(c5.cx - c0.cx) < 3 && Math.abs(c5.cy - c0.cy) < 3 && !(await home()), `(${c5.cx},${c5.cy})`);
    // a drag starting on a general still moves it; a tiny move stays a tap
    await p.evaluate(() => {
      const td = window.td;
      td.sim.teams[td.team].gold = Math.max(td.sim.teams[td.team].gold, 50);
      td.send({ t: 'draw', seat: td.seat });
    });
    await sleep(1500);
    const placed = await p.evaluate(() => {
      const td = window.td;
      const u = td.sim.units.find((x) => x.team === td.team && x.cell < 0);
      const c = document.querySelector('#game canvas').getBoundingClientRect();
      const k = c.width / parseFloat(document.querySelector('#game canvas').style.width);
      const rs = window.__playRects();
      const s = rs.find((r) => r.kind === 'slot' && r.zone === td.team && r.i === u.slot);
      const open = rs.filter((r) => r.kind === 'cell' && r.zone === td.team && window.__canStand(u.id, r.i));
      const t = open[Math.floor(open.length / 2)];
      return { id: u.id, a: [c.left + (s.x + s.w / 2) * k, c.top + (s.y + s.h / 2) * k], z: [c.left + (t.x + t.w / 2) * k, c.top + (t.y + t.h / 2) * k], cell: t.i };
    });
    const before = await cam();
    // (the general is drawn 0.85 tile above the finger and lands where it is drawn: the finger stops that much lower)
    const tileH = await p.evaluate(() => { const c = document.querySelector('#game canvas').getBoundingClientRect(); return window.__playRects().find((r) => r.kind === 'cell').h * c.width / parseFloat(document.querySelector('#game canvas').style.width); });
    await drag(placed.a, [placed.z[0], placed.z[1] + 0.85 * tileH], 10);
    await sleep(1200); // (a room: the command goes through the server)
    const cell = await p.evaluate((id) => window.td.sim.units.find((u) => u.id === id)?.cell, placed.id);
    const after = await cam();
    ok(name, 'drag from the barracks moves the general (the view does not pan)', cell === placed.cell && after.cx === before.cx && after.cy === before.cy, `cell ${cell} (want ${placed.cell})`);
    // the other phone sees it too (lockstep)
    const other = await B.p.evaluate((id) => window.td.sim.units.find((u) => u.id === id)?.cell, placed.id);
    ok(name, 'the partner sees the general placed', other === placed.cell);
    // a tiny move on empty ground: a tap, no pan
    g = await ground();
    await drag(g, [g[0] + 4, g[1]], 2);
    const c6 = await cam();
    ok(name, 'a tiny move stays a tap (no pan)', c6.cx === after.cx && c6.cy === after.cy);
    // the castle hit while it is off the screen (my camp's view: the castle is below it): nobody defends round 1
    if (w === 915) {
      await p.evaluate(() => {
        window.__hits = [];
        const ef = () => document.querySelector('.edgeflash');
        new MutationObserver(() => 0).observe(document.body, { childList: true });
        setInterval(() => {
          const e = ef();
          const d = document.querySelector('.topbar .hpdelta');
          if (e?.classList.contains('on') && getComputedStyle(e).opacity > 0.05) window.__hits.push(['edge', d?.textContent ?? '', d?.classList.contains('on') ?? false, window.td.sim.castleHp]);
        }, 50);
      });
      const t0 = Date.now();
      let hit = null;
      while (Date.now() - t0 < 90000 && !hit) {
        await sleep(500);
        hit = await p.evaluate(() => window.__hits[0] ?? null);
      }
      if (hit) await snap();
      if (hit) await p.screenshot({ path: path.join(__dirname, '..', 'shots', 'coopcam', `${name}-castlehit.png`) });
      ok(name, 'castle hit off-screen: red screen edge + the HP change in the top bar', !!hit && /성 -\d+/.test(hit[1]) && hit[2], JSON.stringify(hit));
    }
    await A.ctx.close();
    await B.ctx.close();
  }
  const pass = results.filter((r) => r.pass).length;
  console.log(JSON.stringify({ passed: pass, of: results.length }));
  await b.close();
  process.exit(pass === results.length ? 0 : 1);
})();
