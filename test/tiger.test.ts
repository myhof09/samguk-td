// 강동의 호랑이 (2-player and 4-player): 손견, 손책 and 손권 on one player's field at once (any tier, the shared center
// line included) -> only those three get a 5% chance of a x2 critical hit (the 군웅 crit, added to a 군웅 synergy's
// chance). Off when one leaves, on again when they meet. Games without it draw the same random numbers as before.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { CENTER_BASE, cellPos, createSim, GEO, pointAt, step, tigerOn, tigerTrio, type Enemy, type SimEvent, type SimState } from '../src/sim';

const put = (s: SimState, def: string, cell: number, team = 0) => {
  const u = { id: s.nextId++, team, def: def.includes(':') ? def : `g:${def}`, cell, slot: -1, cooldown: 1e9, skillCd: 1e9, born: 0 }; // (never attacks unless reset)
  s.units.push(u);
  return u;
};
const tigerEvents = (ev: SimEvent[]) => ev.filter((e) => e.e === 'tiger');

describe('강동의 호랑이', () => {
  it("needs all three on one player's field: barracks and the other player do not count; 4-player center line does", () => {
    const s = createSim(1);
    put(s, '손견', 0);
    put(s, '손책', 1);
    expect(tigerTrio(s, 0)).toBe(false);
    put(s, '손권', 2, 1); // the other player's 손권
    expect(tigerTrio(s, 0)).toBe(false);
    s.units.push({ id: s.nextId++, team: 0, def: 'g:손권', cell: -1, slot: 0, cooldown: 0, born: 0 }); // in the barracks
    expect(tigerTrio(s, 0)).toBe(false);
    put(s, '손권', 3);
    expect(tigerTrio(s, 0)).toBe(true);

    const f = createSim(1, 4);
    put(f, '손견', 0, 1);
    put(f, '손책', CENTER_BASE, 1);
    put(f, '손권', CENTER_BASE + 1, 1);
    expect(tigerTrio(f, 1)).toBe(true);
    expect([0, 2, 3].some((t) => tigerTrio(f, t))).toBe(false);
  });

  it('first time: an event with first; off when one leaves (no event); on again: an event without first', () => {
    const s = createSim(2);
    put(s, '손견', 0);
    put(s, '손책', 1);
    expect(tigerEvents(step(s))).toEqual([]);
    expect(s.tiger).toBeUndefined(); // nothing in the state until it first happens (old replays hash the same)
    const q = put(s, '손권', 2);
    expect(tigerEvents(step(s))).toEqual([{ e: 'tiger', team: 0, first: true }]);
    expect(s.tiger).toEqual([1, 0]);
    expect(tigerOn(s, q)).toBe(true);
    s.units = s.units.filter((u) => u !== q); // merged away / sold
    expect(tigerEvents(step(s))).toEqual([]);
    expect(s.tiger).toEqual([2, 0]);
    expect(tigerOn(s, s.units[0])).toBe(false);
    put(s, '손권', 5);
    expect(tigerEvents(step(s))).toEqual([{ e: 'tiger', team: 0, first: false }]);
    expect(tigerEvents(step(s))).toEqual([]); // still on: no repeat
  });

  // archers by the road shoot one tough enemy held in place; crits / shots of those archers
  const critRate = (shooter: string, opts: { trio: boolean; gunwoong: boolean }) => {
    const s = createSim(5);
    delete s.duelSeed; // (2인 has 일기토 since 2026-11-20: none here, only this fight)
    s.phase = 'running';
    s.round = 3;
    s.roundTick = 400;
    s.wave = [];
    s.nextWave = [];
    if (opts.trio) {
      put(s, '손견', 30, 1);
      put(s, '손책', 31, 1);
    }
    if (shooter !== 'g:손권' && opts.trio) put(s, '손권', 32, 1); // keep the trio whole
    // three 군웅 generals on the other player's field (map-wide 군웅 synergy: 3% crit), far from the enemy
    if (opts.gunwoong) for (const [n, c] of [['화웅', 30], ['고순', 31], ['장수', 32]] as const) put(s, n, c, 0);
    const shooters = [6, 7, 8, 13, 14].map((cell) => ({ ...put(s, shooter, cell, 1), cooldown: 0 }));
    s.units = s.units.filter((u) => !shooters.some((x) => x.id === u.id)).concat(shooters);
    const q = cellPos(GEO, 1, 7);
    let d = 0;
    for (let t = 0, best = 1e9; t < GEO.paths[1].length; t += 0.05) {
      const p = pointAt(GEO.paths[1], t);
      const r = Math.hypot(p.x - q.x, p.y - q.y);
      if (r < best) [best, d] = [r, t];
    }
    const p = pointAt(GEO.paths[1], d);
    const e: Enemy = { id: s.nextId++, side: 1, tier: 'normal', category: 'sword', faction: 0, hp: 1e15, maxHp: 1e15, dist: d, x: p.x, y: p.y, area: p.area, slowTicks: 1e9, slow: 1 };
    s.enemies.push(e);
    const ids = new Set(shooters.map((u) => u.id));
    let shots = 0;
    let crits = 0;
    let others = 0;
    for (let i = 0; i < 20000; i++) {
      // no waves, only this enemy, the castle kept up (the game must not end)
      s.wave = [];
      s.enemies = s.enemies.filter((x) => x === e);
      s.castleHp = BALANCE.castle.hp;
      const ev = step(s);
      for (const x of ev) {
        if (x.e === 'shot') {
          if (ids.has(x.unit)) shots++;
          else others++;
        }
        if (x.e === 'dmg' && x.enemy === e.id && x.crit) crits++;
      }
    }
    expect(others).toBe(0); // only the archers reach the enemy
    expect(shots).toBeGreaterThan(2500);
    return crits / shots;
  };

  it('5% crits for the three; none without the trio; added to the 군웅 synergy (3% + 5%); a soldier gets 군웅 only', () => {
    const k = BALANCE.tiger.crit;
    const g = 3 * BALANCE.synergy.perGeneral; // 군웅 synergy of 3 generals
    expect(critRate('g:손권', { trio: true, gunwoong: false })).toBeCloseTo(k, 1.6); // within ~0.012
    expect(critRate('g:손권', { trio: false, gunwoong: false })).toBe(0);
    expect(critRate('g:손권', { trio: true, gunwoong: true })).toBeCloseTo(k + g, 1.6);
    expect(critRate('s:bow:2', { trio: true, gunwoong: true })).toBeCloseTo(g, 1.6);
  });
});
