// 항우 (ancient, spear, 군웅; 2026-10-28): 역발산기개세 = every hit sweeps ALL enemies in his range in the cone toward the
// target (a spear's pierce is 2); 파부침주 = +lowCastle x (1 - castle HP share). In the draw / merge / boss reward pools
// (GENERALS_BY_TIER) and the 군웅 kingdom.
import { describe, expect, it } from 'vitest';
import { BALANCE, GENERALS } from '../config/balance';
import { cellPos, createSim, GEO, GENERALS_BY_TIER, getDef, kingdomCount, pointAt, step, unitRange, type Enemy, type SimEvent, type SimState } from '../src/sim';

const SK = BALANCE.skills.xiangyu;

/** 항우 (or another spear) by the road on team 1's cell 7, enemies placed along the road around his nearest point. */
function arena(def: string, offsets: number[], castleShare = 1) {
  const s: SimState = createSim(3);
  s.phase = 'running';
  s.round = 3;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  s.castleHp = Math.round(BALANCE.castle.hp * castleShare);
  const u = { id: s.nextId++, team: 1, def, cell: 7, slot: -1, cooldown: 0, skillCd: 1e9, born: 0 };
  s.units.push(u);
  const q = cellPos(GEO, 1, 7);
  let d = 0;
  for (let t = 0, best = 1e9; t < GEO.paths[1].length; t += 0.02) {
    const p = pointAt(GEO.paths[1], t);
    const r = Math.hypot(p.x - q.x, p.y - q.y);
    if (r < best) [best, d] = [r, t];
  }
  const es: Enemy[] = offsets.map((o) => {
    const p = pointAt(GEO.paths[1], d + o);
    return { id: s.nextId++, side: 1, tier: 'normal', category: 'sword', faction: 0, hp: 1e9, maxHp: 1e9, dist: d + o, x: p.x, y: p.y, area: p.area, slowTicks: 1e6, slow: 1 };
  });
  s.enemies.push(...es);
  return { s, u, es, q };
}

/** The first attack's damage events. */
function firstAttack(s: SimState, unit: number): Extract<SimEvent, { e: 'dmg' }>[] {
  for (let i = 0; i < 100; i++) {
    const ev = step(s);
    s.castleHp = Math.max(1, s.castleHp); // (nothing leaks: the enemies are held)
    if (ev.some((x) => x.e === 'shot' && x.unit === unit)) return ev.filter((x): x is Extract<SimEvent, { e: 'dmg' }> => x.e === 'dmg');
  }
  return [];
}

describe('항우', () => {
  it('ancient spear of 군웅: 12 ancients, in the draw / merge / boss reward pool, counts for the 군웅 synergy', () => {
    expect(GENERALS.ancient.length).toBe(12); // (3 more 2026-11-14)
    const d = getDef('g:항우');
    expect([d.tier, d.category, d.faction, d.skill]).toEqual([5, 'spear', '군웅', 'xiangyu']);
    expect(GENERALS_BY_TIER[5].map((x) => x.skill)).toContain('xiangyu');
    expect(BALANCE.draw.tierWeights[5]).toBe(0.5); // tier odds unchanged
    const s = createSim(1);
    s.units.push({ id: s.nextId++, team: 0, def: 'g:항우', cell: 3, slot: -1, cooldown: 0, born: 0 });
    expect(kingdomCount(s, 0, '군웅')).toBe(1);
  });

  it('역발산기개세: one hit cuts every enemy of the cone in his range (a plain spear: 2 at most)', () => {
    const near = [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5]; // six enemies on the road beside him, all within his range
    const xy = arena('g:항우', near);
    for (const e of xy.es) expect(Math.hypot(e.x - xy.q.x, e.y - xy.q.y)).toBeLessThanOrEqual(unitRange(getDef('g:항우')));
    const hitXy = new Set(firstAttack(xy.s, xy.u.id).map((x) => x.enemy));
    expect(hitXy.size).toBeGreaterThan(2);
    const sp = arena('s:spear:2', near);
    const hitSp = new Set(firstAttack(sp.s, sp.u.id).map((x) => x.enemy));
    expect(hitSp.size).toBeLessThanOrEqual(BALANCE.units.byCategory.spear.pierce!);
    // an enemy far outside his range is never hit
    const far = arena('g:항우', [0, 4]);
    expect(firstAttack(far.s, far.u.id).map((x) => x.enemy)).not.toContain(far.es[1].id);
  });

  it('파부침주: x(1 + lowCastle x (1 - castle share)): full castle +0, half +lowCastle/2, near empty about +lowCastle', () => {
    const dmgAt = (share: number) => {
      const a = arena('g:항우', [0], share);
      const hp = a.es[0].hp;
      firstAttack(a.s, a.u.id);
      return hp - a.es[0].hp;
    };
    const full = dmgAt(1);
    expect(dmgAt(0.5) / full).toBeCloseTo(1 + SK.lowCastle * 0.5, 4);
    expect(dmgAt(0.01) / full).toBeCloseTo(1 + SK.lowCastle * 0.99, 4);
  });
});
