// Rounds 71-80, 진시황의 병마용: round 69's enemies (counts, density, tier chances, speed) with HP x (1 + 0.05 x (r - 70));
// a non-boss 병마용 crumbles at its first death and rises once with 30% HP after 1 s (coins only at the final death);
// 진시황 (80) = 징기스칸 HP x1.4 at his speed, no revive; killing him = 완전 정복.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { createSim, enemyBaseHp, hpBandAt, gamePace, killEnemyForTest, planRound, roundPace, step, type Enemy, type SimEvent, type SimState } from '../src/sim';

const X = BALANCE.terracotta;

function at(round: number, seed = 71, mode: 2 | 4 = 2): SimState {
  const s = createSim(seed, mode);
  s.phase = 'running';
  s.round = round - 2;
  s.advanceAt = s.tick;
  step(s);
  s.enemies = [];
  s.waveSpawned = s.wave.length; // a fresh round (the skipped one's rest dropped)
  s.advanceAt = s.tick;
  step(s);
  expect(s.round).toBe(round);
  return s;
}
const spawnAll = (s: SimState) => {
  for (let i = 0; i < 3000 && s.waveSpawned < s.wave.length; i++) {
    step(s);
    s.castleHp = BALANCE.castle.hp;
  }
};

describe('진시황의 병마용 (71-80)', () => {
  it('110 rounds; HP of 71..79 = round 69 x 1.05 .. 1.45; 진시황 = 징기스칸 x1.4', () => {
    expect(BALANCE.rounds.total).toBe(110);
    for (const t of ['normal', 'rare', 'elite', 'legend'] as const)
      for (let r = 71; r <= 79; r++) expect(enemyBaseHp(r, t)).toBe(Math.round(enemyBaseHp(69, t) * (1 + 0.05 * (r - 70))));
    expect(enemyBaseHp(80, 'boss')).toBe(Math.round(enemyBaseHp(70, 'boss') * 1.4));
  });

  it("counts, density, tier chances and speed are round 69's; the faction is 병마용 (2- and 4-player)", () => {
    for (const r of [71, 75, 79]) expect(planRound(r)).toBe(planRound(69));
    for (const r of [71, 79, 80]) expect(roundPace(r)).toBe(roundPace(69));
    for (const mode of [2, 4] as const) {
      const s = at(75, 71, mode);
      expect(s.wave.length).toBe(at(69, 71, mode).wave.length);
      expect(s.faction).toBe(X.faction);
      expect(BALANCE.factions[s.faction]).toBe('병마용');
      expect(gamePace(s, 75)).toBe(gamePace(s, 69));
    }
  });

  it('a 병마용 crumbles at its first death (no coins, no kill), rises after 1 s with 30% HP, the second death is final', () => {
    const s = at(73);
    spawnAll(s);
    const e = s.enemies.find((x) => x.tier !== 'boss')!;
    expect(e.faction).toBe(X.faction);
    const coins = s.teams[0].coins * 100 + s.teams[0].coinFrac;
    const kills = s.kills[0];
    e.hp = 0;
    let ev = killEnemyForTest(s, 0, e);
    expect(ev).toEqual([{ e: 'crumble', enemy: e.id, x: e.x, y: e.y, rise: false }]);
    expect(s.teams[0].coins * 100 + s.teams[0].coinFrac).toBe(coins);
    expect(s.kills[0]).toBe(kills);
    const dist = e.dist;
    const all: SimEvent[] = [];
    for (let i = 0; i < 20; i++) {
      all.push(...step(s));
      s.castleHp = BALANCE.castle.hp;
    }
    expect(s.enemies.includes(e)).toBe(true);
    expect(e.dist).toBe(dist); // it lay still
    expect(e.hp).toBe(Math.round(e.maxHp * X.revive));
    expect(all.some((x) => x.e === 'crumble' && x.enemy === e.id && x.rise)).toBe(true);
    e.hp = 0;
    ev = killEnemyForTest(s, 0, e);
    expect(ev.some((x) => x.e === 'kill')).toBe(true);
    expect(s.kills[0]).toBe(kills + 1);
  });

  it('진시황 (80): no revive, at the speed of 징기스칸; killed = 완전 정복 and the game goes on (81-90)', () => {
    const g = at(70, 80);
    spawnAll(g);
    const khan = g.enemies.find((x) => x.tier === 'boss') as Enemy;
    const s = at(80, 80);
    spawnAll(s);
    const boss = s.enemies.find((x) => x.tier === 'boss') as Enemy;
    expect(boss.pace).toBe(khan.pace); // (the same seed: the same pace factors)
    expect(Math.abs(boss.maxHp / khan.maxHp - (1.4 * hpBandAt(80)) / hpBandAt(70))).toBeLessThan(0.001); // (each factor rounded on its own)
    boss.hp = 0;
    const ev = killEnemyForTest(s, 0, boss);
    expect(ev.some((x) => x.e === 'kill')).toBe(true);
    expect(ev.some((x) => x.e === 'crumble')).toBe(false);
    expect(ev.some((x) => x.e === 'qinBeaten')).toBe(true);
    expect(s.qinBeaten).toBe(true);
    s.enemies = s.enemies.filter((x) => x !== boss);
    step(s);
    expect(s.phase).toBe('running');
  });
});
