// Tier power (2026-10-27): tiers 일반..전설 attack 1.14x faster with DPS exactly x1.30; 고대 hits x0.80, speed as before.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { allDefs, cooldownTicks, createSim, TPS, unitAttack, type Unit } from '../src/sim';

describe('tier power', () => {
  it('every unit: DPS = old DPS x tierDps exactly; ancient cooldowns unchanged', () => {
    const s = createSim(1);
    for (const d of allDefs()) {
      const u = { id: 1, team: 0, def: d.key, cell: 0, slot: -1, cooldown: 0, born: 0 } as Unit;
      const c = BALANCE.units.byCategory[d.category];
      const oldHit = BALANCE.units.attackByTier[d.tier] * c.dpsRatio * c.cooldown * BALANCE.units.categoryMult[d.category];
      const slow = d.skill === 'xuchu' ? BALANCE.skills.xuchu.cooldownMult : 1;
      const speed = d.skill === 'xiahouyuan' ? 1 + BALANCE.skills.xiahouyuan.speed : 1;
      const oldTicks = Math.max(1, Math.round((c.cooldown * slow * TPS) / speed));
      const dps = unitAttack(s, u, d) / cooldownTicks(d);
      const own = BALANCE.generalAtk[d.skill ?? ''] ?? 1; // (a general's own base attack, 2026-11-03 buffs)
      expect(dps / (oldHit / oldTicks), d.key).toBeCloseTo(BALANCE.units.tierDps[d.tier] * own, 9);
      if (d.tier === 5) expect(cooldownTicks(d), d.key).toBe(oldTicks);
      else expect(cooldownTicks(d), d.key).toBeLessThan(oldTicks);
    }
  });
});
