// Rounds 101-110, 백귀야행: round r = round r - 10's enemies (the 산해경 plan) with HP x1.2 as 도깨비 / 강시 (rises once) /
// 오니; 101-109 each end with their mini-boss; 염라대왕 (110) = 치우천왕 x1.5, the final boss: the game ends at 110.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { BOSS_NAME } from '../config/bosses';
import { cellPos, createSim, enemyBaseHp, geoOf, isFiend, killEnemyForTest, planRound, step, type SimEvent, type SimState } from '../src/sim';

const YK = BALANCE.yokai;

function at(round: number, seed = 101): SimState {
  const s = createSim(seed, 2);
  delete s.ir; // (110 the end, as before 무한도전: test/infinite.test.ts has it)
  s.phase = 'running';
  s.round = round - 2;
  s.advanceAt = s.tick;
  step(s);
  s.enemies = [];
  s.waveSpawned = s.wave.length;
  s.advanceAt = s.tick;
  step(s);
  expect(s.round).toBe(round);
  return s;
}
const keepCastle = (s: SimState) => void (s.castleHp = BALANCE.castle.hp);

describe('백귀야행 (101-110)', () => {
  it('HP = round r - 10 x1.2 (every tier); 염라대왕 = 치우천왕 x1.5; the 산해경 plan; 110 is the last round', () => {
    expect(BALANCE.rounds.total).toBe(110);
    expect(BOSS_NAME[110]).toBe('염라대왕');
    for (let r = 101; r <= 109; r++) {
      for (const t of ['normal', 'rare', 'elite', 'legend'] as const) expect(enemyBaseHp(r, t)).toBe(Math.round(enemyBaseHp(r - 10, t) * 1.2));
      expect(planRound(r)).toBe(planRound(r - 10));
    }
    expect(enemyBaseHp(110, 'boss')).toBe(Math.round(enemyBaseHp(100, 'boss') * 1.5));
  });

  it('waves: 도깨비 / 강시 / 오니, then the round mini-boss last; 110 = 염라대왕 alone', () => {
    for (let r = 101; r <= 109; r++) {
      const s = at(r);
      const w = s.wave;
      expect(w.at(-1)!.kind).toBe(YK.bosses[r]);
      expect(w.at(-1)!.at).toBeGreaterThan(w.at(-2)!.at);
      expect(w.filter((x) => isFiend(x)).length).toBe(1);
      expect(w.slice(0, -1).every((x) => x.kind === 'dokkaebi' || x.kind === 'jiangshi' || x.kind === 'oni')).toBe(true);
    }
    expect(new Set(Object.values(YK.bosses)).size).toBe(9);
    const s = at(110);
    expect(s.wave.map((x) => x.kind)).toEqual(['yeomra']);
  });

  it('강시 rises once with its full HP; 치우천왕 (100) is not the end, 염라대왕 (110) killed = 완전 정복', () => {
    const s = at(101);
    for (let i = 0; i < 3000 && !s.enemies.some((e) => e.kind === 'jiangshi'); i++) (step(s), keepCastle(s));
    const j = s.enemies.find((e) => e.kind === 'jiangshi')!;
    j.hp = 0;
    killEnemyForTest(s, 0, j);
    expect(j.reviveTicks).toBeGreaterThan(0);
    for (let i = 0; i < 100 && j.reviveTicks; i++) step(s);
    expect(j.hp).toBe(j.maxHp);
    j.hp = 0;
    killEnemyForTest(s, 0, j);
    expect(j.reviveTicks ?? 0).toBe(0);

    const t = at(110);
    for (let i = 0; i < 100 && t.waveSpawned < t.wave.length; i++) step(t);
    const y = t.enemies.find((e) => e.kind === 'yeomra')!;
    expect(y.fogAt).toBeDefined();
    // 생사부 심판 and 옥졸 (oni) like 치우천왕's acts
    let ev: SimEvent[] = [];
    for (let i = 0; i < 20 * BALANCE.ticksPerSecond && !ev.some((e) => e.e === 'fogWarn'); i++) ((ev = step(t)), keepCastle(t));
    expect(ev.some((e) => e.e === 'fogWarn')).toBe(true);
    y.hp = Math.floor(y.maxHp * 0.5);
    step(t);
    expect(t.enemies.filter((e) => e.kind === 'oni').length).toBe(YK.wardens.count);
    t.enemies = [];
    step(t);
    expect(t.phase).toBe('won');
  });

  it('mini-boss skills: wind-up then act (갓파 soaks, 기 stuns at most 2, 백택 / 누에 shielded, 장산범 2 clones, 슈텐도지 heals)', () => {
    const SK = YK.skills;
    const cast = (r: number, prep?: (s: SimState) => void) => {
      const s = at(r);
      for (let c = 0; c < 4; c++) s.units.push({ id: 9000 + c, team: 0, def: 'g:관우', cell: c, slot: -1, cooldown: 0, born: 0 });
      for (let i = 0; i < 4000 && !s.enemies.some((e) => isFiend(e)); i++) (step(s), keepCastle(s));
      const b = s.enemies.find((e) => isFiend(e))!;
      const p = cellPos(geoOf(s), 0, 0);
      ((b.x = p.x), (b.y = p.y));
      prep?.(s);
      const ev: SimEvent[] = [];
      for (let i = 0; i < 15 * BALANCE.ticksPerSecond && !ev.some((e) => e.e === 'yokaiSkill'); i++) ev.push(...step(s)), keepCastle(s);
      expect(ev.some((e) => e.e === 'yokaiWarn')).toBe(true);
      return { s, b, act: ev.find((e) => e.e === 'yokaiSkill') as Extract<SimEvent, { e: 'yokaiSkill' }> };
    };
    const k = cast(101);
    expect(k.act.units.length).toBeGreaterThan(0);
    expect(k.s.units.find((u) => u.id === k.act.units[0])!.soakTicks).toBeGreaterThan(0);
    const q = cast(108);
    expect(q.act.units.length).toBeLessThanOrEqual(SK.kui.max);
    expect(q.act.units.length).toBeGreaterThan(0);
    for (const r of [103, 106]) {
      const { s, b } = cast(r);
      expect((b.ward ?? b.hidden ?? 0) > s.tick).toBe(true);
    }
    const j = cast(102, (s) => void (s.enemies.find((e) => isFiend(e))!.hp *= 0.4));
    expect(j.s.enemies.filter((e) => e.kind === 'shade').length).toBe(SK.jangsan.count);
    const h = cast(109, (s) => void (s.enemies.find((e) => isFiend(e))!.hp *= 0.3));
    expect(h.b.hp).toBeGreaterThan(h.b.maxHp * 0.3);
  });
});
