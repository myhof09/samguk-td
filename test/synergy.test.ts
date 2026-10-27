// 진영 시너지: 5+ generals of one kingdom on a player's field -> each of them +N% attack (N = the count).
import { describe, expect, it } from 'vitest';
import { BALANCE, GENERALS } from '../config/balance';
import { createSim, getDef, kingdomBonus, kingdomCount, type SimState } from '../src/sim';

const put = (s: SimState, name: string, cell: number, team: 0 | 1 = 0) =>
  s.units.push({ id: s.nextId++, team, def: `g:${name}`, cell, slot: -1, cooldown: 0, born: 0 });

describe('진영 시너지', () => {
  it('every general of the Three Kingdoms has a kingdom (이순신: 조선)', () => {
    for (const g of Object.values(GENERALS).flat()) expect(g.faction, g.name).toBeTruthy();
    expect(getDef('g:이순신').faction).toBe('조선');
    expect(getDef('g:조조').faction).toBe('위');
  });

  it('nothing below 5; from 5 each general of that kingdom +N%; others and soldiers unaffected', () => {
    const s = createSim(1);
    const wei = ['조조', '하후돈', '허저', '전위', '장합', '서황', '하후연'];
    for (let i = 0; i < 4; i++) put(s, wei[i], i);
    put(s, '유비', 10); // 촉
    s.units.push({ id: s.nextId++, team: 0, def: 's:sword:2', cell: 11, slot: -1, cooldown: 0, born: 0 });
    const def = getDef('g:조조');
    expect(kingdomCount(s, 0, '위')).toBe(4);
    expect(kingdomBonus(s, 0, def)).toBe(0);
    put(s, wei[4], 4);
    expect(kingdomBonus(s, 0, def)).toBeCloseTo(5 * BALANCE.synergy.perGeneral, 9);
    put(s, wei[5], 5);
    put(s, wei[6], 6);
    expect(kingdomBonus(s, 0, def)).toBeCloseTo(0.07, 9);
    expect(kingdomBonus(s, 0, getDef('g:유비'))).toBe(0);
    expect(kingdomBonus(s, 0, getDef('s:sword:2'))).toBe(0);
    // the other player's field does not count, nor do units in the barracks
    expect(kingdomBonus(s, 1, def)).toBe(0);
    s.units.push({ id: s.nextId++, team: 1, def: 'g:조조', cell: -1, slot: 0, cooldown: 0, born: 0 });
    expect(kingdomCount(s, 1, '위')).toBe(0);
  });
});
