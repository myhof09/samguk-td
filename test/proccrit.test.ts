// The proc-crit generals (손책 소패왕 45% x3.5, 황충 백보천양 85% x3): ONE roll per attack - the skill's chance (x 오
// synergy) plus every crit bonus (군웅 synergy, 강동의 호랑이, 군웅할거 ...), at most 100%; a hit deals the skill's
// multiplier, never a separate x2. Other units keep the x2 crit roll; non-crit procs get no crit bonus.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BALANCE } from '../config/balance';
import { cellPos, createSim, GEO, pointAt, procCritChance, procCritParts, step, synergy, type Enemy, type SimState } from '../src/sim';

const SK = BALANCE.skills;
const put = (s: SimState, def: string, cell: number, team = 0) => {
  const u = { id: s.nextId++, team, def: def.includes(':') ? def : `g:${def}`, cell, slot: -1, cooldown: 1e9, skillCd: 1e9, born: 0 };
  s.units.push(u);
  return u;
};

describe('proc-crit chance', () => {
  it('손책 alone 45%; + 군웅할거 20% added; 황충 85% + 20% caps at 100%', () => {
    const s = createSim(1);
    const sc = put(s, '손책', 1);
    const hz = put(s, '황충', 2);
    expect(procCritChance(s, sc)).toBeCloseTo(SK.sunce.chance, 9);
    s.realm = [0, 0, 0, 1]; // 군웅할거 on
    expect(procCritChance(s, sc)).toBeCloseTo(SK.sunce.chance + BALANCE.realm.crit, 9);
    expect(procCritChance(s, hz)).toBe(1);
    const p = procCritParts(s, sc);
    expect(p.base).toBe(SK.sunce.chance);
    expect(p.bonus).toEqual([{ what: '군웅할거', v: BALANCE.realm.crit }]);
  });

  it('the 오 synergy multiplies the skill chance; the 군웅 synergy is added', () => {
    const s = createSim(2);
    const sc = put(s, '손책', 1);
    for (const [n, c] of [['손견', 3], ['손권', 4], ['육손', 5]] as const) put(s, n, c); // 오 4
    for (const [n, c] of [['화웅', 6], ['고순', 7], ['장수', 8]] as const) put(s, n, c); // 군웅 3
    const syn = synergy(s);
    expect(syn.skill).toBeGreaterThan(0);
    expect(syn.crit).toBeCloseTo(3 * BALANCE.synergy.perGeneral, 9);
    expect(procCritChance(s, sc)).toBeCloseTo(SK.sunce.chance * (1 + syn.skill) + syn.crit, 9);
  });
});

describe('one roll, the skill multiplier', () => {
  // (no 무기 각성 mid-test: its attack bonus would change the measured hit ratio)
  const chance = { ...BALANCE.awaken.chance };
  beforeAll(() => {
    for (const k of Object.keys(BALANCE.awaken.chance)) BALANCE.awaken.chance[k] = 0;
  });
  afterAll(() => Object.assign(BALANCE.awaken.chance, chance));
  // 손책 archers by the road shoot one tough enemy held in place, with 강동의 호랑이 and a 군웅 synergy on
  const run = (shooter: string) => {
    const s = createSim(5);
    s.phase = 'running';
    s.round = 3;
    s.roundTick = 400;
    s.wave = [];
    s.nextWave = [];
    put(s, '손견', 30, 1);
    put(s, '손권', 32, 1);
    for (const [n, c] of [['화웅', 30], ['고순', 31], ['장수', 32]] as const) put(s, n, c, 0);
    const shooters = [6, 7, 8, 13, 14].map((cell) => ({ ...put(s, shooter, cell, 1), cooldown: 0 }));
    s.units = s.units.filter((u) => !shooters.some((x) => x.id === u.id)).concat(shooters);
    const q = cellPos(GEO, 1, 7);
    let d = 0;
    for (let t = 0, best = 1e9; t < GEO.paths[1].length; t += 0.05) {
      const p = pointAt(GEO.paths[1], t);
      const r = Math.hypot(p.x - q.x, p.y - q.y);
      if (r < best) [best, d] = [r, t];
    }
    const p = pointAt(GEO.paths[1], d);
    const e: Enemy = { id: s.nextId++, side: 1, tier: 'normal', category: 'sword', faction: 0, hp: 1e15, maxHp: 1e15, dist: d, x: p.x, y: p.y, area: p.area, slowTicks: 1e9, slow: 1 };
    s.enemies.push(e);
    const ids = new Set(shooters.map((u) => u.id));
    let shots = 0;
    const crit: number[] = [];
    const plain: number[] = [];
    let chance = 0;
    for (let i = 0; i < 12000; i++) {
      s.wave = [];
      s.enemies = s.enemies.filter((x) => x === e);
      s.castleHp = BALANCE.castle.hp;
      const ev = step(s);
      chance = procCritChance(s, shooters[0]);
      for (const x of ev) {
        if (x.e === 'shot' && ids.has(x.unit)) shots++;
        if (x.e === 'dmg' && x.enemy === e.id) (x.crit ? crit : plain).push(x.amount);
      }
    }
    return { rate: crit.length / shots, chance, ratio: [Math.min(...crit) / Math.max(...plain), Math.max(...crit) / Math.min(...plain)] };
  };

  it('손책: crit rate = 45% x 오 + 3% 군웅 + 5% 호랑이 in one roll; every crit x3.5 (no x2)', () => {
    const r = run('g:손책');
    expect(r.chance).toBeGreaterThan(SK.sunce.chance + 0.08 - 1e-9);
    expect(r.rate).toBeCloseTo(r.chance, 1.6);
    expect(r.ratio[0]).toBeCloseTo(SK.sunce.mult, 3);
    expect(r.ratio[1]).toBeCloseTo(SK.sunce.mult, 3);
  });

  it('a soldier keeps the x2 crit roll (군웅 3 x perGeneral)', () => {
    const r = run('s:bow:2');
    expect(r.rate).toBeCloseTo(3 * BALANCE.synergy.perGeneral, 1.6);
    expect(r.ratio[0]).toBeCloseTo(BALANCE.synergy.critMult, 3);
  });
});
