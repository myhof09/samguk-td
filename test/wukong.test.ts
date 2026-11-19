// Rounds 81-90, 제천대성 손오공: round 80's enemies (the 병마용 plan) with HP = round 80's x (1 + 0.05 x (r - 80)), as
// four kinds (화과산 원숭이병 x0.7 HP x1.3 speed, 소머리 요괴병 x1, 둔갑 요괴 rare x0.6, 우마왕 elite x1.5 x0.9 speed);
// a 둔갑 요괴 killed splits into two 작은 요괴 (30% of its max HP each, no coins, castle damage wukong.imp.leak = 2) that count toward the
// wave; the same in co-op, the 4-player map and 2인 경쟁.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { cellPos, createSim, enemyBaseHp, geoOf, hashState, killEnemyForTest, planRound, step, TPS, vsWaveLeft, type Enemy, type SimEvent, type SimState } from '../src/sim';

const WK = BALANCE.wukong;

function at(round: number, seed = 81, mode: 2 | 4 | 'vs' = 2): SimState {
  const s = createSim(seed, mode);
  if (mode === 'vs') {
    // 경쟁 has its own pace (a round lasts 15 s at least): clear the road until the round comes
    s.phase = 'running';
    s.round = round - 2;
    s.advanceAt = s.tick;
    while (s.round < round) {
      s.enemies = [];
      step(s);
      keepCastle(s);
    }
    return s;
  }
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

describe('제천대성 손오공 (81-90)', () => {
  it('HP = round 80 x (1 + 0.05 x (r - 80)) per tier; the plan and speed of round 80', () => {
    for (const t of ['normal', 'rare', 'elite'] as const)
      for (let r = 81; r <= 89; r++) expect(enemyBaseHp(r, t)).toBe(Math.round(enemyBaseHp(80, t) * (1 + 0.05 * (r - 80))));
    expect(planRound(85)).toBe(planRound(75));
    expect(BALANCE.rounds.total).toBe(110);
  });

  it('a wave of the four kinds with their HP / speed factors (and the 제천대성 faction)', () => {
    const s = at(85);
    expect(s.faction).toBe(WK.faction);
    expect(BALANCE.factions[WK.faction]).toBe('제천대성');
    spawnAll(s);
    const all = s.enemies;
    const kinds = new Set(all.map((e) => e.kind));
    expect([...kinds].every((k) => k === 'monkey' || k === 'ox' || k === 'trick' || k === 'bull')).toBe(true);
    expect(kinds.has('monkey') && kinds.has('ox')).toBe(true);
    const ox = all.find((e) => e.kind === 'ox')!;
    for (const e of all) {
      const k = WK.kinds[e.kind!];
      expect(e.tier).toBe(k.tier);
      expect(Math.abs((e.pace ?? 1) / (ox.pace ?? 1) - k.speed)).toBeLessThan(1e-9);
    }
    // HP: a clump splits its base enemy's HP; the whole wave's HP per kind = its count of base enemies x the factor
    const sum = (k: string) => s.wave.filter((w) => w.kind === k).reduce((a, w) => a + w.hp, 0);
    if (sum('monkey') && sum('ox')) {
      const per = (k: string) => sum(k) / new Set(s.wave.filter((w) => w.kind === k).map((w) => Math.floor(w.at / 30))).size;
      expect(per('monkey') / per('ox')).toBeGreaterThan(0.5);
    }
  });

  it('a 둔갑 요괴 killed: two 작은 요괴 at its spot, 30% HP each, no coins, castle damage 2', () => {
    const s = at(84);
    spawnAll(s);
    const trick: Enemy =
      s.enemies.find((e) => e.kind === 'trick') ??
      (() => {
        const e = { ...s.enemies[0], id: s.nextId++, kind: 'trick' as const, tier: 'rare' as const };
        s.enemies.push(e);
        return e;
      })();
    trick.hp = 0;
    const before = s.enemies.length;
    const coins = s.teams[0].coins;
    const ev = killEnemyForTest(s, 0, trick);
    expect(ev.some((x) => x.e === 'split')).toBe(true);
    const imps = s.enemies.filter((e) => e.kind === 'imp');
    expect(imps).toHaveLength(2);
    expect(s.enemies.length).toBe(before + 2);
    for (const i of imps) {
      expect(i.maxHp).toBe(Math.max(1, Math.round(trick.maxHp * 0.3)));
      expect(i.leak).toBe(2);
      expect(i.coins).toBe(0);
      expect(i.share).toBe(0);
      expect(i.side).toBe(trick.side);
      expect(i.area).toBe(trick.area);
      expect(i.pace).toBe(trick.pace);
      expect(Math.abs(i.dist - trick.dist)).toBeLessThan(0.2);
    }
    const got = s.teams[0].coins - coins;
    const coins2 = s.teams[0].coins;
    imps[0].hp = 0;
    killEnemyForTest(s, 0, imps[0]);
    expect(s.teams[0].coins).toBe(coins2); // an imp pays nothing
    expect(got).toBeGreaterThan(0); // (the 둔갑 요괴 itself pays as usual)
  });

  it('the imps count: the wave is not cleared (no auto-advance) until they are gone too', () => {
    const s = at(83);
    spawnAll(s);
    s.enemies = s.enemies.slice(0, 1);
    const e = s.enemies[0];
    e.kind = 'trick';
    e.hp = 0;
    killEnemyForTest(s, 0, e);
    s.enemies = s.enemies.filter((x) => x.hp > 0);
    expect(s.enemies).toHaveLength(2);
    for (const x of s.enemies) x.stunTicks = 100;
    step(s);
    keepCastle(s);
    expect(s.advanceAt).toBe(-1);
    s.enemies = [];
    step(s);
    expect(s.advanceAt).toBeGreaterThan(0);
  });

  it('4-player map: the imps stay in the dead one zone (side) and road', () => {
    const s = at(86, 5, 4);
    spawnAll(s);
    const e = s.enemies.find((x) => x.side === 3) ?? s.enemies[s.enemies.length - 1];
    e.kind = 'trick';
    e.hp = 0;
    killEnemyForTest(s, 0, e);
    const imps = s.enemies.filter((x) => x.kind === 'imp');
    expect(imps.map((x) => x.side)).toEqual([e.side, e.side]);
  });

  it('2인 경쟁: the imps belong to the round they came from (the race counts them)', () => {
    const s = at(84, 9, 'vs');
    spawnAll(s);
    const e = s.enemies.find((x) => x.side === 1)!;
    e.kind = 'trick';
    e.hp = 0;
    s.enemies = s.enemies.filter((x) => x.side !== 1 || x === e);
    killEnemyForTest(s, 1, e);
    s.enemies = s.enemies.filter((x) => x.hp > 0);
    expect(vsWaveLeft(s, 1)).toBe(2);
    expect(s.enemies.filter((x) => x.kind === 'imp').every((x) => x.r === e.r)).toBe(true);
  });

  it('deterministic: the same seed, the same 81-90 state', () => {
    const run = () => {
      const s = at(82, 33);
      for (let i = 0; i < 1500; i++) {
        for (const e of s.enemies) if (e.kind === 'trick' && e.dist > 3 && e.hp > 0) e.hp = 0;
        for (const e of s.enemies.filter((x) => x.hp === 0 && x.kind === 'trick')) killEnemyForTest(s, 0, e);
        s.enemies = s.enemies.filter((x) => x.hp > 0);
        step(s);
        keepCastle(s);
      }
      return hashState(s);
    };
    expect(run()).toBe(run());
  });

  it('손오공 (90): 진시황 x1.4 HP at 진시황 speed, the boss castle damage', () => {
    expect(enemyBaseHp(90, 'boss')).toBe(Math.round(enemyBaseHp(80, 'boss') * 1.4)) // (before the round band);
    const q = at(80, 7);
    spawnAll(q);
    const qin = q.enemies.find((e) => e.tier === 'boss')!;
    const s = at(90, 7);
    spawnAll(s);
    const wk = s.enemies.find((e) => e.tier === 'boss')!;
    expect(wk.kind).toBe('wukong');
    expect(wk.pace).toBe(qin.pace);
    expect(wk.leak).toBe(BALANCE.castle.damageByEnemyTier.boss);
  });

  it('castle damage (2026-10-30): every non-boss enemy x2, the bosses as before', () => {
    expect(BALANCE.castle.damageByEnemyTier).toEqual({ normal: 2, rare: 4, elite: 4, legend: 8, boss: 60 });
    expect(BALANCE.wukong.imp.leak).toBe(2);
  });

  it('여의봉: every 10 s a 1 s warning on a fixed 2-tile circle, then the generals inside cannot attack for 1.5 s', () => {
    const s = at(90, 11);
    let ev: SimEvent[] = [];
    let warnTick = -1;
    for (let i = 0; i < 400 && warnTick < 0; i++) {
      ev = step(s);
      keepCastle(s);
      if (ev.some((e) => e.e === 'staffWarn')) warnTick = s.tick;
    }
    const boss = s.enemies.find((e) => e.kind === 'wukong')!;
    const warn = ev.find((e) => e.e === 'staffWarn') as Extract<SimEvent, { e: 'staffWarn' }>;
    expect(warn.r).toBe(2);
    // a general right under the circle (inside) and one far away; a soldier inside is not hit
    const geo = geoOf(s);
    let inside = -1, far = -1;
    for (let c = 0; c < 200; c++) {
      let p;
      try { p = cellPos(geo, 0, c); } catch { break; }
      if (!p) break;
      const d = Math.hypot(p.x - warn.x, p.y - warn.y);
      if (inside < 0 && d < 1.9 && !s.units.some((u) => u.cell === c)) inside = c;
      if (far < 0 && d > 4) far = c;
    }
    expect(inside).toBeGreaterThanOrEqual(0);
    s.units.push({ id: 9001, team: 0, def: 'g:관우', cell: inside, slot: -1, cooldown: 0, born: 0 });
    s.units.push({ id: 9002, team: 0, def: 'g:장비', cell: far, slot: -1, cooldown: 0, born: 0 });
    let strike: Extract<SimEvent, { e: 'staffStrike' }> | undefined;
    for (let i = 0; i < 40 && !strike; i++) {
      strike = step(s).find((e) => e.e === 'staffStrike') as typeof strike;
      keepCastle(s);
    }
    expect(strike).toBeTruthy();
    expect(s.tick - warnTick).toBe(TPS); // 1 s after the warning
    expect([strike!.x, strike!.y]).toEqual([warn.x, warn.y]); // fixed where it was warned (he walked on)
    expect(strike!.units).toContain(9001);
    expect(strike!.units).not.toContain(9002);
    const sealed = s.units.find((u) => u.id === 9001)!;
    expect(sealed.sealTicks).toBe(Math.round(1.5 * TPS) - 1); // (set this tick and already counted: 1.5 s in all)
    void boss;
  });

  it('여의봉 comes down over the generals: on the general whose circle catches the most of them', () => {
    const s = at(90, 15);
    const geo = geoOf(s);
    s.units = s.units.filter((u) => !u.def.startsWith('g:'));
    // a lone general at the first cell, a pack of four around the last row's middle
    const W = geo.gridW, H = geo.gridH;
    const pack = [(H - 1) * W + 3, (H - 1) * W + 4, (H - 2) * W + 3, (H - 2) * W + 4];
    s.units.push({ id: 9300, team: 0, def: 'g:관우', cell: 0, slot: -1, cooldown: 0, born: 0 });
    pack.forEach((c, i) => s.units.push({ id: 9301 + i, team: 0, def: 'g:장비', cell: c, slot: -1, cooldown: 0, born: 0 }));
    let warn: Extract<SimEvent, { e: 'staffWarn' }> | undefined;
    for (let i = 0; i < 400 && !warn; i++) {
      warn = step(s).find((e) => e.e === 'staffWarn') as typeof warn;
      keepCastle(s);
    }
    expect(warn).toBeTruthy();
    const centres = pack.map((c) => cellPos(geo, 0, c));
    expect(centres.some((p) => p.x === warn!.x && p.y === warn!.y)).toBe(true); // over one of the pack's heads
  });

  it('여의봉: at most 9 generals sealed, the nearest to the centre', () => {
    const s = at(90, 14);
    let warn: Extract<SimEvent, { e: 'staffWarn' }> | undefined;
    for (let i = 0; i < 400 && !warn; i++) {
      warn = step(s).find((e) => e.e === 'staffWarn') as typeof warn;
      keepCastle(s);
    }
    // generals on every board cell of both teams, the circle on a cell in the middle of team 0's board
    const geo = geoOf(s);
    s.units = s.units.filter((u) => !u.def.startsWith('g:'));
    delete s.mr; // (so many copies of one ancient would merge into 신화 at once)
    let id = 9200;
    for (const team of [0, 1] as const)
      for (let c = 0; c < geo.gridW * geo.gridH; c++) s.units.push({ id: id++, team, def: 'g:관우', cell: c, slot: -1, cooldown: 0, born: 0 });
    const mid = cellPos(geo, 0, Math.floor(geo.gridH / 2) * geo.gridW + Math.floor(geo.gridW / 2));
    const boss = s.enemies.find((e) => e.id === warn!.enemy)!;
    boss.staff = { x: mid.x, y: mid.y, strike: s.tick };
    const strike = step(s).find((e) => e.e === 'staffStrike') as Extract<SimEvent, { e: 'staffStrike' }>;
    expect(strike.units.length).toBe(BALANCE.wukong.staff.max);
    expect(BALANCE.wukong.staff.max).toBe(9);
    const d = (uid: number) => {
      const u = s.units.find((x) => x.id === uid)!;
      const p = cellPos(geo, u.team, u.cell);
      return Math.hypot(p.x - mid.x, p.y - mid.y);
    };
    const worstHit = Math.max(...strike.units.map(d));
    for (const u of s.units) if (u.def.startsWith('g:') && !strike.units.includes(u.id)) expect(d(u.id)).toBeGreaterThanOrEqual(worstHit);
    expect(s.units.filter((u) => u.sealTicks).length).toBe(9);
  });

  it('반도 복숭아: the first time below 30 % HP he heals 15 % of his max HP, once', () => {
    const s = at(90, 12);
    spawnAll(s);
    const wk = s.enemies.find((e) => e.kind === 'wukong')!;
    wk.hp = Math.floor(wk.maxHp * 0.29);
    const before = wk.hp;
    const ev = step(s);
    keepCastle(s);
    expect(ev.find((e) => e.e === 'peach')).toBeTruthy();
    expect(wk.hp).toBeGreaterThanOrEqual(before + Math.round(wk.maxHp * 0.15) - 1000); // (units may hit him the same tick)
    wk.hp = Math.floor(wk.maxHp * 0.2);
    const again = step(s);
    expect(again.some((e) => e.e === 'peach')).toBe(false);
  });

  it('2인 경쟁: his 여의봉 seals only his own player generals', () => {
    const s = at(90, 13, 'vs');
    let warn: Extract<SimEvent, { e: 'staffWarn' }> | undefined;
    for (let i = 0; i < 400 && !warn; i++) {
      warn = step(s).find((e) => e.e === 'staffWarn') as typeof warn;
      keepCastle(s);
    }
    const boss = s.enemies.find((e) => e.id === warn!.enemy)!;
    const other = 1 - boss.side;
    // the other player's general on a cell of the same index (put the circle on it: it still may not be hit)
    s.units.push({ id: 9101, team: other as 0 | 1, def: 'g:관우', cell: 0, slot: -1, cooldown: 0, born: 0 });
    const p = cellPos(geoOf(s), other, 0);
    boss.staff = { x: p.x, y: p.y, strike: s.tick };
    const strike = step(s).find((e) => e.e === 'staffStrike') as Extract<SimEvent, { e: 'staffStrike' }>;
    expect(strike.units).not.toContain(9101);
  });

  it('진시황 (80) killed goes on into 81-90; 손오공 (90) has his reward (the end is 110 now)', () => {
    expect(BALANCE.rounds.total).toBe(110); // (from 2026-11-01 the 산해경 rounds follow, from 2026-11-14 백귀야행; test/shanhai.test.ts, test/yokai.test.ts)
    expect(BALANCE.bossReward[90]).toEqual([0, 0, 60, 30, 5, 5]);
  });
});
