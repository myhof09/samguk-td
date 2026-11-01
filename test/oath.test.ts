// 도원결의 (2-player and 4-player): 유비, 관우 and 장비 on one player's field at once (any tier, the shared center line
// included) -> only those three deal +10% damage while they stay together. Off when one leaves, on again when they meet.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { CENTER_BASE, cellPos, createSim, GEO, oathOn, oathTrio, pointAt, step, type Enemy, type SimEvent, type SimState } from '../src/sim';

const put = (s: SimState, name: string, cell: number, team = 0) => {
  const u = { id: s.nextId++, team, def: `g:${name}`, cell, slot: -1, cooldown: 999, skillCd: 99999, born: 0 };
  s.units.push(u);
  return u;
};
const oathEvents = (ev: SimEvent[]) => ev.filter((e) => e.e === 'oath');

describe('도원결의', () => {
  it('needs all three on one player\'s field: barracks and the other player do not count; 4-player center line does', () => {
    const s = createSim(1);
    put(s, '유비', 0);
    put(s, '관우', 1);
    expect(oathTrio(s, 0)).toBe(false);
    put(s, '장비', 2, 1); // the other player's 장비
    expect(oathTrio(s, 0)).toBe(false);
    s.units.push({ id: s.nextId++, team: 0, def: 'g:장비', cell: -1, slot: 0, cooldown: 0, born: 0 }); // in the barracks
    expect(oathTrio(s, 0)).toBe(false);
    put(s, '장비', 3);
    expect(oathTrio(s, 0)).toBe(true);

    const f = createSim(1, 4);
    put(f, '유비', 0, 2);
    put(f, '관우', CENTER_BASE, 2);
    put(f, '장비', CENTER_BASE + 1, 2);
    expect(oathTrio(f, 2)).toBe(true);
    expect([0, 1, 3].some((t) => oathTrio(f, t))).toBe(false);
  });

  it('first time: an event with first; off when one leaves (no event); on again: an event without first', () => {
    const s = createSim(2);
    put(s, '유비', 0);
    put(s, '관우', 1);
    expect(oathEvents(step(s))).toEqual([]);
    expect(s.oath).toBeUndefined(); // nothing in the state until it first happens (old replays hash the same)
    const zf = put(s, '장비', 2);
    expect(oathEvents(step(s))).toEqual([{ e: 'oath', team: 0, first: true }]);
    expect(s.oath).toEqual([1, 0]);
    expect(oathOn(s, zf)).toBe(true);
    s.units = s.units.filter((u) => u !== zf); // merged away / sold
    expect(oathEvents(step(s))).toEqual([]);
    expect(s.oath).toEqual([2, 0]);
    expect(oathOn(s, s.units[0])).toBe(false);
    put(s, '장비', 5);
    expect(oathEvents(step(s))).toEqual([{ e: 'oath', team: 0, first: false }]);
    expect(oathEvents(step(s))).toEqual([]); // still on: no repeat
  });

  it('+10% for the three only: 유비 hits 10% harder with the oath, a soldier next to them does not', () => {
    const hit = (attacker: string, oath: boolean) => {
      const s = createSim(3);
      s.phase = 'running';
      s.round = 3;
      s.roundTick = 400;
      s.wave = [];
      s.nextWave = [];
      if (attacker !== 'g:유비') put(s, '유비', 30, 1);
      if (oath) {
        put(s, '관우', 31, 1);
        put(s, '장비', 32, 1);
      }
      s.units.push({ id: s.nextId++, team: 1, def: attacker, cell: 7, slot: -1, cooldown: 0, skillCd: 99999, born: 0 });
      const q = cellPos(GEO, 1, 7);
      let d = 0; // the road point nearest the attacker's cell
      for (let t = 0, best = 1e9; t < GEO.paths[1].length; t += 0.05) {
        const p = pointAt(GEO.paths[1], t);
        const r = Math.hypot(p.x - q.x, p.y - q.y);
        if (r < best) [best, d] = [r, t];
      }
      const p = pointAt(GEO.paths[1], d);
      const e: Enemy = { id: s.nextId++, side: 1, tier: 'normal', category: 'sword', faction: 0, hp: 1e9, maxHp: 1e9, dist: d, x: p.x, y: p.y, area: p.area, slowTicks: 1e6, slow: 1 };
      s.enemies.push(e);
      const ev: SimEvent[] = [];
      for (let i = 0; i < 2; i++) ev.push(...step(s));
      return (ev.find((x) => x.e === 'dmg' && x.enemy === e.id) as Extract<SimEvent, { e: 'dmg' }>).amount;
    };
    // the three are 촉: with them the 촉 synergy (3 generals) is on too, for every unit; the oath only for the three
    const shu = 1 + BALANCE.synergy.from * BALANCE.synergy.perGeneral;
    expect(hit('g:유비', true) / hit('g:유비', false)).toBeCloseTo((1 + BALANCE.oath.atk) * shu, 3);
    expect(hit('s:bow:0', true) / hit('s:bow:0', false)).toBeCloseTo(shu, 3);
  });
});
