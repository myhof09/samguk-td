// Placing generals from the barracks, on phones (real touch through the DevTools protocol) and desktops (mouse), in
// the onestore build: drag (quick / held first, as people do / starting a little off the slot), tap-tap (tap the
// general -> the open tiles light -> tap a tile), board -> board, board -> barracks, and 합성 from the selected
// general's card. Phone sizes 20:9 .. 16:9 (the side-column layout), desktop 1280x720 and 1920x1080.
//   node scripts/placetest.cjs [url=http://localhost:5196]   (Playwright from D:/ai-game/_tools/pw)
const { chromium, devices } = require('D:/ai-game/_tools/pw/node_modules/playwright');

const URL = process.argv[2] ?? 'http://localhost:5196';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const ok = (dev, name, pass, info = '') => (results.push({ dev, name, pass }), console.log(`${pass ? 'PASS' : 'FAIL'} [${dev}] ${name}${info ? ` - ${info}` : ''}`));

const SIZES = [
  ['Android 915x412', 915, 412, devices['Pixel 7 landscape'], true],
  ['iPhone 844x390', 844, 390, devices['iPhone 13 landscape'], true],
  ['iPhone Pro Max 932x430', 932, 430, devices['iPhone 13 landscape'], true],
  ['Galaxy 740x360', 740, 360, devices['Pixel 7 landscape'], true],
  ['16:9 phone 640x360', 640, 360, devices['Pixel 7 landscape'], true],
  ['desktop 1280x720', 1280, 720, null, false],
  ['desktop 1920x1080', 1920, 1080, null, false],
];

(async () => {
  const b = await chromium.launch();
  for (const [name, w, h, dev, phone] of SIZES) {
    const ctx = await b.newContext(phone ? { ...dev, defaultBrowserType: undefined, viewport: { width: w, height: h }, isMobile: true, hasTouch: true } : { viewport: { width: w, height: h } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(`[${name}] pageerror`, e.message));
    const cdp = phone ? await ctx.newCDPSession(p) : null;
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
    const down = (a) => (phone ? touch('touchStart', [a]) : p.mouse.move(a[0], a[1]).then(() => p.mouse.down()));
    const move = (a) => (phone ? touch('touchMove', [a]) : p.mouse.move(a[0], a[1]));
    const up = () => (phone ? touch('touchEnd', []) : p.mouse.up());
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
    const drag = async (a, z0, holdMs = 0) => {
      const z = phone ? await fingerFor(z0) : z0;
      await down(a);
      await sleep(holdMs);
      for (let i = 1; i <= 12; i++) {
        await move([a[0] + ((z[0] - a[0]) * i) / 12, a[1] + ((z[1] - a[1]) * i) / 12]);
        await sleep(16);
      }
      await sleep(100);
      lastSpot = await p.evaluate(() => window.__dragSpot ?? null); // the tile lit under the dragged general
      await up();
      await sleep(350);
    };
    let lastSpot = null;
    const tap = async (a) => {
      await down(a);
      await sleep(80);
      await up();
      await sleep(350);
    };
    const rects = () =>
      p.evaluate(() => {
        const c = document.querySelector('#game canvas').getBoundingClientRect();
        const k = c.width / (parseFloat(document.querySelector('#game canvas').style.width) || 1200); // (phones: the stage is as wide as the screen)
        return window.__playRects().map((r) => ({ ...r, cx: c.left + (r.x + r.w / 2) * k, cy: c.top + (r.y + r.h / 2) * k, ph: r.h * k }));
      });
    const at = (rs, kind, i) => {
      const r = rs.find((q) => q.kind === kind && q.zone === 0 && q.i === i);
      return r && [r.cx, r.cy];
    };
    const mine = () => p.evaluate(() => window.td.sim.units.filter((u) => u.team === window.td.team).map((u) => ({ id: u.id, cell: u.cell, slot: u.slot })));
    const unit = async (id) => (await mine()).find((u) => u.id === id);
    const reset = () =>
      p.evaluate(() => {
        const td = window.td;
        td.selected = null;
        td.detail = false;
        for (const u of td.sim.units) if (u.team === td.team && u.cell >= 0 && u.cell < 100) td.send({ t: 'store', seat: td.seat, unit: u.id });
      });

    await p.goto(URL);
    await p.waitForSelector('#tgo', { timeout: 20000 });
    await (phone ? p.tap('#tgo') : p.click('#tgo'));
    await p.waitForSelector('#ohsolo');
    await (phone ? p.tap('#ohsolo') : p.click('#ohsolo'));
    await p.waitForFunction(() => window.td && window.td.sim && document.querySelector('#game canvas') && typeof window.__playRects === 'function', null, { timeout: 30000 });
    await sleep(700);
    await p.evaluate(() => {
      const td = window.td;
      td.holdUntil = performance.now() + 600000;
      td.sim.teams[td.team].gold = 5000;
      for (let i = 0; i < 4; i++) td.send({ t: 'draw', seat: td.seat });
    });
    await sleep(700);
    const layout = await p.evaluate(() => ({ phone: document.documentElement.classList.contains('phonewide'), colw: getComputedStyle(document.documentElement).getPropertyValue('--colw') }));
    console.log(`\n== ${name}: ${phone ? 'touch' : 'mouse'}, side columns ${layout.phone ? layout.colw : 'off'}`);
    const [u1, u2] = await mine();
    let rs = await rects();
    // cells open to both test generals (a melee general needs a cell next to the road)
    const open = [];
    for (const r of rs.filter((q) => q.kind === 'cell' && q.zone === 0)) if (await p.evaluate(([a, b, c]) => window.__canStand(a, c) && window.__canStand(b, c), [u1.id, u2.id, r.i])) open.push(r.i);
    const [CA, CB, CC] = [open[0], open[Math.floor(open.length / 2)], open[open.length - 1]];

    const slotOf = async (id) => (await unit(id)).slot;
    // 1) quick drag barracks -> board
    await drag(at(rs, 'slot', await slotOf(u1.id)), at(rs, 'cell', CA));
    ok(name, 'drag barracks -> board (quick)', (await unit(u1.id)).cell === CA);
    ok(name, 'it lands on the tile lit while dragging (drawn above the finger)', !!lastSpot && lastSpot.cell === CA && (await unit(u1.id)).cell === lastSpot.cell, `lit ${JSON.stringify(lastSpot)}`);
    await reset();
    await sleep(300);
    // 2) held ~0.55 s first, then dragged (a long press must not swallow the drag)
    await drag(at(rs, 'slot', await slotOf(u1.id)), at(rs, 'cell', CA), 550);
    const held = await p.evaluate(() => window.td.detail);
    ok(name, 'drag barracks -> board (held first, then moved)', (await unit(u1.id)).cell === CA, `card left open: ${held}`);
    await reset();
    await sleep(300);
    // 3) the finger lands a little below the slot (a fingertip is bigger than a slot)
    const s3 = rs.find((q) => q.kind === 'slot' && q.zone === 0 && q.i === 0);
    const sl = await slotOf(u1.id);
    const sr = rs.find((q) => q.kind === 'slot' && q.zone === 0 && q.i === sl);
    await drag([sr.cx, sr.cy + s3.ph * 0.6], at(rs, 'cell', CA));
    const press = await p.evaluate(() => window.__lastPress);
    ok(name, 'drag starting a little below the slot', (await unit(u1.id)).cell === (phone ? CA : -1), phone ? `press ${JSON.stringify(press)}` : 'mouse: exact, no snapping (expected to stay)');
    await reset();
    await sleep(300);
    // 4) tap-tap: tap the general (the open tiles light), tap a tile
    await tap(at(rs, 'slot', await slotOf(u1.id)));
    const sel = await p.evaluate(() => window.td.selected);
    await tap(at(rs, 'cell', CB));
    ok(name, 'tap-tap barracks -> board', sel === u1.id && (await unit(u1.id)).cell === CB, `selected ${sel}`);
    // 5) board -> board (drag) and tap-tap
    rs = await rects();
    await drag(at(rs, 'cell', CB), at(rs, 'cell', CC));
    ok(name, 'drag board -> board', (await unit(u1.id)).cell === CC);
    await tap(at(rs, 'cell', CC));
    await tap(at(rs, 'cell', CA));
    ok(name, 'tap-tap board -> board', (await unit(u1.id)).cell === CA);
    // 6) board -> barracks (drag to an empty slot)
    const used = new Set((await mine()).filter((u) => u.cell < 0).map((u) => u.slot));
    const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((i) => !used.has(i) && at(rs, 'slot', i));
    await drag(at(rs, 'cell', CA), at(rs, 'slot', free));
    ok(name, 'drag board -> barracks', (await unit(u1.id)).cell < 0);
    // 7) 합성: select a general (all draws are the same tier here), the card's 합성 button
    await p.evaluate(() => ((window.td.selected = null), (window.td.detail = false)));
    // (draws are random: three of them made the same general here, so 합성 is surely possible)
    await p.evaluate(() => {
      const us = window.td.sim.units.filter((u) => u.team === window.td.team && u.cell < 0);
      for (const u of us.slice(1, 3)) u.def = us[0].def;
    });
    await sleep(200);
    const before = (await mine()).length;
    const u = (await mine()).filter((x) => x.cell < 0)[0];
    // the card with its buttons: a long press (phone) / right-click (desktop), as players open it
    const us = at(rs, 'slot', u.slot);
    if (phone) {
      await touch('touchStart', [us]);
      await sleep(650);
      await touch('touchEnd', []);
    } else await p.mouse.click(us[0], us[1], { button: 'right' });
    await sleep(400);
    const mb = p.locator('.infocard .ubtn[data-key="M"]');
    const can = await mb.isVisible().catch(() => false);
    if (can) await (phone ? mb.tap() : mb.click());
    await sleep(500);
    const after = (await mine()).length;
    ok(name, '합성 from the selected general\'s card', can && after === before - 2, `generals ${before} -> ${after}`);
    await ctx.close();
  }
  const pass = results.filter((r) => r.pass).length;
  console.log(JSON.stringify({ passed: pass, of: results.length }));
  await b.close();
  process.exit(pass === results.length ? 0 : 1);
})();
