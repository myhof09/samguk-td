// 증강 개인's Western legends (2026-12-08): known to the mode (pick screen, field sprite, portrait), absent from every
// normal-mode general list (draw / merge pools, 도감, combos, 일기토 champions, the roster the records replay with).
import { describe, expect, it } from 'vitest';
import { AUG_GENERALS, AUG_ONLY, AUG_REGIONS } from '../config/augment';
import { BALANCE, GENERALS } from '../config/balance';
import { CHAMPIONS } from '../config/duel';
import { getDef, GENERALS_BY_TIER } from '../src/sim';

const WEST = AUG_ONLY.map((g) => g.name);
const IDS = AUG_ONLY.map((g) => g.id);

describe('증강 개인 Western legends', () => {
  it('only in 증강 개인: no normal-mode general list holds them', () => {
    const pools = GENERALS_BY_TIER.flat().map((d) => d.name);
    const roster = Object.values(GENERALS).flat();
    for (const n of WEST) {
      expect(pools).not.toContain(n); // draw / merge pools
      expect(roster.map((g) => g.name)).not.toContain(n); // the roster (도감, records' ROSTER)
    }
    const combos = JSON.stringify(BALANCE.combos); // (조합: member ids)
    for (const id of IDS) expect(combos).not.toContain(`"${id}"`);
    for (const c of CHAMPIONS) for (const n of [c.name, ...(c.pair ?? [])]) expect(WEST).not.toContain(n); // 일기토
  });

  it('known to the mode: defs, the 서양 tab, appended after the 20 (the 업적 bits keep their meaning)', () => {
    for (const n of WEST) expect(getDef(`g:${n}`).category).toBe('bow');
    expect(AUG_GENERALS.slice(20).map((g) => g.name)).toEqual(WEST);
    expect(AUG_GENERALS.slice(0, 20).every((g) => g.region !== '서양')).toBe(true);
    expect(AUG_GENERALS.filter((g) => g.region === '서양').map((g) => g.name)).toEqual(WEST);
    expect(AUG_GENERALS.every((g) => (AUG_REGIONS as readonly string[]).includes(g.region))).toBe(true);
  });
});
