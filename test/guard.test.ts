// 악래와 호치 (2-player and 4-player): 조조, 전위 and 허저 on one player's field at once (any tier, the shared center line
// included) -> only those three attack 6% faster while they stay together: exactly x1.06 damage per second (the
// cooldown in whole ticks, the rounding made up for in each hit). Off when one leaves, on again when they meet.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { CENTER_BASE, cellPos, createSim, GEO, guardOn, guardTrio, pointAt, step, type Enemy, type SimEvent, type SimState } from '../src/sim';

const put = (s: SimState, name: string, cell: number, team = 0) => {
  const u = { id: s.nextId++, team, def: `g:${name}`, cell, slot: -1, cooldown: 999, skillCd: 99999, born: 0 };
  s.units.push(u);
  return u;
};
const guardEvents = (ev: SimEvent[]) => ev.filter((e) => e.e === 'guard');

describe('악래와 호치', () => {
  it("needs all three on one player's field: barracks and the other player do not count; 4-player center line does", () => {
    const s = createSim(1);
    put(s, '조조', 0);
    put(s, '전위', 1);
    expect(guardTrio(s, 0)).toBe(false);
    put(s, '허저', 2, 1); // the other player's 허저
    expect(guardTrio(s, 0)).toBe(false);
    s.units.push({ id: s.nextId++, team: 0, def: 'g:허저', cell: -1, slot: 0, cooldown: 0, born: 0 }); // in the barracks
    expect(guardTrio(s, 0)).toBe(false);
    put(s, '허저', 3);
    expect(guardTrio(s, 0)).toBe(true);

    const f = createSim(1, 4);
    put(f, '조조', 0, 3);
    put(f, '전위', CENTER_BASE, 3);
    put(f, '허저', CENTER_BASE + 2, 3);
    expect(guardTrio(f, 3)).toBe(true);
    expect([0, 1, 2].some((t) => guardTrio(f, t))).toBe(false);
  });

  it('first time: an event with first; off when one leaves (no event); on again: an event without first', () => {
    const s = createSim(2);
    put(s, '조조', 0);
    put(s, '전위', 1);
    expect(guardEvents(step(s))).toEqual([]);
    expect(s.guard).toBeUndefined(); // nothing in the state until it first happens (old replays hash the same)
    const xc = put(s, '허저', 2);
    expect(guardEvents(step(s))).toEqual([{ e: 'guard', team: 0, first: true }]);
    expect(s.guard).toEqual([1, 0]);
    expect(guardOn(s, xc)).toBe(true);
    s.units = s.units.filter((u) => u !== xc); // merged away / sold
    expect(guardEvents(step(s))).toEqual([]);
    expect(s.guard).toEqual([2, 0]);
    expect(guardOn(s, s.units[0])).toBe(false);
    put(s, '허저', 5);
    expect(guardEvents(step(s))).toEqual([{ e: 'guard', team: 0, first: false }]);
    expect(guardEvents(step(s))).toEqual([]); // still on: no repeat
    expect(s.oath).toBeUndefined(); // 도원결의 untouched
  });

  it('exactly x1.06 damage per second for the three only (whole-tick cooldowns, the rounding in the hit)', () => {
    // the same field both times (the three by the far side, the attacker by the road); off = a 0% buff
    const speed = BALANCE.guard.speed;
    const catSpeed = BALANCE.generalCategorySpeed;
    BALANCE.generalCategorySpeed = {}; // (a category speed bonus adds to the haste: measured alone here)
    const rate = (attacker: string, on: boolean) => {
      BALANCE.guard.speed = on ? speed : 0;
      const s = createSim(3);
      s.phase = 'running';
      s.round = 3;
      s.roundTick = 400;
      s.wave = [];
      s.nextWave = [];
      for (const [name, cell] of [['조조', 30], ['전위', 31], ['허저', 32]] as const) if (`g:${name}` !== attacker) put(s, name, cell, 1);
      const a = { id: s.nextId++, team: 1, def: attacker, cell: 7, slot: -1, cooldown: 0, skillCd: 99999, born: 0 };
      s.units.push(a);
      if (!attacker.startsWith('g:')) put(s, attacker === 's:spear:0' ? '조조' : '허저', 33, 1); // keep the trio whole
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
      const shots: number[] = [];
      let dmg = 0;
      for (let i = 0; i < 200 && shots.length < 2; i++) {
        const hp = e.hp;
        const ev = step(s);
        if (ev.some((x) => x.e === 'shot' && x.unit === a.id)) {
          shots.push(s.tick);
          if (!dmg) dmg = hp - e.hp; // the HP lost (dmg events carry a rounded amount)
        }
      }
      expect(guardOn(s, a)).toBe(attacker.startsWith('g:'));
      return dmg / (shots[1] - shots[0]); // damage of one attack per tick between attacks
    };
    try {
      for (const g of ['g:조조', 'g:전위', 'g:허저']) expect(rate(g, true) / rate(g, false)).toBeCloseTo(1 + speed, 4); // (each hit is rounded to whole HP)
      expect(rate('s:bow:0', true) / rate('s:bow:0', false)).toBeCloseTo(1, 9); // a soldier next to them: nothing
    } finally {
      BALANCE.guard.speed = speed;
      BALANCE.generalCategorySpeed = catSpeed;
    }
  });
});
