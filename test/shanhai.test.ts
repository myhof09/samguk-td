// Rounds 91-100, 산해경: round r = round r - 10's enemies (the 제천대성 plan) with HP x1.2, as four kinds by the tier
// roll (구미호 / 삼족오, 필방 -> 불씨 on death, 상류 regrows); 사흉 mini-bosses on 92 / 94 / 96 / 98; 치우천왕 (100) =
// 손오공 x1.5 with 병장기 안개, 청동 형제 and 격노; the game ends at 100.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { applyControl, canExecute, cellPos, createSim, enemyBaseHp, enemyMaxHp, geoOf, hashState, hpBandAt, killEnemyForTest, planRound, step, type Enemy, type SimEvent, type SimState } from '../src/sim';

const SH = BALANCE.shanhai;

function at(round: number, seed = 91, mode: 2 | 4 | 'vs' = 2): SimState {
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
const keepCastle = (s: SimState) => {
  s.castleHp = BALANCE.castle.hp;
  if (s.castles) s.castles = s.castles.map(() => BALANCE.castle.hp);
};
const spawnAll = (s: SimState) => {
  for (let i = 0; i < 3000 && s.waveSpawned < s.wave.length; i++) {
    step(s);
    keepCastle(s);
  }
};
const near = (a: number, b: number) => Math.abs(a / b - 1) < 2e-4; // (each step rounds to whole HP)

describe('산해경 (91-100)', () => {
  it('HP: round r = round r - 10 x1.2 (91-99, every tier, after all multipliers); 치우천왕 = 손오공 x1.5; the plan of 81-89', () => {
    expect(BALANCE.rounds.total).toBe(110); // (101-110: test/yokai.test.ts)
    for (let r = 91; r <= 99; r++) {
      for (const t of ['normal', 'rare', 'elite', 'legend'] as const) {
        expect(enemyBaseHp(r, t)).toBe(Math.round(enemyBaseHp(r - 10, t) * 1.2));
        expect(near(enemyMaxHp(r, t), enemyMaxHp(r - 10, t) * 1.2 * (hpBandAt(r) / hpBandAt(r - 10)))).toBe(true); // (the round band applies once on top)
      }
      expect(planRound(r)).toBe(planRound(r - 10));
    }
    expect(enemyBaseHp(100, 'boss')).toBe(Math.round(enemyBaseHp(90, 'boss') * 1.5));
    expect(near(enemyMaxHp(100, 'boss'), enemyMaxHp(90, 'boss') * 1.5)).toBe(true);
    // the kinds keep 81-90's HP / speed factors per tier (normal x0.7 / x1, rare x0.6, elite x1.5)
    expect(Object.values(SH.kinds).map((k) => [k.tier, k.hp, k.speed])).toEqual(Object.values(BALANCE.wukong.kinds).map((k) => [k.tier, k.hp, k.speed]));
  });

  it('a wave of the four kinds (산해경 faction); the spawned wave = round r - 10s x1.2 for the same rolls', () => {
    const s = at(93);
    expect(s.faction).toBe(SH.faction);
    expect(BALANCE.factions[SH.faction]).toBe('산해경');
    spawnAll(s);
    const kinds = new Set(s.enemies.map((e) => e.kind));
    expect([...kinds].every((k) => k === 'fox' || k === 'crow' || k === 'bifang' || k === 'xiangliu' || k === 'ember')).toBe(true);
    expect(kinds.has('fox') && kinds.has('crow')).toBe(true);
    // same seed and round state: 83's and 93's waves roll the same, so each spawn's HP is x1.2
    const a = at(83, 5);
    const b = at(93, 5);
    expect(b.wave.length).toBe(a.wave.length);
    const kindOf: Record<string, string> = { monkey: 'fox', ox: 'crow', trick: 'bifang', bull: 'xiangliu' };
    a.wave.forEach((w, i) => {
      expect(b.wave[i].kind).toBe(kindOf[w.kind!]);
      expect(Math.abs(b.wave[i].hp - w.hp * 1.2 * (hpBandAt(93) / hpBandAt(83)))).toBeLessThanOrEqual(Math.max(2, w.hp * 2e-4));
    });
  });

  it('필방 killed: two 불씨 (30% HP each, no coins, castle damage 2); 상류 regrows 2% a second', () => {
    const s = at(95);
    spawnAll(s);
    const e = { ...s.enemies[0], id: s.nextId++, kind: 'bifang' as const, tier: 'rare' as const, hp: 0, maxHp: 1000 };
    s.enemies.push(e);
    const ev = killEnemyForTest(s, 0, e);
    expect(ev.some((x) => x.e === 'split')).toBe(true);
    const embers = s.enemies.filter((x) => x.kind === 'ember');
    expect(embers).toHaveLength(2);
    for (const x of embers) expect([x.maxHp, x.coins, x.leak]).toEqual([300, 0, 2]);
    const t = at(95);
    const x: Enemy = { ...embers[0], id: t.nextId++, kind: 'xiangliu', tier: 'elite', hp: 500, maxHp: 10_000, dist: 0.5, leak: 4, coins: 1 };
    t.enemies = [x];
    t.waveSpawned = t.wave.length;
    for (let i = 0; i < BALANCE.ticksPerSecond * 2; i++) step(t);
    expect(x.hp).toBeGreaterThanOrEqual(500 + 2 * 200 - 1);
    expect(x.hp).toBeLessThanOrEqual(500 + 3 * 200);
  });

  it('사흉: one per road on 92 / 94 / 96 / 98, legend HP x fiend.hp with the boss multiplier, execute-immune, each its trait', () => {
    expect(Object.keys(SH.fiends).map(Number)).toEqual([92, 94, 96, 98]);
    for (const [r, k] of Object.entries(SH.fiends)) {
      const s = at(+r);
      const f = s.wave.filter((w) => w.kind === k);
      expect(f).toHaveLength(1);
      expect(f[0].tier).toBe('legend');
      const leg = Math.round(enemyMaxHp(+r, 'legend') * BALANCE.duo.hpSteps.at(-1)![1] * BALANCE.duo.lateHpMult);
      expect(Math.abs(f[0].hp - ((leg / BALANCE.enemies.hpNormal) * BALANCE.enemies.hpBoss * SH.fiend.hp * BALANCE.enemies.lateHp.boss) / BALANCE.enemies.lateHp.normal)).toBeLessThan(SH.fiend.hp * 2); // (31+: a boss's late HP)
      expect(f[0].leak).toBe(k === 'taotie' ? 60 : 30);
      expect(s.wave.filter((w) => w.kind && ['taotie', 'hundun', 'taowu', 'qiongqi'].includes(w.kind)).length).toBe(1);
      spawnAll(s);
      const on = s.enemies.filter((e) => e.kind === k);
      expect(on.length).toBeGreaterThanOrEqual(1);
      expect(canExecute(on[0])).toBe(false);
    }
    for (const r of [91, 93, 95, 97, 99]) expect(at(r).wave.some((w) => w.tier === 'legend' && w.kind !== 'xiangliu')).toBe(false);
    // 혼돈: no slow / stun holds it
    const s = at(94);
    spawnAll(s);
    const h = s.enemies.find((e) => e.kind === 'hundun')!;
    applyControl(h, 0.5, 100, [], 'stun');
    const d0 = h.dist;
    step(s);
    expect(h.dist).toBeGreaterThan(d0);
    // 궁기: faster than a 상류 / 삼족오 of its round by qiongqiSpeed
    const q = at(98);
    spawnAll(q);
    const qq = q.enemies.find((e) => e.kind === 'qiongqi')!;
    const crow = q.enemies.find((e) => e.kind === 'crow')!;
    expect(Math.abs((qq.pace ?? 1) / (crow.pace ?? 1) - SH.fiend.qiongqiSpeed)).toBeLessThan(1e-9);
  });

  it('치우천왕 (100): his kind, 손오공 speed; 안개 warns then blinds the generals inside; 청동 형제 at 70% / 40%; 격노 under 30%', () => {
    const w = at(90, 7);
    spawnAll(w);
    const wk = w.enemies.find((e) => e.tier === 'boss')!;
    const s = at(100, 7);
    spawnAll(s);
    const c = s.enemies.find((e) => e.tier === 'boss')!;
    expect(c.kind).toBe('chiyou');
    expect(c.pace).toBe(wk.pace);
    // 안개
    let warn: Extract<SimEvent, { e: 'fogWarn' }> | undefined;
    for (let i = 0; i < 600 && !warn; i++) {
      warn = step(s).find((e) => e.e === 'fogWarn') as typeof warn;
      keepCastle(s);
    }
    expect(warn).toBeTruthy();
    const geo = geoOf(s);
    let inside = -1;
    for (let k = 0; k < 200; k++) {
      let p;
      try { p = cellPos(geo, 0, k); } catch { break; }
      if (!p) break;
      if (Math.hypot(p.x - warn!.x, p.y - warn!.y) < 2 && !s.units.some((u) => u.cell === k)) { inside = k; break; }
    }
    expect(inside).toBeGreaterThanOrEqual(0);
    s.units.push({ id: 9001, team: 0, def: 'g:관우', cell: inside, slot: -1, cooldown: 0, born: 0 });
    let fog: Extract<SimEvent, { e: 'fog' }> | undefined;
    for (let i = 0; i < 60 && !fog; i++) {
      fog = step(s).find((e) => e.e === 'fog') as typeof fog;
      keepCastle(s);
    }
    expect(fog!.units).toContain(9001);
    for (let i = 0; i < BALANCE.ticksPerSecond * 3; i++) step(s), keepCastle(s);
    expect(s.units.find((u) => u.id === 9001)!.sealTicks).toBeGreaterThan(0); // still blind 3 s on
    // 청동 형제 and 격노
    c.hp = Math.floor(c.maxHp * 0.69);
    let ev = step(s);
    expect(ev.filter((e) => e.e === 'brothers')).toHaveLength(1);
    const bros = s.enemies.filter((e) => e.kind === 'brother');
    expect(bros).toHaveLength(SH.brothers.count);
    expect(bros[0].maxHp).toBe(Math.round(c.maxHp * SH.brothers.hpShare));
    expect(bros[0].coins).toBe(0);
    const pace = c.pace ?? 1;
    c.hp = Math.floor(c.maxHp * 0.2);
    ev = step(s);
    expect(ev.filter((e) => e.e === 'brothers')).toHaveLength(1); // the 40% call (once)
    expect(ev.some((e) => e.e === 'enrage')).toBe(true);
    expect(c.pace).toBeCloseTo(pace * SH.enrage.speed, 9);
    expect(step(s).some((e) => e.e === 'brothers' || e.e === 'enrage')).toBe(false);
  });

  it('손오공 (90) killed goes on into 91; 치우천왕 (100) killed goes on into 101 (백귀야행)', () => {
    const s = at(90, 3);
    spawnAll(s);
    const wk = s.enemies.find((e) => e.tier === 'boss')!;
    wk.hp = 0;
    expect(killEnemyForTest(s, 0, wk).some((e) => e.e === 'wukongBeaten')).toBe(true);
    expect(s.wukongBeaten).toBe(true);
    s.enemies = [];
    for (let i = 0; i < 200 && s.round === 90; i++) step(s);
    expect(s.phase).toBe('running');
    expect(s.round).toBe(91);
    const t = at(100, 3);
    spawnAll(t);
    const cy = t.enemies.find((e) => e.tier === 'boss')!;
    cy.hp = 0;
    expect(killEnemyForTest(t, 0, cy).some((e) => e.e === 'chiyouBeaten')).toBe(true);
    t.enemies = [];
    for (let i = 0; i < 200 && t.round === 100; i++) step(t);
    expect(t.phase).toBe('running');
    expect(t.round).toBe(101);
    expect(BALANCE.bossReward[100]).toEqual([0, 0, 60, 30, 5, 5]);
  });

  it('the 4-player map and 2인 경쟁 run 91-100 too; deterministic', () => {
    for (const mode of [4, 'vs'] as const) {
      const s = createSim(12, mode);
      s.phase = 'running';
      s.round = 96;
      s.advanceAt = s.tick;
      for (let i = 0; i < 4000 && s.round < 100; i++) {
        if (s.enemies.length > 60) s.enemies = s.enemies.slice(0, 30);
        step(s);
        keepCastle(s);
      }
      expect(s.round).toBe(100);
    }
    const run = () => {
      const s = at(100, 21);
      for (let i = 0; i < 1500; i++) {
        step(s);
        keepCastle(s);
      }
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});
