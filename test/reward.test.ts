// Boss rewards (sim): each team rolls one free unit from the round's table when the boss dies; a full barracks keeps
// it in the 보상 보관함 until a slot frees; round 60 and leaked bosses give nothing; the same seed = the same roll.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, getDef, killEnemyForTest, rollBossReward, step, type Enemy, type SimEvent, type SimState } from '../src/sim';

const boss = (s: SimState): Enemy => ({ id: s.nextId++, side: 0, tier: 'boss', category: 'sword', faction: 0, hp: 1, maxHp: 1, dist: 0, x: 0, y: 0, area: 'A' as never, slowTicks: 0, slow: 0, coins: 5, share: 0 });
const rewards = (ev: SimEvent[]) => ev.filter((e): e is Extract<SimEvent, { e: 'reward' }> => e.e === 'reward');

describe('boss rewards', () => {
  it('each team gets one unit from the round table when the boss dies', () => {
    const s = createSim(11);
    s.round = 10;
    const ev = killEnemyForTest(s, 0, boss(s));
    const r = rewards(ev);
    expect(r.map((x) => x.team)).toEqual([0, 1]);
    for (const x of r) {
      expect(s.units.some((u) => u.team === x.team && u.def === x.def && u.slot >= 0)).toBe(true);
      expect([2, 3, 4]).toContain(getDef(x.def).tier); // round 10: elite / rare / legend only
    }
  });

  it('tables: rounds 10-30 elite/rare/legend, 40-60 also ancient; elite soldiers, generals of the tier', () => {
    const s = createSim(5);
    const seen = (round: number) => {
      const tiers = new Set<number>();
      for (let i = 0; i < 4000; i++) tiers.add(getDef(rollBossReward(s, round)!).tier);
      return [...tiers].sort();
    };
    expect(seen(20)).toEqual([2, 3, 4]);
    expect(seen(40)).toEqual([2, 3, 4, 5]);
    expect(seen(60)).toEqual([2, 3, 4, 5]); // 추악: like round 50 (the game goes on into the 몽고군 rounds)
    expect(BALANCE.bossReward[60]).toEqual(BALANCE.bossReward[50]);
    expect(seen(70)).toEqual([2, 3, 4, 5]); // 징기스칸 (몽고 격퇴): like round 50 (the game goes on into the 병마용 rounds)
    expect(BALANCE.bossReward[70]).toEqual(BALANCE.bossReward[50]);
    expect(BALANCE.bossReward[80]).toEqual(BALANCE.bossReward[70]); // 진시황: the game goes on into 81-90
    expect(BALANCE.bossReward[90]).toEqual(BALANCE.bossReward[40]); // 손오공 (완전 정복): 60/30/5/5 like 40-70
  });

  it('a full barracks keeps the reward in the 보상 보관함; it enters when a slot frees', () => {
    const s = createSim(12);
    s.round = 20;
    for (let slot = 0; slot < BALANCE.team.barracksSlots; slot++) s.units.push({ id: s.nextId++, team: 0, def: 's:sword:0', cell: -1, slot, cooldown: 0, born: 0 });
    const ev = killEnemyForTest(s, 1, boss(s));
    const mine = rewards(ev).find((x) => x.team === 0)!;
    expect(mine.waiting).toBe(true);
    expect(s.teams[0].rewards).toEqual([mine.def]);
    s.units = s.units.filter((u) => !(u.team === 0 && u.slot === 3)); // a slot frees
    step(s, []);
    expect(s.teams[0].rewards).toEqual([]);
    expect(s.units.some((u) => u.team === 0 && u.def === mine.def && u.slot === 3)).toBe(true);
  });

  it('rounds 70, 80 and 90 (징기스칸, 진시황, 손오공) reward each team like round 50; the same seed rolls the same reward', () => {
    const s = createSim(13);
    s.round = 70;
    expect(rewards(killEnemyForTest(s, 0, boss(s))).length).toBe(2);
    s.round = 80;
    expect(rewards(killEnemyForTest(s, 0, boss(s))).length).toBe(2);
    s.round = 90;
    expect(rewards(killEnemyForTest(s, 0, boss(s))).length).toBe(2);
    const roll = () => {
      const t = createSim(99);
      t.round = 40;
      return rewards(killEnemyForTest(t, 0, boss(t))).map((x) => x.def);
    };
    expect(roll()).toEqual(roll());
  });
});
