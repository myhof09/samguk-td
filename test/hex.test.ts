// 축성 (1인 on a hex field): the field, the enemies' way around walls and units, blows on blockers when cut off,
// walls (free ones, then gold), the placing rules, the mode's enemy HP and determinism with the hex bot.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, GEOHEX, hashState, hexBusy, step, unitMaxHp, wallCost, type Command, type Enemy, type SimState } from '../src/sim';
import { hexField } from '../src/sim/hex';
import { hexBotCommand } from '../src/sim/hexbot';
import { CENTER_BASE } from '../src/sim/map';

const H = GEOHEX.hex!;
const rowCells = (row: number) => H.cells.map((_, c) => c).filter((c) => H.rc[c][1] === row);

/** A hex game in round 1 with no enemies yet (the wave held back). */
function game(): SimState {
  const s = createSim(5, 'hex');
  s.teams[0].coins = 1000;
  return s;
}

/** One enemy at the flag, as spawned (its castle damage 2). */
function enemyAtFlag(s: SimState, hp = 1e9): Enemy {
  const e: Enemy = { id: s.nextId++, side: 0, tier: 'normal', category: 'sword', faction: 0, hp, maxHp: hp, dist: 0, x: H.flag.x, y: H.flag.y, area: 0, hc: H.spawnCell, slowTicks: 0, slow: 0 };
  s.enemies.push(e);
  return e;
}

/** Run with the wave held back (only our own enemies on the field). */
function run(s: SimState, ticks: number, cmds: Command[] = []) {
  s.phase = 'running';
  s.round = Math.max(1, s.round);
  for (let i = 0; i < ticks && s.phase === 'running'; i++) {
    s.wave = [];
    s.waveSpawned = 0;
    s.roundTick = 0;
    s.advanceAt = -1;
    s.delayed = [];
    step(s, i === 0 ? cmds : []);
  }
}

describe('축성 field', () => {
  it('is a tall hex field under the shared-cell ids, flag on top, castle at the bottom', () => {
    expect(GEOHEX.cellCount).toBe(H.cells.length);
    expect(GEOHEX.cellCount).toBeLessThan(CENTER_BASE);
    expect(GEOHEX.height).toBeGreaterThan(GEOHEX.width - 3.5); // taller than the field is wide
    expect(H.cells[H.spawnCell].x).toBeCloseTo(H.cells[H.castleCell].x);
    expect(H.flag.y).toBeLessThan(H.cells[H.spawnCell].y);
    expect(GEOHEX.castle.y).toBeGreaterThan(H.cells[H.castleCell].y);
    // neighbours are mutual and one tile apart
    for (let c = 0; c < H.cells.length; c++)
      for (const o of H.nb[c]) {
        expect(H.nb[o]).toContain(c);
        expect(Math.hypot(H.cells[o].x - H.cells[c].x, H.cells[o].y - H.cells[c].y)).toBeCloseTo(1, 1);
      }
  });

  it('an open field: the enemy walks the short way down and hits the castle', () => {
    const s = game();
    enemyAtFlag(s);
    run(s, 20 * 20);
    expect(s.enemies.length).toBe(0);
    expect(s.castleHp).toBe(BALANCE.castle.hp - BALANCE.castle.damageByEnemyTier.normal);
  });

  it('a wall row with one gap: the way goes through the gap (longer), nothing is hit', () => {
    const s = game();
    const before = hexField(s, H).castle[H.spawnCell];
    const row = rowCells(4);
    for (const c of row.slice(0, -1)) step(s, [{ t: 'wall', seat: 1, cell: c }]);
    const f = hexField(s, H);
    expect(f.castle[H.spawnCell]).toBeGreaterThan(before + 2);
    const e = enemyAtFlag(s);
    let maxX = 0;
    let blows = 0;
    s.phase = 'running';
    s.round = 1;
    for (let i = 0; i < 40 * 20 && s.enemies.length; i++) {
      s.wave = [];
      s.delayed = [];
      s.advanceAt = -1;
      blows += step(s).filter((x) => x.e === 'blow').length;
      maxX = Math.max(maxX, e.x);
    }
    expect(blows).toBe(0);
    expect(maxX).toBeCloseTo(H.cells[row[row.length - 1]].x, 1); // through the gap at the right end
    expect(s.castleHp).toBe(BALANCE.castle.hp - BALANCE.castle.damageByEnemyTier.normal);
  });

  it('cut off: the enemy strikes the nearest wall once a second until it falls, then walks on', () => {
    const s = game();
    for (const c of rowCells(4)) step(s, [{ t: 'wall', seat: 1, cell: c }]);
    expect(hexField(s, H).castle[H.spawnCell]).toBe(-1);
    enemyAtFlag(s);
    const dmg = BALANCE.castle.damageByEnemyTier.normal * BALANCE.hex.atkMult;
    const blows: number[] = [];
    let down = -1;
    s.phase = 'running';
    s.round = 1;
    for (let i = 0; i < 120 * 20 && s.enemies.length; i++) {
      s.wave = [];
      s.delayed = [];
      s.advanceAt = -1;
      for (const x of step(s)) {
        if (x.e === 'blow') (blows.push(s.tick), expect(x.dmg).toBe(dmg));
        if (x.e === 'wallDown') down = x.cell;
      }
    }
    expect(blows.length).toBe(Math.ceil(BALANCE.hex.wallHp / dmg));
    expect(blows[1] - blows[0]).toBe(BALANCE.ticksPerSecond);
    expect(rowCells(4)).toContain(down);
    expect(s.walls!.length).toBe(rowCells(4).length - 1);
    expect(s.castleHp).toBe(BALANCE.castle.hp - BALANCE.castle.damageByEnemyTier.normal); // through the hole
  });

  it('units block too, take blows and die; the survivors heal at the next round', () => {
    const s = game();
    for (const c of rowCells(4)) step(s, [{ t: 'wall', seat: 1, cell: c }]);
    const e = enemyAtFlag(s);
    const tick = () => {
      s.wave = [];
      s.delayed = [];
      s.advanceAt = -1;
      return step(s);
    };
    s.phase = 'running';
    s.round = 1;
    for (let i = 0; i < 40 * 20 && e.atk === undefined; i++) tick();
    const at = e.atk!;
    expect(rowCells(4)).toContain(at);
    // the wall it strikes becomes a unit (the same hex stays blocked): the blows go to the unit now
    s.walls = s.walls!.filter((w) => w.cell !== at);
    const u = { id: s.nextId++, team: 0, def: 's:sword:0', cell: at, slot: -1, cooldown: 1e9 };
    s.units.push(u);
    let hits = 0;
    let died = false;
    for (let i = 0; i < 120 * 20 && !died; i++) {
      u.cooldown = 1e9; // (it does not fight back)
      for (const x of tick()) {
        if (x.e === 'blow' && x.unit === u.id) hits++;
        if (x.e === 'unitDown' && x.unit === u.id) died = true;
      }
    }
    expect(died).toBe(true);
    expect(hits).toBe(Math.ceil(unitMaxHp(u) / (BALANCE.castle.damageByEnemyTier.normal * BALANCE.hex.atkMult)));
    expect(s.units.includes(u)).toBe(false);
    // a hurt unit is whole again at a round start
    const v = { id: s.nextId++, team: 0, def: 's:bow:0', cell: -1, slot: 1, cooldown: 0, hp: 1 };
    s.units.push(v);
    s.enemies = [];
    s.advanceAt = s.tick;
    step(s);
    expect(v.hp).toBeUndefined();
    expect(unitMaxHp(v)).toBe(BALANCE.hex.unitHp[0]);
  });

  it('walls: the first ones free, then gold; flag / castle hexes, enemies and units keep a hex', () => {
    const s = game();
    const cells = H.cells.map((_, c) => c).filter((c) => c !== H.spawnCell && c !== H.castleCell);
    for (let i = 0; i < BALANCE.hex.freeWalls; i++) step(s, [{ t: 'wall', seat: 1, cell: cells[i] }]);
    expect(s.walls!.length).toBe(BALANCE.hex.freeWalls);
    expect(wallCost(s)).toBe(BALANCE.hex.wallCost);
    s.teams[0].coins = 0;
    const ev = step(s, [{ t: 'wall', seat: 1, cell: cells[20] }]);
    expect(ev.some((x) => x.e === 'reject')).toBe(true); // no gold
    s.teams[0].coins = BALANCE.hex.wallCost;
    step(s, [{ t: 'wall', seat: 1, cell: cells[20] }]);
    expect(s.teams[0].coins).toBe(0);
    expect(hexBusy(s, H.spawnCell)).not.toBe('');
    expect(hexBusy(s, H.castleCell)).not.toBe('');
    const e = enemyAtFlag(s);
    e.hc = cells[30];
    expect(hexBusy(s, cells[30])).not.toBe('');
    // pulling a wall down gives nothing back and frees the hex
    step(s, [{ t: 'unwall', seat: 1, cell: cells[0] }]);
    expect(s.walls!.some((w) => w.cell === cells[0])).toBe(false);
    expect(s.teams[0].coins).toBe(0);
    // a unit cannot go onto a wall
    s.units.push({ id: s.nextId++, team: 0, def: 's:bow:0', cell: -1, slot: 0, cooldown: 0 });
    const u = s.units[s.units.length - 1];
    expect(step(s, [{ t: 'place', seat: 1, unit: u.id, cell: cells[1] }]).some((x) => x.e === 'reject')).toBe(true);
    expect(step(s, [{ t: 'place', seat: 1, unit: u.id, cell: H.spawnCell }]).some((x) => x.e === 'reject')).toBe(true);
  });

  it('the same rounds and enemies as 1인, HP x hex.enemyHp', () => {
    const a = createSim(9, 'solo');
    const b = createSim(9, 'hex');
    expect(b.nextWave.map((w) => w.tier + w.category)).toEqual(a.nextWave.map((w) => w.tier + w.category));
    b.nextWave.forEach((w, i) => expect(w.hp).toBe(Math.round(a.nextWave[i].hp * BALANCE.hex.enemyHp)));
  });

  it('a wall in front makes it strike, not turn back up for a way around', () => {
    // an enemy in row 2's middle hex; row 3 shut but its leftmost hex, row 2 shut but the middle and leftmost: the only
    // way on goes back up to row 1 and along it
    const s = game();
    const r2 = rowCells(2);
    const mid2 = r2[Math.floor(r2.length / 2)];
    s.walls = [...rowCells(3).slice(1), ...r2.filter((c) => c !== mid2 && c !== r2[0])].map((cell) => ({ cell, hp: 1e6 }));
    expect(hexField(s, H).castle[r2[0]]).toBeGreaterThan(0); // (the way exists, from up there)
    const e = enemyAtFlag(s);
    Object.assign(e, { x: H.cells[mid2].x, y: H.cells[mid2].y, hc: mid2, pc: mid2 });
    let up = false;
    let blows = 0;
    for (let i = 0; i < 20 * 20; i++) {
      run(s, 1);
      if (H.rc[e.hc!][1] < 2) up = true;
      if (e.atk !== undefined) blows++;
    }
    expect(up).toBe(false);
    expect(blows).toBeGreaterThan(0);
  });

  it('a bot game is deterministic', () => {
    const play = () => {
      const s = createSim(42, 'hex');
      for (let i = 0; i < 20 * 40 * 6; i++) {
        const c = i % 5 === 0 ? hexBotCommand(s, 0, 1) : undefined;
        step(s, c ? [c] : []);
      }
      return s;
    };
    const a = play();
    const b = play();
    expect(a.round).toBeGreaterThanOrEqual(5);
    expect(a.walls!.length).toBeGreaterThan(0);
    expect(hashState(a)).toBe(hashState(b));
  });
});
