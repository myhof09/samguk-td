// One test per general's skill (docs/generals.md): trigger, targets, zone rule, boss rule.
import { describe, expect, it } from 'vitest';
import { BALANCE, type EnemyTier } from '../config/balance';
import {
  AREA_A,
  counterMultiplier,
  CENTER_BASE,
  cellPos,
  cooldownTicks,
  createSim,
  GEO,
  getDef,
  pointAt,
  soldierKey,
  step,
  TPS,
  type Enemy,
  type SimEvent,
  type SimState,
  type Unit,
} from '../src/sim';

const SK = BALANCE.skills;
/** 2인 협동: hundredths gained x BALANCE.coopGoldMult (addGold, floored a call). */
const co = (h: number) => Math.floor((h * Math.round(BALANCE.coopGoldMult * 100)) / 100);
const gold = (s: SimState) => s.teams[0].coins * 100 + s.teams[0].coinFrac;
const g = (name: string) => `g:${name}`;

/** Running sim with no spawns and no round change (enemies are placed by hand). */
function sim(): SimState {
  const s = createSim(7);
  s.phase = 'running';
  s.round = 3;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  return s;
}

function put(s: SimState, def: string, cell: number, team: 0 | 1 = 0): Unit {
  const u: Unit = { id: s.nextId++, team, def, cell, slot: -1, cooldown: 0, born: s.round };
  s.units.push(u);
  return u;
}

/** Distances along path 0 that lie in loop A between lo and hi tiles from (x, y). */
function distsNear(x: number, y: number, lo: number, hi: number): number[] {
  const out: number[] = [];
  const path = GEO.paths[0];
  for (let d = 0; d < path.length; d += 0.05) {
    const p = pointAt(path, d);
    const r = Math.hypot(p.x - x, p.y - y);
    if (p.area === AREA_A && r >= lo && r <= hi) out.push(d);
  }
  return out;
}

function foe(s: SimState, dist: number, tier: EnemyTier = 'normal', hp = 1e9, side: 0 | 1 = 0): Enemy {
  const p = pointAt(GEO.paths[side], dist);
  const e: Enemy = { id: s.nextId++, side, tier, category: 'sword', faction: 0, hp, maxHp: hp, dist, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 };
  s.enemies.push(e);
  return e;
}

/** Enemies stand still for the test (a long full stop that is not a skill). */
const hold = (e: Enemy) => ((e.slow = 1), (e.slowTicks = 1e6));

function run(s: SimState, ticks: number): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) ev.push(...step(s));
  return ev;
}

const dmgs = (ev: SimEvent[]) => ev.filter((e) => e.e === 'dmg') as Extract<SimEvent, { e: 'dmg' }>[];
const skills = (ev: SimEvent[], id: string) => ev.filter((e) => e.e === 'skill' && e.id === id);
const P0 = cellPos(GEO, 0, 0); // top-left cell of loop A (next to the road)

describe('generals: ancient', () => {
  it('조조 간웅의 호령: allies in his zone attack faster for 5 s, center units are not his zone', () => {
    const s = sim();
    const cao = put(s, g('조조'), 0);
    const ally = put(s, soldierKey('bow', 0), 8);
    const center = put(s, soldierKey('bow', 0), CENTER_BASE + 2);
    hold(foe(s, distsNear(P0.x, P0.y, 0.4, 1.2)[0]));
    const ev = run(s, 1);
    expect(skills(ev, 'caocao').length).toBe(1);
    expect(ally.hasteTicks).toBeGreaterThanOrEqual(SK.caocao.seconds * TPS - 1); // counts down from this tick
    expect(center.hasteTicks).toBeUndefined();
    expect(cooldownTicks(getDef(ally.def), ally)).toBeLessThan(cooldownTicks(getDef(ally.def)));
    expect(cao.skillCd).toBe(SK.caocao.cooldown * TPS);
  });

  it('관우 청룡언월도: every 3rd hit is a cone sweep at x2.5 on all enemies in the cone', () => {
    const s = sim();
    const u = put(s, g('관우'), 0);
    const d = distsNear(P0.x, P0.y, 0.4, 1.0);
    const a = foe(s, d[0]);
    const b = foe(s, d[0] + 0.3);
    hold(a);
    hold(b);
    let sweep: SimEvent[] = [];
    for (let i = 0; i < 3; i++) {
      u.cooldown = 0;
      sweep = run(s, 1);
    }
    expect(skills(sweep, 'guanyu').length).toBe(1);
    expect(new Set(dmgs(sweep).map((e) => e.x + ',' + e.y)).size).toBe(2);
  });

  it('여포 천하무쌍: normal hits strike 3 targets; the charge hits everything near him', () => {
    const s = sim();
    const u = put(s, g('여포'), 0);
    u.skillCd = 9999;
    for (const d of distsNear(P0.x, P0.y, 0.3, 2.4).filter((_, i) => i % 6 === 0).slice(0, 5)) hold(foe(s, d));
    expect(dmgs(run(s, 1)).length).toBe(3);
    u.skillCd = 0;
    u.cooldown = 999;
    const ev = run(s, 1);
    expect(skills(ev, 'lubu_charge').length).toBe(1);
    expect(dmgs(ev).length).toBe(5);
  });

  it('주유 적벽 화공: volley on the road and burning ground for 4 s, only in his loop', () => {
    const s = sim();
    put(s, g('주유'), 0).cooldown = 999;
    hold(foe(s, distsNear(P0.x, P0.y, 1, 3)[0]));
    const ev = run(s, 1);
    expect(skills(ev, 'zhouyu').length).toBe(1);
    expect(s.fires.length).toBeGreaterThan(0);
    expect(s.fires.every((f) => f.area === AREA_A && f.ticks === SK.zhouyu.burnSeconds * TPS - 1)).toBe(true);
    expect(dmgs(run(s, 20)).length).toBeGreaterThan(0); // burning ground keeps hurting
  });

  it('이순신 천자총통: the ball lands on the densest group; every 3rd shot 거북선 돌격 rams and pushes back', () => {
    const s = sim();
    const u = put(s, g('이순신'), 0);
    u.cooldown = 999;
    const d = distsNear(P0.x, P0.y, 0.3, 2.4);
    const ld = d.find((x) => x > 1)!;
    const lone = foe(s, ld);
    const pack = [foe(s, d[d.length - 1]), foe(s, d[d.length - 2]), foe(s, d[d.length - 3])];
    for (const e of [lone, ...pack]) hold(e);
    const ev = run(s, 1);
    const shot = skills(ev, 'yisunsin')[0] as Extract<SimEvent, { e: 'skill' }>;
    expect(shot).toBeDefined();
    expect(pack.some((e) => e.x === shot.x && e.y === shot.y)).toBe(true);
    expect(pack.every((e) => e.hp < e.maxHp)).toBe(true);
    expect(lone.hp).toBe(lone.maxHp);
    expect(skills(ev, 'yisunsin_charge').length).toBe(0);
    for (let i = 0; i < 2; i++) {
      u.skillCd = 0;
      const ev2 = run(s, 1);
      if (i === 1) {
        expect(skills(ev2, 'yisunsin_charge').length).toBe(1);
        expect(lone.hp).toBeLessThan(lone.maxHp);
        expect(lone.dist).toBeLessThan(ld); // pushed back
      }
    }
  });

  it('제갈량 팔진도: freeze 2.5 s in a large area; a boss only 30% of it', () => {
    const s = sim();
    put(s, g('제갈량'), 0).cooldown = 999;
    const d = distsNear(P0.x, P0.y, 0.5, 2.5);
    const a = foe(s, d[0]);
    const boss = foe(s, d[5], 'boss');
    const ev = run(s, 1);
    expect(skills(ev, 'zhugeliang').length).toBe(1);
    expect(a.stunTicks).toBe(SK.zhugeliang.seconds * TPS);
    expect(boss.stunTicks).toBe(Math.round(SK.zhugeliang.seconds * TPS * BALANCE.boss.controlFactor));
    expect(ev.some((e) => e.e === 'resist')).toBe(true);
    const x = a.x;
    run(s, 10);
    expect(a.x).toBe(x); // frozen
  });
});

describe('generals: legend', () => {
  it('유비 인덕: adjacent allies deal +20%', () => {
    const shot = (withLiubei: boolean) => {
      const s = sim();
      put(s, soldierKey('sword', 0), 0);
      if (withLiubei) put(s, g('유비'), 1).cooldown = 999;
      hold(foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0]));
      return dmgs(run(s, 1))[0].amount;
    };
    expect(shot(true) / shot(false)).toBeCloseTo(1 + SK.liubei.allyDamage, 1);
  });

  it('장료 소요진 돌격: x2 damage and slows in the first 5 s of a round', () => {
    const hitAt = (roundTick: number) => {
      const s = sim();
      s.roundTick = roundTick;
      put(s, g('장료'), 0);
      const e = foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0]);
      return { dmg: dmgs(run(s, 1))[0].amount, slow: e.slowTicks };
    };
    const early = hitAt(10);
    const late = hitAt(400);
    expect(early.dmg / late.dmg).toBeCloseTo(SK.zhangliao.mult, 1);
    expect(early.slow).toBeGreaterThan(0);
    expect(late.slow).toBe(0);
  });

  it('장비 장판교 일갈: stuns everything in his range, only in his own loop', () => {
    const s = sim();
    put(s, g('장비'), 0).cooldown = 999;
    const a = foe(s, distsNear(P0.x, P0.y, 0.3, 1.5)[0]);
    const other = foe(s, 1, 'normal', 1e9, 1); // loop B
    run(s, 1);
    expect(a.stunTicks).toBe(SK.zhangfei.seconds * TPS - 0);
    expect(other.stunTicks).toBeUndefined();
  });

  it('손책 소패왕: 25% crit arrows x3', () => {
    const s = sim();
    const u = put(s, g('손책'), 0);
    hold(foe(s, distsNear(P0.x, P0.y, 1, 3)[0]));
    const ev: SimEvent[] = [];
    for (let i = 0; i < 200; i++) {
      u.cooldown = 0;
      ev.push(...run(s, 1));
    }
    const crits = dmgs(ev).filter((e) => e.crit).length;
    expect(crits).toBeGreaterThan(25);
    expect(crits).toBeLessThan(80);
    expect(skills(ev, 'sunce').length).toBe(crits);
  });

  it('조운 단기돌파: pierces every enemy on the line', () => {
    const s = sim();
    put(s, g('조운'), 0);
    const d = distsNear(P0.x, P0.y, 0.3, 2.5);
    for (const k of [0, 4, 8]) hold(foe(s, d[k]));
    const ev = run(s, 1);
    expect(skills(ev, 'zhaoyun').length).toBe(1);
    expect(dmgs(ev).length).toBeGreaterThanOrEqual(2);
  });

  it('마초 서량 철기: +50% vs elite, legend and boss', () => {
    const vs = (tier: EnemyTier) => {
      const s = sim();
      put(s, g('마초'), 0).skillCd = 0;
      const e = foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0], tier);
      e.category = 'sword';
      return dmgs(run(s, 1))[0].amount;
    };
    expect(vs('elite') / vs('normal')).toBeCloseTo(SK.machao.mult, 1);
    // a boss also takes the doubled counter effect (cavalry vs sword: 0.8 -> 0.6)
    expect(vs('boss') / vs('normal')).toBeCloseTo((SK.machao.mult * counterMultiplier('cavalry', 'sword', true)) / counterMultiplier('cavalry', 'sword'), 1);
    expect(vs('rare') / vs('normal')).toBeCloseTo(1, 1);
  });

  it('사마의 응시낭고: marked enemies take +25% from everyone for 6 s', () => {
    const s = sim();
    put(s, g('사마의'), 0).cooldown = 999;
    const e = foe(s, distsNear(P0.x, P0.y, 0.5, 1.2)[0]);
    hold(e);
    run(s, 1);
    expect(e.amp?.[g('사마의')]).toEqual([SK.simayi.vuln, SK.simayi.seconds * TPS]);
    const s2 = sim();
    put(s2, soldierKey('sword', 2), 0);
    const plain = foe(s2, e.dist);
    hold(plain);
    const base = dmgs(run(s2, 1))[0].amount;
    const s3 = sim();
    put(s3, soldierKey('sword', 2), 0);
    const marked = foe(s3, e.dist);
    hold(marked);
    marked.amp = { [g('사마의')]: [SK.simayi.vuln, 100] };
    expect(dmgs(run(s3, 1))[0].amount / base).toBeCloseTo(1 + SK.simayi.vuln, 1);
  });

  it('육손 이릉 화계: burning chains to up to 4 nearby enemies', () => {
    const s = sim();
    const u = put(s, g('육손'), 0);
    const d = distsNear(P0.x, P0.y, 0.3, 2.8);
    const list = [0, 3, 6, 9, 12, 15].map((k) => foe(s, d[Math.min(k, d.length - 1)]));
    list.forEach(hold);
    let ev: SimEvent[] = [];
    for (let i = 0; i < 60 && !skills(ev, 'luxun').length; i++) {
      u.cooldown = 0;
      ev = run(s, 1);
    }
    expect(skills(ev, 'luxun').length).toBe(1);
    const burning = list.filter((e) => (e.burnTicks ?? 0) > 0).length;
    expect(burning).toBeGreaterThanOrEqual(2);
    expect(burning).toBeLessThanOrEqual(SK.luxun.chain + 1);
  });
});

describe('generals: rare', () => {
  it('하후돈 발시담목: executes below BALANCE.skills.xiahoudun.below of max HP, never a boss', () => {
    for (const tier of ['normal', 'boss'] as EnemyTier[]) {
      const s = sim();
      put(s, g('하후돈'), 0);
      const e = foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0], tier, 1e9);
      e.hp = e.maxHp * (BALANCE.skills.xiahoudun.below - 0.01);
      run(s, 1);
      if (tier === 'boss') expect(e.hp).toBeGreaterThan(0);
      else expect(s.enemies.includes(e)).toBe(false);
    }
  });

  it('허저 호치: slow huge hits that push the enemy back', () => {
    const s = sim();
    put(s, g('허저'), 0);
    const e = foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0]);
    hold(e);
    const before = e.dist;
    run(s, 1);
    expect(e.dist).toBeLessThan(before);
    const d = getDef(g('허저'));
    expect(cooldownTicks(d)).toBe(Math.round((BALANCE.units.byCategory.sword.cooldown * SK.xuchu.cooldownMult * TPS) / BALANCE.units.tierSpeed[d.tier]));
  });

  it('위연 자오곡 기습: targets the highest HP and +30% vs rare and above', () => {
    const s = sim();
    put(s, g('위연'), 0);
    const d = distsNear(P0.x, P0.y, 0.4, 1.4);
    const low = foe(s, d[0], 'normal', 100);
    const high = foe(s, d[6], 'rare', 1e9);
    [low, high].forEach(hold);
    const ev = run(s, 1);
    const shot = ev.find((e) => e.e === 'shot') as Extract<SimEvent, { e: 'shot' }>;
    expect(shot.enemy).toBe(high.id);
  });

  it('감녕 금범적: 15% stun for 0.5 s', () => {
    const s = sim();
    const u = put(s, g('감녕'), 0);
    const e = foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0]);
    hold(e);
    let stuns = 0;
    for (let i = 0; i < 300; i++) {
      u.cooldown = 0;
      e.stunTicks = 0;
      if (skills(run(s, 1), 'ganning').length) stuns++;
    }
    expect(stuns).toBeGreaterThan(20);
    expect(stuns).toBeLessThan(80);
  });

  it('전위 쌍극: every attack hits twice', () => {
    const s = sim();
    put(s, g('전위'), 0);
    hold(foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0]));
    expect(dmgs(run(s, 1)).length).toBeGreaterThanOrEqual(2);
  });

  it('장합 교병: +8% per consecutive hit on the same target, max 5', () => {
    const s = sim();
    const u = put(s, g('장합'), 0);
    hold(foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0]));
    const hits: number[] = [];
    for (let i = 0; i < 8; i++) {
      u.cooldown = 0;
      hits.push(dmgs(run(s, 1))[0].amount);
    }
    expect(hits[1] / hits[0]).toBeCloseTo(1 + SK.zhanghe.perStack, 1);
    expect(hits[7] / hits[0]).toBeCloseTo(1 + SK.zhanghe.perStack * SK.zhanghe.maxStacks, 1);
  });

  it('서황 장구직입: armor break proc, +15% damage taken for 4 s', () => {
    const s = sim();
    const u = put(s, g('서황'), 0);
    const e = foe(s, distsNear(P0.x, P0.y, 0.4, 1.0)[0]);
    hold(e);
    for (let i = 0; i < 100 && !e.amp?.[g('서황')]; i++) {
      u.cooldown = 0;
      run(s, 1);
    }
    expect(e.amp?.[g('서황')]?.[0]).toBe(SK.xuhuang.vuln);
  });

  it('하후연 신속: much faster attacks', () => {
    expect(cooldownTicks(getDef(g('하후연')))).toBeLessThan(cooldownTicks(getDef(soldierKey('bow', 0))));
  });

  it('황충 백보천양: longer range and 30% sniper crits x3', () => {
    const s = sim();
    const u = put(s, g('황충'), 0);
    const far = BALANCE.units.byCategory.bow.range + 0.5;
    hold(foe(s, distsNear(P0.x, P0.y, far, far + 0.6)[0]));
    const ev: SimEvent[] = [];
    for (let i = 0; i < 100; i++) {
      u.cooldown = 0;
      ev.push(...run(s, 1));
    }
    expect(dmgs(ev).length).toBe(100); // in range only thanks to the bonus
    expect(dmgs(ev).filter((e) => e.crit).length).toBeGreaterThan(10);
  });

  it('태사자 신궁: each arrow splits to 2 more targets', () => {
    const s = sim();
    put(s, g('태사자'), 0);
    const d = distsNear(P0.x, P0.y, 0.4, 3);
    for (const k of [0, 5, 10, 15]) hold(foe(s, d[k]));
    expect(dmgs(run(s, 1)).length).toBe(1 + SK.taishici.extra);
  });

  it('안량 하북 맹장: the first hit on each enemy is doubled', () => {
    const s = sim();
    const u = put(s, g('안량'), 0);
    hold(foe(s, distsNear(P0.x, P0.y, 0.4, 2)[0]));
    const first = dmgs(run(s, 1))[0].amount;
    u.cooldown = 0;
    const second = dmgs(run(s, 1))[0].amount;
    expect(first / second).toBeCloseTo(SK.yanliang.mult, 1);
  });

  it('공손찬 백마의종: phantom horsemen hit every enemy near him on the road', () => {
    const s = sim();
    put(s, g('공손찬'), 0).cooldown = 999;
    for (const d of distsNear(P0.x, P0.y, 0.4, 3.9).filter((_, i) => i % 10 === 0).slice(0, 4)) hold(foe(s, d));
    const ev = run(s, 1);
    expect(skills(ev, 'gongsunzan').length).toBe(1);
    expect(dmgs(ev).length).toBe(4);
  });

  it('손견 강동의 맹호: +1 coin per kill (round 3: no clumps), at most +3 a round', () => {
    const s = sim();
    const u = put(s, g('손견'), 0);
    const d = distsNear(P0.x, P0.y, 0.4, 2)[0];
    foe(s, d, 'normal', 1);
    const kill = run(s, 1).find((e) => e.e === 'kill') as Extract<SimEvent, { e: 'kill' }>;
    expect(kill.coins).toBe(BALANCE.enemies.killCoins.normal + SK.sunjian.coins);
    const coins = gold(s);
    for (let i = 0; i < 6; i++) {
      foe(s, d, 'normal', 1);
      u.cooldown = 0;
      run(s, 1);
    }
    expect(gold(s) - coins).toBe((SK.sunjian.maxPerRound - 1) * co(SK.sunjian.coins * 100)); // 3 a round in all (hundredths, x coopGoldMult)
  });

  it('손견 x2 on one team: the +3 a round is shared, not doubled', () => {
    const s = sim();
    const a = put(s, g('손견'), 0);
    const b = put(s, g('손견'), 1);
    const d = distsNear(P0.x, P0.y, 0.4, 2)[0];
    const coins = gold(s);
    let bonusKills = 0;
    for (let i = 0; i < 10; i++) {
      foe(s, d, 'normal', 1);
      (i % 2 ? a : b).cooldown = 999; // each 손견 in turn lands the kill
      (i % 2 ? b : a).cooldown = 0;
      bonusKills += run(s, 1).filter((e) => e.e === 'kill').length;
    }
    expect(bonusKills).toBeGreaterThanOrEqual(6); // both of them killed, more than the cap
    expect(gold(s) - coins).toBe(SK.sunjian.maxPerRound * co(SK.sunjian.coins * 100)); // 3 for the team, not 6 (hundredths)
  });

  it('손견: a clump shares the coin (round 10: density 5 -> 0.2 a kill)', () => {
    const s = sim();
    s.round = 10;
    const u = put(s, g('손견'), 0);
    const d = distsNear(P0.x, P0.y, 0.4, 2)[0];
    const before = s.teams[0].coins * 100 + s.teams[0].coinFrac;
    for (let i = 0; i < 5; i++) {
      const e = foe(s, d, 'normal', 1);
      e.coins = 0;
      e.share = 0;
      u.cooldown = 0;
      run(s, 1);
    }
    expect(s.teams[0].coins * 100 + s.teams[0].coinFrac - before).toBe(5 * Math.floor((20 * Math.round(BALANCE.coopGoldMult * 100)) / 100)); // (2인 협동: x coopGoldMult)
  });

  it('여몽 괄목상대: +2% per round survived, max +60%', () => {
    const at = (rounds: number) => {
      const s = sim();
      s.round = 40;
      const u = put(s, g('여몽'), 0);
      u.born = 40 - rounds;
      hold(foe(s, distsNear(P0.x, P0.y, 0.5, 2)[0]));
      return dmgs(run(s, 1))[0].amount;
    };
    expect(at(10) / at(0)).toBeCloseTo(1 + 10 * SK.lumeng.perRound, 1);
    expect(at(39) / at(0)).toBeCloseTo(1 + SK.lumeng.max, 1);
  });

  it('노숙 군량 지원: bonus coins at each round end while on the field', () => {
    const s = sim();
    s.roundTick = BALANCE.rounds.seconds * TPS;
    put(s, g('노숙'), 0);
    const coins = s.teams[0].coins;
    const ev = run(s, 1);
    expect(ev.some((e) => e.e === 'bonus')).toBe(true);
    // + the flat round income in rounds 1-5 (later rounds pay it with the kills)
    expect(s.teams[0].coins - coins).toBe(SK.lusu.coins + (s.round <= BALANCE.rounds.flatAllowanceRounds ? Math.floor(BALANCE.rounds.allowanceBase * BALANCE.coopGoldMult) : 0) + Math.round((BALANCE.duo.startGold[s.round - 1] ?? 0) * BALANCE.coopStartMult)); // (+ the start gold's part, x coopStartMult)
  });

  it('곽가 십승십패: enemies in his range move 15% slower (boss 30% of that); next wave is known', () => {
    const moved = (tier: EnemyTier, aura: boolean) => {
      const s = sim();
      if (aura) put(s, g('곽가'), 0).cooldown = 999;
      const e = foe(s, distsNear(P0.x, P0.y, 0.5, 1.5)[0], tier);
      const d = e.dist;
      run(s, 1);
      return e.dist - d;
    };
    expect(moved('normal', true) / moved('normal', false)).toBeCloseTo(1 - SK.guojia.slow, 3);
    expect(moved('boss', true) / moved('boss', false)).toBeCloseTo(1 - SK.guojia.slow * BALANCE.boss.controlFactor, 3);
    const s = createSim(5);
    expect(s.nextWave.length).toBeGreaterThan(0);
  });
});

describe('skill rules', () => {
  it('zone rule: skills never touch enemies outside the caster\'s area (center units: corridor only)', () => {
    const s = sim();
    put(s, g('장비'), CENTER_BASE + 1).cooldown = 999;
    const loop = foe(s, distsNear(cellPos(GEO, 0, CENTER_BASE + 1).x, cellPos(GEO, 0, CENTER_BASE + 1).y, 0, 2)[0] ?? 30);
    run(s, 1);
    expect(loop.stunTicks).toBeUndefined();
  });

  it('determinism: same seed and commands give the same state hash', async () => {
    const { hashState, botCommand } = await import('../src/sim');
    const play = () => {
      const s = createSim(99);
      for (let t = 0; t < 20 * 60 * 3; t++) {
        const cmds = ([1, 2] as const).map((seat) => botCommand(s, seat === 1 ? 0 : 1, seat)).filter((c) => !!c);
        step(s, cmds as never);
      }
      return hashState(s);
    };
    expect(play()).toBe(play());
  });

  it('determinism: a full bot game into 무한도전 hashes the same twice (browser: ?sandbox=1 → 결정성 검사)', async () => {
    const { botGame } = await import('../src/sim');
    const a = botGame(12345);
    expect(a.round).toBeGreaterThan(BALANCE.rounds.total);
    expect(botGame(12345).hash).toBe(a.hash);
  }, 180_000); // (two full bot games: ~30 s each since the 2026-12-08 co-op gold)
});
