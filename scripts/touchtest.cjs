// Phone touch check (real touch events through the DevTools protocol, not mouse): an iPhone-size and an Android-size
// landscape screen. In a solo game: drag barracks -> cell, cell -> cell, cell -> occupied cell (swap), cell -> barracks,
// cell -> shared cell; a small wiggle (< 8 px) stays a tap; tap = select, tap an empty cell = move there; long press =
// the info card; the settings sliders by finger; the 4-player board pan (?coop4). Screenshots mid-drag in shots/.
//   node scripts/touchtest.cjs [url=http://localhost:5196]   (Playwright from D:/ai-game/_tools/pw)
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');
const path = require('node:path');
const fs = require('node:fs');

const URL = process.argv[2] ?? 'http://localhost:5196';
const SHOTS = path.join(__dirname, '..', 'shots', 'touch');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (dev, name, pass, info = '') => (results.push({ dev, name, pass, info }), console.log(`${pass ? 'PASS' : 'FAIL'} [${dev}] ${name}${info ? ` - ${info}` : ''}`));

const PHONES = {
  iPhone: { ...devices['iPhone 13 landscape'], defaultBrowserType: undefined },
  Android: { ...devices['Pixel 7 landscape'], defaultBrowserType: undefined },
};

(async () => {
  const b = await chromium.launch();
  for (const [name, dev] of Object.entries(PHONES)) {
    const ctx = await b.newContext({ ...dev, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(`[${name}] pageerror`, e.message));
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
    /** A finger drag in steps (a real swipe), pausing on the way for a screenshot if asked. */
    /**
     * Where a finger must stop so the dragged general (drawn LIFT tiles above the finger, less near the screen's
     * bottom edge: src/game/scene.ts lift) is over the screen point z. Mouse: z itself.
     */
    const fingerFor = async (z) => {
      const g = await p.evaluate(() => {
        const c = document.querySelector('#game canvas').getBoundingClientRect();
        const k = c.width / (parseFloat(document.querySelector('#game canvas').style.width) || 1200);
        const cell = window.__playRects().find((r) => r.kind === 'cell');
        return { tile: cell.h * k, bottom: c.bottom };
      });
      const lift = (fy) => 0.85 * g.tile * Math.max(0, Math.min(1, (g.bottom - fy) / (1.5 * g.tile)));
      let fy = z[1];
      for (let i = 0; i < 30; i++) fy = z[1] + lift(fy);
      return [z[0], Math.min(fy, g.bottom - 1)];
    };
    const drag = async (a, z0, shot, raw = false) => {
      const z = raw ? z0 : await fingerFor(z0);
      await touch('touchStart', [a]);
      const n = 12;
      for (let i = 1; i <= n; i++) {
        await touch('touchMove', [[a[0] + ((z[0] - a[0]) * i) / n, a[1] + ((z[1] - a[1]) * i) / n]]);
        await sleep(16);
      }
      await sleep(120);
      let lifted = false;
      if (shot) {
        lifted = await p.evaluate(() => document.body.classList.contains('unitdrag'));
        await p.screenshot({ path: path.join(SHOTS, `${name}-${shot}.png`) });
      }
      await touch('touchEnd', []);
      await sleep(250);
      return lifted;
    };
    const tap = async (a, holdMs = 60, wiggle = 0) => {
      await touch('touchStart', [a]);
      if (wiggle) await touch('touchMove', [[a[0] + wiggle, a[1]]]);
      await sleep(holdMs);
      await touch('touchEnd', []);
      await sleep(250);
    };
    /** Client px of a play rect (stage px -> the canvas on the page). */
    const rects = async () =>
      p.evaluate(() => {
        const c = document.querySelector('#game canvas').getBoundingClientRect();
        const k = c.width / (parseFloat(document.querySelector('#game canvas').style.width) || 1200); // (phones: the stage is as wide as the screen)
        return window.__playRects().map((r) => ({ ...r, cx: c.left + (r.x + r.w / 2) * k, cy: c.top + (r.y + r.h / 2) * k }));
      });
    const at = (rs, kind, zone, i) => {
      const r = rs.find((q) => q.kind === kind && q.zone === zone && q.i === i);
      return r && [r.cx, r.cy];
    };
    const units = () => p.evaluate(() => window.td.sim.units.filter((u) => u.team === window.td.team).map((u) => ({ id: u.id, cell: u.cell, slot: u.slot })));
    const unit = async (id) => (await units()).find((u) => u.id === id);

    // ---- onestore home -> 혼자 하기
    await p.goto(URL);
    await p.waitForSelector('#tgo', { timeout: 20000 });
    await p.tap('#tgo');
    await p.waitForSelector('#ohsolo');
    await p.tap('#ohsolo');
    await p.waitForFunction(() => window.td && window.td.sim && !window.td.net && document.querySelector('#game canvas'));
    await sleep(800);
    // gold for the test and four generals in the barracks (stopped before round 1: nothing attacks)
    await p.evaluate(() => {
      const td = window.td;
      td.holdUntil = performance.now() + 600_000;
      td.sim.teams[td.team].gold = 5000;
      for (let i = 0; i < 4; i++) td.send({ t: 'draw', seat: td.seat });
    });
    await sleep(800);
    let rs = await rects();
    const [u1, u2, u3, u4] = await units();
    ok(name, 'setup: 4 generals in the barracks', !!u4 && [u1, u2, u3, u4].every((u) => u.cell < 0), JSON.stringify(await units()));

    // 1) barracks -> cell (drag)
    // four board cells both test generals may stand on (a melee general needs a cell next to the road)
    const cells = rs.filter((r) => r.kind === 'cell' && r.zone === 0).map((r) => r.i);
    const fine = [];
    for (const c of cells) if (await p.evaluate(([a, b, c]) => window.__canStand(a, c) && window.__canStand(b, c), [u1.id, u2.id, c])) fine.push(c);
    const [CA, CB, CC, CD] = [fine[0], fine[2], fine[Math.floor(fine.length / 2)], fine[fine.length - 1]];
    console.log(`[${name}] cells used ${CA}, ${CB}, ${CC}, ${CD} (of ${fine.length} open to both)`);
    const lifted = await drag(at(rs, 'slot', 0, u1.slot), at(rs, 'cell', 0, CA), 'drag-barracks-to-cell');
    ok(name, 'drag barracks -> board cell', (await unit(u1.id)).cell === CA, `cell ${(await unit(u1.id)).cell}; lifted (HUD fades) ${lifted}`);
    rs = await rects();
    await drag(at(rs, 'slot', 0, u2.slot), at(rs, 'cell', 0, CB));
    ok(name, 'drag barracks -> board cell (2nd)', (await unit(u2.id)).cell === CB);

    // 2) cell -> empty cell
    await drag(at(rs, 'cell', 0, CA), at(rs, 'cell', 0, CC), 'drag-cell-to-cell');
    ok(name, 'drag cell -> empty cell', (await unit(u1.id)).cell === CC, `cell ${(await unit(u1.id)).cell}`);

    // 3) cell -> occupied cell (the two swap)
    await drag(at(rs, 'cell', 0, CC), at(rs, 'cell', 0, CB));
    const s1 = await unit(u1.id);
    const s2 = await unit(u2.id);
    ok(name, 'drag cell -> occupied cell (swap)', s1.cell === CB && s2.cell === CC, `moved ${s1.cell}, other ${s2.cell}`);

    // 4) cell -> barracks (an empty slot)
    rs = await rects();
    const used = new Set((await units()).filter((u) => u.cell < 0).map((u) => u.slot));
    const free = [0, 1, 2, 3, 4, 5, 6, 7].find((i) => !used.has(i) && at(rs, 'slot', 0, i));
    await drag(at(rs, 'cell', 0, CC), at(rs, 'slot', 0, free), 'drag-cell-to-barracks');
    ok(name, 'drag cell -> barracks', (await unit(u2.id)).cell < 0, `slot ${free}`);

    // 5) barracks -> shared cell (the middle; a general there is locked in place for a while: a game rule)
    const shared = rs.find((r) => r.kind === 'shared');
    if (shared) {
      rs = await rects();
      const from = (await unit(u2.id)).slot;
      await drag(at(rs, 'slot', 0, from), [shared.cx, shared.cy], 'drag-to-shared');
      const c = (await unit(u2.id)).cell;
      ok(name, 'drag barracks -> shared cell', c >= 100, `cell ${c}`);
    } else ok(name, 'drag barracks -> shared cell', true, 'no shared cell on this map');

    // 6) tap = select; a < 8 px wiggle is still a tap (no drag); tap an empty cell = move there
    await p.evaluate(() => (window.td.selected = null));
    await tap(at(rs, 'cell', 0, CB), 80, 5);
    const sel = await p.evaluate(() => window.td.selected);
    ok(name, 'tap (with a 5 px wiggle) selects, no drag', sel === u1.id && (await unit(u1.id)).cell === CB, `selected ${sel}`);
    await tap(at(rs, 'cell', 0, CD));
    ok(name, 'tap an empty cell moves the selected general there', (await unit(u1.id)).cell === CD, `cell ${(await unit(u1.id)).cell}`);

    // 7) long press (~400 ms held still) = the info card
    await p.evaluate(() => ((window.td.selected = null), (window.td.detail = false)));
    await touch('touchStart', [at(rs, 'cell', 0, CD)]);
    await sleep(650);
    await p.screenshot({ path: path.join(SHOTS, `${name}-longpress.png`) });
    await touch('touchEnd', []);
    await sleep(300);
    const card = await p.evaluate(() => ({ detail: window.td.detail, sel: window.td.selected }));
    ok(name, 'long press opens the info card', card.detail && card.sel === u1.id, JSON.stringify(card));
    ok(name, 'the lift after a long press is not a click (no move)', (await unit(u1.id)).cell === CD);
    await p.evaluate(() => ((window.td.detail = false), (window.td.selected = null)));
    await sleep(300);

    // 8) barracks -> barracks? (a drag onto its own slot = nothing) and the page never scrolled / zoomed
    const vp = await p.evaluate(() => ({ sx: window.scrollX, sy: window.scrollY, zoom: window.visualViewport?.scale ?? 1 }));
    ok(name, 'no page scroll / zoom after all the drags', vp.sx === 0 && vp.sy === 0 && vp.zoom === 1, JSON.stringify(vp));

    // 9) settings sliders by finger
    await p.locator('.menubtn').first().tap();
    await sleep(300);
    const gear = p.locator('.hmenu button', { hasText: '설정' }).first();
    if (await gear.isVisible().catch(() => false)) {
      await gear.tap();
      await sleep(400);
      const sl = p.locator('input[type=range]').first();
      const box = await sl.boundingBox();
      const before = await sl.inputValue();
      await drag([box.x + box.width * 0.9, box.y + box.height / 2], [box.x + box.width * 0.15, box.y + box.height / 2], undefined, true);
      const after = await sl.inputValue();
      ok(name, 'settings slider dragged by finger', Number(after) < Number(before) - 30, `${before} -> ${after}`);
      await p.keyboard.press('Escape');
    } else ok(name, 'settings slider dragged by finger', false, 'no 설정 button found');

    // 10) the 4-player board: one-finger pan
    await p.goto(`${URL}?coop4`);
    await p.waitForFunction(() => window.td && window.__game && document.querySelector('#game canvas'));
    await sleep(1500);
    const cam = () => p.evaluate(() => {
      const c = window.__game.scene.scenes[0].cameras.main;
      return [Math.round(c.scrollX), Math.round(c.scrollY)];
    });
    const c0 = await cam();
    const vw = dev.viewport.width;
    const vh = dev.viewport.height;
    await drag([vw * 0.5, vh * 0.25], [vw * 0.2, vh * 0.25], 'pan4', true);
    const c1 = await cam();
    ok(name, '4인 맵: one-finger pan moves the board', c1[0] !== c0[0] || c1[1] !== c0[1], `camera ${c0} -> ${c1}`);
    await ctx.close();
  }
  const pass = results.filter((r) => r.pass).length;
  console.log(JSON.stringify({ passed: pass, of: results.length }));
  await b.close();
  process.exit(pass === results.length ? 0 : 1);
})();
