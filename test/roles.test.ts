import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, GEO, pointAt, soldierKey, step, type Enemy, type SimState } from '../src/sim';

function scene(att: string): SimState {
  const s = createSim(1);
  s.phase = 'running';
  s.round = BALANCE.rounds.total;
  s.wave = [];
  s.units.push({ id: s.nextId++, team: 0, def: att, cell: 0, slot: -1, cooldown: 0 });
  return s;
}

function enemy(s: SimState, dist: number, hp = 1e8): Enemy {
  const p = pointAt(GEO.paths[0], dist);
  const e: Enemy = { id: s.nextId++, side: 0, tier: 'normal', category: 'sword', faction: 0, hp, maxHp: hp, dist, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 };
  s.enemies.push(e);
  return e;
}

describe('category roles', () => {
  it('spear hits pierce a second enemy next to the target', () => {
    const s = scene(soldierKey('spear', 0));
    // cell 0 sits at the top-left of loop A; enemies on the top road right above it
    const a = enemy(s, 4.0);
    const b = enemy(s, 4.6);
    const far = enemy(s, 7.5);
    const hits = step(s).filter((e) => e.e === 'dmg');
    expect(hits.length).toBe(2);
    expect(a.hp < a.maxHp && b.hp < b.maxHp).toBe(true);
    expect(far.hp).toBe(far.maxHp);
  });

  it('elite strategists lower armor: the next hits deal more', () => {
    const s = scene(soldierKey('strategist', 2));
    const e = enemy(s, 4.0);
    step(s);
    expect(e.amp?.['s:strategist']?.[0]).toBe(BALANCE.units.armorDownByTier[2]); // (every 책략병: one source)
    expect(e.amp?.['s:strategist']?.[1]).toBeGreaterThan(0);
    expect(e.slowTicks).toBeGreaterThan(0);
  });

  it('per-hit damage follows dpsRatio x cooldown x categoryMult', () => {
    for (const c of ['sword', 'bow'] as const) {
      const s = scene(soldierKey(c, 0));
      const e = enemy(s, 4.0);
      const hit = step(s).find((x) => x.e === 'dmg') as { amount: number } | undefined;
      const r = BALANCE.units.byCategory[c];
      // enemy is a sword: counter multiplier vs sword applies
      const counter = c === 'sword' ? 1 : BALANCE.counter[2];
      // tier power: DPS x tierDps; the faster cooldown (whole ticks) is made up for in each hit
      const oldTicks = Math.round(r.cooldown * 20);
      const newTicks = Math.round((r.cooldown * 20) / BALANCE.units.tierSpeed[0]);
      const tier = (BALANCE.units.tierDps[0] * newTicks) / oldTicks;
      expect(hit?.amount).toBe(Math.max(1, Math.round(BALANCE.units.attackByTier[0] * r.dpsRatio * r.cooldown * BALANCE.units.categoryMult[c] * tier * counter)));
      expect(e.hp).toBeLessThan(e.maxHp);
    }
  });
});
