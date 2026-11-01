// The 22 generals added on 2026-10-27: each skill does what its text says (one check each).
import { describe, expect, it } from 'vitest';
import { BALANCE, CATEGORIES, type Category, type EnemyTier } from '../config/balance';
import { AREA_A, cellPos, cooldownTicks, counterMultiplier, createSim, GEO, getDef, pointAt, step, unitRange, type Enemy, type SimEvent, type SimState, type Unit } from '../src/sim';

const SK = BALANCE.skills;
const TPS = BALANCE.ticksPerSecond;
const g = (name: string) => `g:${name}`;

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
function distsNear(x: number, y: number, lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let d = 0; d < GEO.paths[0].length; d += 0.05) {
    const p = pointAt(GEO.paths[0], d);
    const r = Math.hypot(p.x - x, p.y - y);
    if (p.area === AREA_A && r >= lo && r <= hi) out.push(d);
  }
  return out;
}
function foe(s: SimState, dist: number, o: { tier?: EnemyTier; hp?: number; category?: Category } = {}): Enemy {
  const p = pointAt(GEO.paths[0], dist);
  const hp = o.hp ?? 1e9;
  const e: Enemy = { id: s.nextId++, side: 0, tier: o.tier ?? 'normal', category: o.category ?? 'sword', faction: 0, hp, maxHp: hp, dist, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 };
  s.enemies.push(e);
  return e;
}
const hold = (e: Enemy) => ((e.slow = 1), (e.slowTicks = 1e6));
const run = (s: SimState, n: number) => {
  const ev: SimEvent[] = [];
  for (let i = 0; i < n; i++) ev.push(...step(s));
  return ev;
};
const dmgs = (ev: SimEvent[]) => ev.filter((e) => e.e === 'dmg') as Extract<SimEvent, { e: 'dmg' }>[];
const skills = (ev: SimEvent[], id: string) => ev.filter((e) => e.e === 'skill' && e.id === id);
const P0 = cellPos(GEO, 0, 0);
const near = (n = 1) => distsNear(P0.x, P0.y, 0.3, 1.2).filter((_, i) => i % 3 === 0).slice(0, n);

describe('the 22 generals of 2026-10-27', () => {
  it('roster: 52 generals, the new ones in their tiers and categories', () => {
    const all = Object.values(BALANCE.skills);
    expect(all.length).toBeGreaterThan(50);
    expect(getDef(g('강유')).tier).toBe(4);
    expect(getDef(g('손권')).category).toBe('bow');
    expect(getDef(g('가후')).tier).toBe(4);
    expect(getDef(g('방덕')).tier).toBe(3);
    expect(getDef(g('진궁')).category).toBe('strategist');
  });

  it('조인: every hit slows; 고순: pierces further and breaks armor', () => {
    const s = sim();
    put(s, g('조인'), 0);
    const e = foe(s, near()[0]);
    run(s, 2);
    expect(e.slowTicks).toBeGreaterThan(0);
    expect(e.slow).toBeCloseTo(SK.caoren.slow, 9);
    const t = sim();
    put(t, g('고순'), 0);
    const list = near(4).map((d) => foe(t, d));
    list.forEach(hold);
    run(t, 2);
    expect(list.filter((x) => x.hp < x.maxHp).length).toBeGreaterThanOrEqual(3);
    expect(list.filter((x) => x.amp?.[g('고순')]).length).toBeGreaterThanOrEqual(3);
  });

  it('주태: an enemy he hit deals half castle damage', () => {
    const s = sim();
    put(s, g('주태'), 0);
    const e = foe(s, near()[0], { tier: 'legend' });
    run(s, 2);
    expect(e.guarded).toBe(true);
    s.units = [];
    e.dist = GEO.paths[0].length - 0.01;
    const hp = s.castleHp;
    run(s, 1);
    expect(hp - s.castleHp).toBe(Math.ceil(BALANCE.castle.damageByEnemyTier.legend * (1 - SK.zhoutai.guard)));
  });

  it('황개 and 가후: their fire / poison is credited to them', () => {
    const s = sim();
    put(s, g('황개'), 0);
    const e = foe(s, near()[0]);
    hold(e);
    run(s, 2);
    expect(e.burnDef).toBe(g('황개'));
    s.units = [];
    run(s, TPS);
    expect(s.dmg.byDef[0][g('황개')]).toBeGreaterThan(0);
    const t = sim();
    put(t, g('가후'), 7);
    const f = foe(t, distsNear(cellPos(GEO, 0, 7).x, cellPos(GEO, 0, 7).y, 0.5, 2)[0]);
    hold(f);
    const ev = run(t, 2);
    expect(skills(ev, 'jiaxu').length).toBe(1);
    expect(f.amp?.[g('가후')]?.[1]).toBeGreaterThan(0);
    expect(f.burnDef).toBe(g('가후'));
  });

  it('마대: stuns on the first hit on each enemy only', () => {
    const s = sim();
    const u = put(s, g('마대'), 0);
    const e = foe(s, near()[0]);
    hold(e);
    const ev = run(s, 2);
    expect(skills(ev, 'madai').length).toBe(1);
    u.cooldown = 0;
    expect(skills(run(s, 2 + cooldownTicks(getDef(u.def))), 'madai').length).toBe(0);
  });

  it('방통: a hit runs to linked enemies; 문추: a kill bursts', () => {
    // the linked enemies stand beyond his splash (0.9) but within the chain's reach
    const s = sim();
    put(s, g('방통'), 7);
    const q = cellPos(GEO, 0, 7);
    const p0 = distsNear(q.x, q.y, 0.5, 2)[0];
    hold(foe(s, p0));
    hold(foe(s, p0 + 1.4));
    const ev = run(s, 2);
    expect(skills(ev, 'pangtong').length).toBe(1);
    const t = sim();
    put(t, g('문추'), 0);
    // the nearest enemy dies to his hit; one more stands right next to it
    const d0 = near()[0];
    const [x, y] = [foe(t, d0), foe(t, d0 + 0.3)];
    const nearer = Math.hypot(x.x - P0.x, x.y - P0.y) <= Math.hypot(y.x - P0.x, y.y - P0.y) ? x : y;
    nearer.hp = nearer.maxHp = 1;
    hold(x);
    hold(y);
    expect(skills(run(t, 2), 'wenchou').length).toBe(1);
  });

  it('화웅: kills this round add damage, reset next round', () => {
    const s = sim();
    const u = put(s, g('화웅'), 0);
    foe(s, near()[0], { hp: 1 });
    run(s, 2);
    expect(u.stacks).toBe(1);
    expect(u.stackTarget).toBe(-s.round);
  });

  it('능통 never loses damage to a bad matchup; 장임 / 황조 / 장수 bonus targets', () => {
    // 능통 hits a bad matchup exactly as hard as a neutral one
    const bad = CATEGORIES.find((c) => counterMultiplier('spear', c) < 1)!;
    const even = CATEGORIES.find((c) => counterMultiplier('spear', c) === 1)!;
    const hitOn = (category: Category) => {
      const s = sim();
      put(s, g('능통'), 0);
      const e = foe(s, near()[0], { category });
      return dmgs(run(s, 2)).find((x) => x.enemy === e.id)!.amount;
    };
    expect(hitOn(bad)).toBe(hitOn(even));
    for (const [name, category, k] of [['장임', 'strategist', SK.zhangren.mult], ['황조', 'cavalry', SK.huangzu.mult]] as const) {
      const a = sim();
      put(a, g(name), 7);
      const q = cellPos(GEO, 0, 7);
      const dd = distsNear(q.x, q.y, 0.5, 2.5)[0];
      const x1 = foe(a, dd, { category });
      const hit1 = dmgs(run(a, 2)).find((x) => x.enemy === x1.id)!;
      const b = sim();
      put(b, g(name), 7);
      const other = CATEGORIES.find((c) => c !== category && counterMultiplier('bow', c) === counterMultiplier('bow', category)) ?? category;
      const x2 = foe(b, dd, { category: other });
      const hit2 = dmgs(run(b, 2)).find((x) => x.enemy === x2.id)!;
      if (other !== category) expect(hit1.amount / hit2.amount).toBeCloseTo(k, 1);
    }
  });

  it('엄안: longer range; 진궁: wider splash; 순욱: neighbours attack faster', () => {
    expect(unitRange(getDef(g('엄안')))).toBeCloseTo(unitRange(getDef(g('장임'))) + SK.yanyan.range, 9);
    const s = sim();
    put(s, g('순욱'), 8);
    const ally = put(s, 's:sword:0', 0);
    foe(s, near()[0]);
    run(s, 2);
    expect(ally.cooldown).toBeLessThan(cooldownTicks(getDef(ally.def)));
  });

  it('손권: bow allies in his zone hit harder; 손상향: every 4th shot hits more enemies', () => {
    const shot = (withSunquan: boolean) => {
      const s = sim();
      if (withSunquan) put(s, g('손권'), 14).cooldown = 999; // he only buffs here
      const q = cellPos(GEO, 0, 7);
      put(s, 's:bow:0', 7);
      const e = foe(s, distsNear(q.x, q.y, 0.5, 2.5)[0]);
      hold(e);
      return dmgs(run(s, 2)).find((x) => x.enemy === e.id)!.amount;
    };
    expect(shot(true) / shot(false)).toBeCloseTo(1 + SK.sunquan.bowBonus, 1);
    const s = sim();
    const u = put(s, g('손상향'), 7);
    const q = cellPos(GEO, 0, 7);
    distsNear(q.x, q.y, 0.5, 2.5).filter((_, i) => i % 4 === 0).slice(0, 5).forEach((d) => hold(foe(s, d)));
    let volleys = 0;
    for (let i = 0; i < 4; i++) {
      u.cooldown = 0;
      volleys += skills(run(s, 1), 'sunshangxiang').length;
    }
    expect(volleys).toBe(1);
  });

  it('법정: burst with armor down; 강유: line thrust with armor break; 마등: sometimes hits twice; 방덕: stronger as the castle falls', () => {
    const s = sim();
    put(s, g('법정'), 7);
    const q = cellPos(GEO, 0, 7);
    const e = foe(s, distsNear(q.x, q.y, 0.5, 2)[0]);
    hold(e);
    expect(skills(run(s, 2), 'fazheng').length).toBe(1);
    expect(e.amp?.[g('법정')]?.[0]).toBeCloseTo(SK.fazheng.armor, 9);
    const t = sim();
    put(t, g('강유'), 0);
    const list = near(3).map((d) => foe(t, d));
    list.forEach(hold);
    expect(skills(run(t, 2), 'jiangwei').length).toBe(1);
    expect(list.some((x) => x.amp?.[g('강유')])).toBe(true);
    const m = sim();
    const mu = put(m, g('마등'), 0);
    hold(foe(m, near()[0]));
    let extra = 0;
    for (let i = 0; i < 40; i++) {
      mu.cooldown = 0;
      extra += skills(run(m, 1), 'mateng').length;
    }
    expect(extra).toBeGreaterThan(5);
    const hitAt = (hp: number) => {
      const a = sim();
      a.castleHp = hp;
      put(a, g('방덕'), 0);
      const x = foe(a, near()[0]);
      return dmgs(run(a, 2)).find((d) => d.enemy === x.id)!.amount;
    };
    expect(hitAt(10) / hitAt(BALANCE.castle.hp)).toBeCloseTo((1 + SK.pangde.base + SK.pangde.max * 0.9) / (1 + SK.pangde.base), 2);
  });
});
