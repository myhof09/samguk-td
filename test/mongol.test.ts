// Rounds 61-70, the 몽고군 invasion: round 60 survived = CLEAR (+ the round-50 boss reward), the game goes on;
// rounds 61-70 = round r - 10 with HP x1.2 and speed x1.5, cavalry first; 징기스칸 (70) defeated = 완전 정복 (no reward).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { addGame, emptyProfile, gameRecords, type EndPlayer, type GameSummary } from '../src/net/records';
import { createSim, enemyBaseHp, enemyMaxHp, enemySpeed, gamePace, killEnemyForTest, roundPace, step, TPS, type SimEvent, type SimState } from '../src/sim';

const M = BALANCE.mongol;

/** The sim at the start of `round` (earlier rounds skipped: each one advanced at once). */
function at(round: number, seed = 61): SimState {
  const s = createSim(seed);
  s.phase = 'running';
  s.round = round - 2;
  s.advanceAt = s.tick; // builds round-1's wave and round's plan
  step(s);
  s.enemies = [];
  s.waveSpawned = s.wave.length; // a fresh round (the skipped one's rest dropped)
  s.advanceAt = s.tick;
  step(s);
  expect(s.round).toBe(round);
  return s;
}

/** Spawn the whole wave now and return the ticks' events. */
function spawnAll(s: SimState): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let i = 0; i < 2000 && s.waveSpawned < s.wave.length; i++) ev.push(...step(s));
  return ev;
}

describe('몽고군 rounds 61-70', () => {
  it('rounds 61-70: the plan of round r - 10 (same enemy count), HP x1.2, 몽고군, cavalry first', () => {
    for (const r of [61, 65, 69]) {
      const s = at(r);
      expect(s.wave.length).toBe(at(r - 10).wave.length);
      expect(BALANCE.factions[s.faction]).toBe('몽고군');
      expect(s.waveCategory).toBe('cavalry');
      const cav = s.wave.filter((w) => w.category === 'cavalry').length / s.wave.length;
      expect(cav).toBeGreaterThan(0.6);
      for (const t of ['normal', 'rare', 'elite', 'legend', 'boss'] as const) expect(enemyBaseHp(r, t)).toBe(Math.round(enemyBaseHp(r - 10, t) * M.hpMult)); // (before the round band);
    }
    // rounds up to 60 untouched by it
    expect(BALANCE.factions[at(58).faction]).not.toBe('몽고군');
  });

  it('late rounds faster: 31+ x1.05, 40-50 x1.1, 51-60 x1.2 (bosses too), before 31 base speed', () => {
    // x midSpeedMult from round 31 on (1.05), on top of everything else
    const mid = BALANCE.enemies.midSpeedMult;
    expect([1, 30, 31, 39, 40, 50, 51, 60, 61, 70].map(roundPace)).toEqual([1, 1, mid, mid, 1.1 * mid, 1.1 * mid, 1.2 * mid, 1.2 * mid, 1.5 * mid, 1.5 * mid]);
    for (const [r, k] of [[39, 1], [45, 1.1], [55, 1.2]] as const) {
      const s = at(r);
      spawnAll(s);
      const e = s.enemies[0];
      const km = r >= BALANCE.enemies.midFrom ? k * mid : k;
      const kk = r >= BALANCE.duo.speedFrom ? km * BALANCE.duo.speedMult : km; // 2-player game: x1.1 from 51
      expect(e.pace ?? 1).toBeCloseTo(kk, 9);
      expect(gamePace(s, r)).toBeCloseTo(kk, 9);
      expect(enemySpeed(e) * TPS).toBeCloseTo(BALANCE.enemies.speed[e.tier] * kk, 9);
    }
  });

  it('몽고군 move x1.5 (normal 2.0 -> 3.0 tiles/s), one step per tick along the path', () => {
    const s = at(62);
    spawnAll(s);
    const e = s.enemies.find((x) => x.tier === 'normal' && x.slowTicks === 0)!;
    expect(e.pace).toBeCloseTo(1.5 * BALANCE.enemies.midSpeedMult * BALANCE.duo.speedMult, 9); // 2-player game
    expect(enemySpeed(e) * TPS).toBeCloseTo(BALANCE.enemies.speed.normal * 1.5 * BALANCE.enemies.midSpeedMult * BALANCE.duo.speedMult, 9);
    const d0 = e.dist;
    step(s);
    expect(e.dist - d0).toBeCloseTo(enemySpeed(e), 9);
    expect(enemySpeed({ tier: 'normal' }) * TPS).toBe(BALANCE.enemies.speed.normal);
    // cavalry enemies x1.1 (every tier, bosses too); other categories unchanged
    expect(enemySpeed({ tier: 'normal', category: 'cavalry' }) * TPS).toBeCloseTo(BALANCE.enemies.speed.normal * 1.1, 9);
    expect(enemySpeed({ tier: 'boss', category: 'cavalry', pace: 1.5 }) * TPS).toBeCloseTo(BALANCE.enemies.speed.boss * 1.5 * 1.1, 9);
    expect(enemySpeed({ tier: 'normal', category: 'sword' }) * TPS).toBe(BALANCE.enemies.speed.normal);
  });

  it('round 60 survived: CLEAR (no time limit while 추악 lives), the round-50 reward for each team, then round 61', () => {
    const s = at(60);
    expect(s.wave.length).toBe(1);
    spawnAll(s);
    const boss = s.enemies.find((e) => e.tier === 'boss')!;
    for (let i = 0; i < BALANCE.rounds.seconds * TPS + 40; i++) {
      boss.dist = 1; // held at the gate past the round's time
      step(s);
    }
    expect(s.round).toBe(60);
    const ev = killEnemyForTest(s, 0, boss);
    expect(ev.filter((e) => e.e === 'reward').map((e) => (e.e === 'reward' ? e.team : -1))).toEqual([0, 1]);
    s.enemies = s.enemies.filter((e) => e !== boss);
    const after = step(s);
    expect(after.some((e) => e.e === 'cleared')).toBe(true);
    expect(s.cleared).toBe(true);
    expect(s.phase).toBe('running');
    for (let i = 0; i < 5 * TPS && s.round === 60; i++) step(s);
    expect(s.round).toBe(61);
  });

  it('round 70: 징기스칸 = 추악 x1.2 HP; killed = 몽고 격퇴 (a reward each), the game goes on into the 병마용 rounds', () => {
    expect(enemyBaseHp(70, 'boss')).toBe(Math.round(enemyBaseHp(60, 'boss') * 1.2));
    const s = at(70);
    expect(s.wave.length).toBe(1);
    spawnAll(s);
    const boss = s.enemies.find((e) => e.tier === 'boss')!;
    expect(boss.pace).toBeCloseTo(1.5 * BALANCE.enemies.midSpeedMult * BALANCE.duo.speedMult, 9);
    expect(boss.maxHp).toBe(Math.round(enemyMaxHp(70, 'boss') * BALANCE.duo.lateHpMult) * 2); // 2-player: x0.9 from round 40
    const ev = killEnemyForTest(s, 1, boss);
    expect(ev.filter((e) => e.e === 'reward').length).toBe(2); // each team, like rounds 50 / 60
    expect(ev.some((e) => e.e === 'mongolBeaten')).toBe(true);
    expect(s.mongolBeaten).toBe(true);
    s.enemies = s.enemies.filter((e) => e !== boss);
    for (let i = 0; i < 200 && s.round === 70; i++) step(s);
    expect(s.phase).toBe('running');
    expect(s.round).toBe(71);
    expect(s.faction).toBe(BALANCE.terracotta.faction);
  });

  it('records: a CLEAR lost in the 몽고군 rounds counts as a clear; 완전 정복 adds a conquest; boss 70 passed only then', () => {
    const p: EndPlayer = { pub: 'a', nick: 'a', seat: 1, joinRound: 0, playMs: 1 };
    const sum = (round: number, won: boolean, conquered?: boolean, mongol?: boolean): GameSummary => ({
      round,
      won,
      ...(conquered ? { conquered } : {}),
      ...(mongol ? { mongol } : {}),
      kills: [1, 1],
      dmg: { total: [5, 5], round: [0, 0], byDef: [{}, {}] },
      stats: { draws: [0, 0], firstAncient: [0, 0], killsAt: [[0], [0]], drawsAt: [[0], [0]] },
    });
    const lost65 = gameRecords(sum(65, true), [p], 1)[0];
    expect(lost65.bosses).toContainEqual([60, true]);
    const pr = addGame(emptyProfile('a', 'a'), lost65);
    expect(pr.clears).toBe(1);
    expect(pr.conquests ?? 0).toBe(0);
    expect(pr.bestRound).toBe(65);
    const lost70 = gameRecords(sum(70, true), [p], 2)[0];
    expect(lost70.bosses).toContainEqual([70, false]);
    const lost75 = gameRecords(sum(75, true, false, true), [p], 3)[0]; // 몽고 격퇴, lost to the 병마용
    expect(lost75.bosses).toContainEqual([70, true]);
    expect(lost75.row.mongol).toBe(true);
    addGame(pr, lost75);
    expect(pr.mongols).toBe(1);
    expect(pr.conquests ?? 0).toBe(0);
    // 진시황 (80) beaten, lost in the 제천대성 rounds: no conquest yet; 손오공 (90) beaten and lost in 91-99: still none;
    // 치우천왕 (100) beaten = 완전 정복
    const lost85 = gameRecords({ ...sum(85, true, false, true), qin: true }, [p], 4)[0];
    expect(lost85.bosses).toContainEqual([80, true]);
    expect(lost85.row.conquered).toBeUndefined();
    const lost95 = gameRecords({ ...sum(95, true, false, true), qin: true, wukong: true }, [p], 4)[0];
    expect(lost95.bosses).toContainEqual([90, true]);
    expect(lost95.row.conquered).toBeUndefined();
    const lost90 = gameRecords({ ...sum(90, true, false, true), qin: true }, [p], 4)[0];
    expect(lost90.bosses).toContainEqual([90, false]);
    const won80 = gameRecords({ ...sum(110, true, true, true), qin: true, wukong: true, chiyou: true }, [p], 5)[0];
    expect(won80.bosses).toContainEqual([80, true]);
    expect(won80.bosses).toContainEqual([90, true]);
    expect(won80.bosses).toContainEqual([100, true]);
    expect(won80.bosses).toContainEqual([110, true]);
    expect(won80.row.conquered).toBe(true);
    addGame(pr, won80);
    expect(pr.conquests).toBe(1);
    expect(pr.mongols).toBe(2);
    expect(pr.clears).toBe(3);
  });
});
