// HUD drag test (browser console, dev server): await import('/scripts/hud-dragtest.js'); await __dragTest()
// Drags one unit of mine onto every own board cell, barracks slot and shared cell with real mouse events at the
// element under the point, and checks no HUD panel catches any of those points (idle and with a unit selected).
window.__dragTest = async (opt = {}) => { // opt.click: click-to-move instead of drag
  // advance the game by hand (a background tab gets no frames and slow timers)
  const sleep = async (ms) => {
    td.update(ms);
    await Promise.resolve();
  };
  const s = td.sim;
  const team = td.team;
  const stage = document.getElementById('stage').getBoundingClientRect();
  const k = stage.width / 1200;
  const canvas = document.querySelector('#game canvas');
  const cl = (x, y) => [stage.left + x * k, stage.top + y * k];
  // one test unit of mine, nothing else of mine on the field / barracks
  s.units = s.units.filter((u) => u.team !== team);
  const unit = { id: 77001, team, def: 'g:황충', cell: 0, slot: -1, cooldown: 0 }; // ranged: any cell (melee only next to the road)
  s.units.push(unit);
  s.teams[team].rewards = [];
  const all = () => window.__playRects();
  const mine = (r) => (r.kind === 'cell' && r.zone === team) || (r.kind === 'slot' && r.zone === team) || r.kind === 'shared';
  const where = () => {
    const u = s.units.find((x) => x.id === unit.id);
    if (!u) return null;
    if (u.cell >= 100) return all().find((r) => r.kind === 'shared' && r.i === u.cell - 100);
    if (u.cell >= 0) return all().find((r) => r.kind === 'cell' && r.zone === team && r.i === u.cell);
    return all().find((r) => r.kind === 'slot' && r.zone === team && r.i === u.slot);
  };
  const fire = (type, x, y) => {
    const [cx, cy] = cl(x, y);
    const el = document.elementFromPoint(cx, cy) || canvas;
    el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, button: 0, buttons: type === 'mouseup' ? 0 : 1, view: window }));
    return el;
  };
  const hitCanvas = (x, y) => {
    const [cx, cy] = cl(x, y);
    return document.elementFromPoint(cx, cy) === canvas;
  };
  const targets = all().filter(mine);
  const res = { targets: targets.length, blocked: [], failed: [], ok: 0 };
  // every target's centre and 4 inner corners reach the map (no HUD panel catches them), idle and with a selection
  for (const sel of [null, unit.id]) {
    td.selected = sel;
    await new Promise((r) => setTimeout(r, 1200)); // the HUD refresh (an interval) fades the panels
    for (const r of targets)
      for (const [dx, dy] of [[0.5, 0.5], [0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]])
        if (!hitCanvas(r.x + r.w * dx, r.y + r.h * dy)) res.blocked.push(`${sel ? 'sel' : 'idle'} ${r.kind}${r.i} ${document.elementFromPoint(...cl(r.x + r.w * dx, r.y + r.h * dy))?.className}`);
  }
  td.selected = null;
  const order = [...targets.filter((r) => r.kind === 'slot'), ...targets.filter((r) => r.kind === 'cell'), ...targets.filter((r) => r.kind === 'shared')];
  for (const r of order) {
    if (r.kind === 'cell' && r.i === 0 && where()?.kind === 'cell' && where().i === 0) continue;
    const u = s.units.find((x) => x.id === unit.id);
    u.lockUntil = 0;
    if (r.kind === 'shared' && s.units.some((x) => x.cell === 100 + r.i && x.id !== unit.id)) {
      res.skipped = (res.skipped ?? 0) + 1; // another player's unit stands there (4-player bots)
      continue;
    }
    if (r.kind === 'slot' && u.cell < 0) {
      // the barracks: drop from the field (a store goes to the first free slot); start on cell 0
      u.cell = 0;
      u.slot = -1;
      await sleep(60);
    }
    const from = where();
    const fx = from.x + from.w / 2, fy = from.y + from.h / 2;
    const tx = r.x + r.w / 2, ty = r.y + r.h / 2;
    let midDrag;
    if (opt.click) {
      // click-to-move: click the unit (selects it only: no card opens), then click the target
      fire('mousedown', fx, fy);
      fire('mouseup', fx, fy);
      await sleep(20);
      midDrag = td.selected === unit.id && !td.detail && hitCanvas(tx, ty);
      fire('mousedown', tx, ty);
      fire('mouseup', tx, ty);
    } else {
      fire('mousedown', fx, fy);
      await sleep(20);
      for (let i = 1; i <= 6; i++) {
        fire('mousemove', fx + ((tx - fx) * i) / 6, fy + ((ty - fy) * i) / 6);
        await sleep(16);
      }
      midDrag = document.body.classList.contains('unitdrag') && hitCanvas(tx, ty);
      fire('mouseup', tx, ty);
    }
    await sleep(opt.wait ?? 180);
    const now = where();
    const ok = now && now.kind === r.kind && (r.kind === 'slot' || now.i === r.i) && midDrag;
    if (ok) res.ok++;
    else res.failed.push(`${r.kind}${r.i} -> at ${now?.kind}${now?.i} drag=${midDrag}`);
  }
  return res;
};

/** A crowded HUD first: the other team's generals (진영 시너지 chips of all 4 kingdoms), the info card open. */
window.__crowd = () => {
  const s = td.sim;
  const other = td.mode === 4 ? (td.team + 1) % 4 : 1 - td.team;
  const keys = ['조조', '하후돈', '하후연', '조인', '관우', '장비', '유비', '조운', '주유', '손책', '손권', '육손', '여포', '가후', '항우', '안량'];
  s.units = s.units.filter((u) => u.team !== other);
  keys.forEach((k, i) => s.units.push({ id: 78000 + i, team: other, def: `g:${k}`, cell: i, slot: -1, cooldown: 0 }));
  const card = document.querySelector('.infocard');
  if (card.classList.contains('collapsed')) card.querySelector('.cardtoggle').click();
};
