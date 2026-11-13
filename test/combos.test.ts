// 조합 (BALANCE.combos): every member on ONE player's field -> on (not when split over two players), off when one
// leaves; the timers fire one period after it turns on; a few effects checked directly (4대 도독 주유, 종친 조인 root
// with bosses 0.5 s, 하후돈 execute 12%, 위의 모사 walking back with bosses immune, 강동의 충신 castle damage, 하비성 +25%).
import { describe, expect, it } from 'vitest';
import { BALANCE, GENERALS, type EnemyTier } from '../config/balance';
import { AREA_A, cellPos, comboOn, combosOf, createSim, GEO, pointAt, step, type Enemy, type SimEvent, type SimState, type Unit } from '../src/sim';

const CB = BALANCE.combos;
const NAME = Object.fromEntries(Object.values(GENERALS).flat().map((g) => [g.id, g.name]));

function sim(): SimState {
  const s = createSim(7);
  s.phase = 'running';
  s.round = 3;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  return s;
}
function put(s: SimState, id: string, cell: number, team = 0, idle = true): Unit {
  const u: Unit = { id: s.nextId++, team, def: `g:${NAME[id]}`, cell, slot: -1, cooldown: idle ? 1e9 : 0, born: s.round, ...(idle ? { skillCd: 1e9 } : {}) };
  s.units.push(u);
  return u;
}
function foe(s: SimState, dist: number, tier: EnemyTier = 'normal', hp = 1e9): Enemy {
  const p = pointAt(GEO.paths[0], dist);
  const e: Enemy = { id: s.nextId++, side: 0, tier, category: 'sword', faction: 0, hp, maxHp: hp, dist, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0 };
  s.enemies.push(e);
  return e;
}
function run(s: SimState, ticks: number): SimEvent[] {
  const ev: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) ev.push(...step(s));
  return ev;
}
/** A distance on path 0 in loop A near cell 0 (in everyone's range there). */
function near(): number {
  const P0 = cellPos(GEO, 0, 0);
  const path = GEO.paths[0];
  for (let d = 0; d < path.length; d += 0.05) {
    const p = pointAt(path, d);
    if (p.area === AREA_A && Math.hypot(p.x - P0.x, p.y - P0.y) < 1.2) return d;
  }
  return 0;
}

describe('조합', () => {
  it('38 combinations: 12 of four members, 26 of three; every member a real general; a general can be in several', () => {
    expect(Object.keys(CB).length).toBe(38); // (19 more 2026-11-14)
    expect(Object.values(CB).filter((c) => c.members.length === 4).length).toBe(12);
    for (const c of Object.values(CB)) for (const m of c.members) expect(NAME[m]).toBeTruthy();
    expect(combosOf('zhouyu')).toEqual(['dudu']);
    expect(combosOf('guanyu')).toEqual([]);
  });

  it('2026-11-14: every general in 1 or 2 조합 / events, 7 of them per kingdom', () => {
    const B = BALANCE as unknown as Record<string, { generals: string[] }>;
    const groups: [string, string[]][] = [
      ['촉', B.oath.generals], ['위', B.guard.generals], ['오', B.tiger.generals], ['촉', B.five.generals],
      ...Object.values(CB).map((c) => [c.kingdom, [...c.members]] as [string, string[]]),
    ];
    const n = (id: string) => groups.filter(([, m]) => m.includes(id)).length;
    for (const g of Object.values(GENERALS).flat()) expect([1, 2], g.name).toContain(n(g.id));
    for (const k of BALANCE.realm.kingdoms) expect(groups.filter(([kk]) => kk === k).length, k).toBe(7);
  });

  for (const [id, c] of Object.entries(CB)) {
    it(`${c.name}: on with all ${c.members.length} on one field, not split over two players, off when one leaves`, () => {
      const s = sim();
      const us = c.members.map((m, i) => put(s, m, 10 + i, i === 0 ? 1 : 0)); // the first one on the other field
      run(s, 1);
      expect(comboOn(s, 0, id as never) || comboOn(s, 1, id as never)).toBe(false);
      us[0].team = 0;
      let ev = run(s, 1);
      expect(ev.filter((e) => e.e === 'combo')).toEqual([{ e: 'combo', id, team: 0, first: true }]);
      us[1].cell = -1;
      run(s, 1);
      expect(comboOn(s, 0, id as never)).toBe(false);
      us[1].cell = 20;
      ev = run(s, 1);
      expect(ev.filter((e) => e.e === 'combo')).toEqual([{ e: 'combo', id, team: 0, first: false }]);
    });
  }

  it('4대 도독 주유: a fire whirlwind 12 s after it turns on (his own damage on the road stretch)', () => {
    const s = sim();
    for (const [i, m] of CB.dudu.members.entries()) put(s, m, i, 0, m !== 'zhouyu');
    const z = s.units.find((u) => u.def === `g:${NAME.zhouyu}`)!;
    z.cooldown = 1e9; // no basic attack: only the combo's fire
    z.skillCd = 1e9;
    const e = foe(s, near());
    e.slowTicks = 1e6;
    e.slow = 1;
    let ev = run(s, CB.dudu.zhouyu.every * 20 - 1);
    expect(ev.some((x) => x.e === 'comboFx' && x.kind === 'zhouyu')).toBe(false);
    ev = run(s, 2);
    expect(ev.some((x) => x.e === 'comboFx' && x.id === 'dudu' && x.kind === 'zhouyu')).toBe(true);
    expect(e.hp).toBeLessThan(1e9);
  });

  it('종친 조인: the 팔괘 seal roots everyone on it (seconds), a boss shorter (bossSeconds); 하후돈 executes lower', () => {
    const s = sim();
    for (const [i, m] of CB.zongqin.members.entries()) put(s, m, m === 'caoren' ? 0 : i + 4);
    const a = foe(s, near());
    const boss = foe(s, near() + 0.2, 'boss');
    for (const e of [a, boss]) ((e.slow = 1), (e.slowTicks = 1e6)); // standing on the seal's spot
    run(s, 1);
    expect(comboOn(s, 0, 'zongqin')).toBe(true);
    const ev = run(s, CB.zongqin.caoren.every * 20);
    expect(ev.some((x) => x.e === 'comboFx' && x.kind === 'caoren')).toBe(true);
    // right after the seal: the normal one has ~seconds left, the boss at most bossSeconds
    expect(a.stunTicks ?? 0).toBeGreaterThan(CB.zongqin.caoren.bossSeconds * 20);
    expect(boss.stunTicks ?? 0).toBeLessThanOrEqual(CB.zongqin.caoren.bossSeconds * 20);
    // 하후돈: an enemy at 11% HP goes down to his hit (9% before)
    const t = sim();
    for (const [i, m] of CB.zongqin.members.entries()) put(t, m, m === 'xiahoudun' ? 0 : i + 4, 0, m !== 'xiahoudun');
    const low = foe(t, near(), 'normal', 1e7);
    low.hp = 1e7 * 0.11;
    low.slowTicks = 1e6;
    low.slow = 1;
    run(t, 60);
    expect(low.hp).toBeLessThanOrEqual(0);
  });

  it('위의 모사: the densest group walks backward 1.5 s, a boss does not', () => {
    const s = sim();
    for (const [i, m] of CB.weimou.members.entries()) put(s, m, i);
    const d = near() + 1;
    const a = foe(s, d);
    const boss = foe(s, d + 0.1, 'boss');
    run(s, CB.weimou.every * 20);
    const da = a.dist;
    const db = boss.dist;
    run(s, 10);
    expect(a.dist).toBeLessThan(da); // walking back
    expect(boss.dist).toBeGreaterThan(db);
  });

  it('강동의 충신: an enemy one of the three hit costs the castle 25% less (rounded up)', () => {
    const s = sim();
    for (const [i, m] of CB.zhongchen.members.entries()) put(s, m, i, 0, m !== 'taishici');
    const path = GEO.paths[0];
    const e = foe(s, near(), 'legend', 1e12);
    run(s, 40);
    expect(e.loyal).toBe(true);
    e.dist = path.length - 0.01;
    const hp0 = s.castleHp;
    run(s, 1);
    expect(hp0 - s.castleHp).toBe(Math.ceil(BALANCE.castle.damageByEnemyTier.legend * (1 - CB.zhongchen.leak)));
  });

  it('하비성의 맹세: enemies in 여포 range take +25% for 3 s', () => {
    const s = sim();
    for (const [i, m] of CB.xiapi.members.entries()) put(s, m, i);
    const e = foe(s, near());
    e.slowTicks = 1e6;
    e.slow = 1;
    run(s, CB.xiapi.every * 20 + 1);
    const amp = Object.values(e.amp ?? {});
    expect(amp.map((x) => x[0])).toEqual([CB.xiapi.vuln]); // (from 여포: one source)
    expect(amp[0][1]).toBeGreaterThan(50);
  });
});
