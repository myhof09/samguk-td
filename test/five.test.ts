// 오호대장군(五虎大將軍) (2-player and 4-player): 관우, 장비, 조운, 마초 and 황충 on one player's field at once (any tier,
// the shared center line included) -> each gets his own buff while all five stay: 관우 damage +9%, 장비 crit +15%,
// 조운 attack speed +15%, 황충 attack speed +20% (exact), 마초 range +20%. On top of 도원결의. Off when one leaves.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { CENTER_BASE, cellPos, createSim, fiveOn, fiveTrio, GEO, getDef, oathOn, pointAt, step, unitRange, unitRangeOf, type Enemy, type SimEvent, type SimState, type Unit } from '../src/sim';

const NAMES = ['관우', '장비', '조운', '마초', '황충'];
const put = (s: SimState, def: string, cell: number, team = 0) => {
  const u: Unit = { id: s.nextId++, team, def: def.includes(':') ? def : `g:${def}`, cell, slot: -1, cooldown: 1e9, skillCd: 1e9, born: 0 }; // (idle unless reset)
  s.units.push(u);
  return u;
};
const fiveEvents = (ev: SimEvent[]) => ev.filter((e) => e.e === 'five');

/** The five on team 1's field (the measured one by the road at cell 7, the rest idle far away) and one tough enemy
 *  held at `reach` cells from the measured one's cell (default: on the road beside it). */
function arena(measured: string, reach?: number) {
  const s = createSim(7);
  s.phase = 'running';
  s.round = 3;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  let far = 28;
  for (const n of NAMES) if (`g:${n}` !== measured) put(s, n, far++, 1);
  if (!NAMES.includes(measured.slice(2))) put(s, '관우', far++, 1); // a soldier measured: the five still whole (관우 twice)
  const a = put(s, measured, 7, 1);
  a.cooldown = 0;
  const q = cellPos(GEO, 1, 7);
  let d = 0;
  let best = 1e9;
  for (let t = 0; t < GEO.paths[1].length; t += 0.02) {
    const p = pointAt(GEO.paths[1], t);
    const r = Math.abs(Math.hypot(p.x - q.x, p.y - q.y) - (reach ?? 0));
    if (r < best) [best, d] = [r, t];
  }
  const p = pointAt(GEO.paths[1], d);
  const e: Enemy = { id: s.nextId++, side: 1, tier: 'normal', category: 'sword', faction: 0, hp: 1e9, maxHp: 1e9, dist: d, x: p.x, y: p.y, area: p.area, slowTicks: 1e9, slow: 1 };
  s.enemies.push(e);
  return { s, a, e };
}

/** Run with no waves; damage per tick between the measured unit's first two attacks, its shots and crits. */
function measure(measured: string, ticks = 300, reach?: number) {
  const { s, a, e } = arena(measured, reach);
  const shots: number[] = [];
  let dmg = 0;
  let crits = 0;
  for (let i = 0; i < ticks; i++) {
    s.wave = [];
    s.enemies = s.enemies.filter((x) => x === e);
    s.castleHp = BALANCE.castle.hp;
    e.hp = 1e9;
    const ev = step(s);
    if (ev.some((x) => x.e === 'shot' && x.unit === a.id)) {
      shots.push(s.tick);
      if (shots.length === 1) dmg = 1e9 - e.hp; // the HP lost (dmg events carry a rounded amount)
    }
    crits += ev.filter((x) => x.e === 'dmg' && x.enemy === e.id && x.crit).length;
  }
  return { on: fiveOn(s, a), shots: shots.length, perTick: shots.length > 1 ? dmg / (shots[1] - shots[0]) : 0, crits, s, a };
}

/** Run `fn` with one BALANCE.five table entry set to 0 (the buff off, everything else the same). */
function without<T>(table: Record<string, number>, key: string, fn: () => T): T {
  const v = table[key];
  table[key] = 0;
  try {
    return fn();
  } finally {
    table[key] = v;
  }
}

describe('오호대장군', () => {
  it("needs all five on one player's field: barracks and the other player do not count; 4-player center line does", () => {
    const s = createSim(1);
    NAMES.slice(0, 4).forEach((n, i) => put(s, n, i));
    expect(fiveTrio(s, 0)).toBe(false);
    put(s, '황충', 4, 1); // the other player's
    expect(fiveTrio(s, 0)).toBe(false);
    s.units.push({ id: s.nextId++, team: 0, def: 'g:황충', cell: -1, slot: 0, cooldown: 0, born: 0 }); // barracks
    expect(fiveTrio(s, 0)).toBe(false);
    put(s, '황충', 5);
    expect(fiveTrio(s, 0)).toBe(true);

    const f = createSim(1, 4);
    NAMES.forEach((n, i) => put(f, n, i < 3 ? i : CENTER_BASE + i, 2));
    expect(fiveTrio(f, 2)).toBe(true);
    expect([0, 1, 3].some((t) => fiveTrio(f, t))).toBe(false);
  });

  it('first time: an event with first; off when one leaves (no event); on again: an event without first; 도원결의 too', () => {
    const s = createSim(2);
    NAMES.slice(0, 4).forEach((n, i) => put(s, n, i));
    expect(fiveEvents(step(s))).toEqual([]);
    expect(s.five).toBeUndefined(); // nothing in the state until it first happens (old replays hash the same)
    const h = put(s, '황충', 4);
    expect(fiveEvents(step(s))).toEqual([{ e: 'five', team: 0, first: true }]);
    expect(s.five).toEqual([1, 0]);
    expect(fiveOn(s, h)).toBe(true);
    s.units = s.units.filter((u) => u !== h);
    expect(fiveEvents(step(s))).toEqual([]);
    expect(s.five).toEqual([2, 0]);
    put(s, '황충', 6);
    expect(fiveEvents(step(s))).toEqual([{ e: 'five', team: 0, first: false }]);
    // 관우 and 장비 with 유비: 도원결의 on as well, both at once
    put(s, '유비', 7);
    step(s);
    const gy = s.units.find((u) => u.def === 'g:관우')!;
    expect(oathOn(s, gy) && fiveOn(s, gy)).toBe(true);
  });

  it('관우 damage x1.09, 조운 x1.15 and 황충 x1.20 per second (exact, whole-tick cooldowns), a soldier nothing', () => {
    const F = BALANCE.five;
    const ratio = (g: string, table: Record<string, number>, key: string) => {
      const on = measure(g);
      const off = without(table, key, () => measure(g));
      expect(on.on).toBe(true);
      return on.perTick / off.perTick;
    };
    expect(ratio('g:관우', F.atk, 'guanyu')).toBeCloseTo(1 + F.atk.guanyu, 4); // (each hit is rounded to whole HP)
    expect(ratio('g:조운', F.speed, 'zhaoyun')).toBeCloseTo(1 + F.speed.zhaoyun, 4);
    expect(ratio('g:황충', F.speed, 'huangzhong')).toBeCloseTo(1 + F.speed.huangzhong, 4);
    const soldier = measure('s:spear:2');
    expect(soldier.on).toBe(false);
    expect(soldier.perTick / without(F.atk, 'guanyu', () => measure('s:spear:2')).perTick).toBeCloseTo(1, 9);
  });

  it('장비 crits about 15% of his hits (none with the buff at 0)', () => {
    const on = measure('g:장비', 40000);
    expect(on.shots).toBeGreaterThan(1500);
    expect(on.crits / on.shots).toBeCloseTo(BALANCE.five.crit.zhangfei, 1.4); // within ~0.02
    expect(without(BALANCE.five.crit, 'zhangfei', () => measure('g:장비', 3000)).crits).toBe(0);
  });

  it('마초 reaches farther (five.range): an enemy just past his normal range is hit only while it is on', () => {
    const { s, a } = arena('g:마초');
    step(s);
    const normal = unitRange(getDef('g:마초'));
    expect(unitRangeOf(s, a)).toBeCloseTo(normal * (1 + BALANCE.five.range.machao), 9);
    const reach = normal * 1.1; // between the plain and the long range (a spot the road passes near this cell)
    expect(BALANCE.five.range.machao).toBeGreaterThan(0.1);
    expect(measure('g:마초', 200, reach).shots).toBeGreaterThan(0);
    expect(without(BALANCE.five.range, 'machao', () => measure('g:마초', 200, reach)).shots).toBe(0);
  });
});
