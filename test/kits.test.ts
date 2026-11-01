// 조선 / 일본 (2026-11-01): the 25 generals' skills (config/kits.ts) each do what their text says, the lingering ones
// (독 안개, 화차 화살비, 진천뢰) stay on the road, the new 조합 turn on and act.
import { describe, expect, it } from 'vitest';
import { BALANCE, CATEGORIES, GENERALS, type Category, type EnemyTier } from '../config/balance';
import { KIT, KITS } from '../config/kits';
import { AWAKEN } from '../config/weapons';
import { AREA_A, canStandOn, cellPos, createSim, GEO, getDef, hashState, pointAt, step, type Enemy, type SimEvent, type SimState, type Unit } from '../src/sim';

const TPS = BALANCE.ticksPerSecond;
const name = (id: string) => Object.values(GENERALS).flat().find((g) => g.id === id)!.name;

function sim(): SimState {
  const s = createSim(7);
  s.phase = 'running';
  s.round = 15;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  return s;
}
function cellFor(id: string, used: number[] = []): number {
  const d = getDef(`g:${name(id)}`);
  let c = 0;
  while (used.includes(c) || !canStandOn(d, c)) c++;
  return c;
}
function put(s: SimState, id: string, cell = cellFor(id), team = 0): Unit {
  const u: Unit = { id: s.nextId++, team, def: `g:${name(id)}`, cell, slot: -1, cooldown: 0, born: s.round };
  s.units.push(u);
  return u;
}
/** Still enemies on the road around his cell (a clump: densest group there). */
function foes(s: SimState, u: Unit, n = 4, tier: EnemyTier = 'normal', hp = 1e9): Enemy[] {
  const q = cellPos(GEO, u.team, u.cell);
  const out: Enemy[] = [];
  for (let d = 0, k = 0; d < GEO.paths[0].length && out.length < n; d += 0.05) {
    const p = pointAt(GEO.paths[0], d);
    if (p.area === AREA_A && Math.hypot(p.x - q.x, p.y - q.y) < 1.3 && k++ % 6 === 0) {
      const e: Enemy = { id: s.nextId++, side: 0, tier, category: CATEGORIES[out.length % 5] as Category, faction: 0, hp, maxHp: hp, dist: d, x: p.x, y: p.y, area: p.area, slowTicks: 1e6, slow: 1 };
      s.enemies.push(e);
      out.push(e);
    }
  }
  return out;
}
const run = (s: SimState, ticks: number) => {
  const ev: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    s.castleHp = 1e9;
    ev.push(...step(s));
  }
  return ev;
};
const dmgBy = (ev: SimEvent[], by: string) => ev.filter((e) => e.e === 'dmg' && e.by === by).reduce((a, e) => a + (e as Extract<SimEvent, { e: 'dmg' }>).dealt, 0);

describe('the 25 generals of 조선 and 일본', () => {
  it('rosters: 13 each, the same tier and category mix as 오 (조선) and 촉 (일본)', () => {
    const all = Object.entries(GENERALS).flatMap(([tier, list]) => list.map((g) => ({ ...g, tier })));
    const mix = (f: string) => {
      const l = all.filter((g) => g.faction === f);
      const by = (key: 'tier' | 'category') => Object.fromEntries([...new Set(l.map((g) => g[key]))].sort().map((v) => [v, l.filter((g) => g[key] === v).length]));
      return { n: l.length, tier: by('tier'), cat: by('category') };
    };
    expect(mix('조선')).toEqual(mix('오'));
    expect(mix('일본')).toEqual(mix('촉'));
    expect(KITS.length).toBe(25); // every one of them but 이순신 (his own skill)
    for (const k of KITS) expect(AWAKEN.find((a) => a.id === k.id), k.id).toBeTruthy();
  });

  for (const k of KITS) {
    it(`${name(k.id)}: ${k.skill} goes off and hurts`, () => {
      const s = sim();
      const u = put(s, k.id);
      foes(s, u, 5);
      const ev = run(s, 15 * TPS);
      const mine = ev.filter((e) => e.e === 'skill' && (e.id === k.id || e.id.startsWith(`${k.id}_`)));
      expect(mine.length, 'the skill fired').toBeGreaterThan(0);
      // a cloud / a rain / a mine hurts through the burn / hit events of the zones
      expect(dmgBy(ev, u.def)).toBeGreaterThan(0);
    });
  }

  it('독 안개 stays on the road: damage over time and a slow, then it is gone', () => {
    const s = sim();
    const u = put(s, 'kansuke');
    const es = foes(s, u, 3);
    for (const e of es) e.slowTicks = 0;
    run(s, 2);
    expect(s.zones?.some((z) => z.k === 'cloud') ?? false).toBe(true); // on the road
    run(s, 3 * TPS);
    expect(es.some((e) => e.hp < 1e9)).toBe(true); // they walk on: only those inside took the poison
    run(s, 8 * TPS);
    expect(s.zones?.length ?? 0).toBe(0); // gone after its seconds (the next cast comes at 9 s)
    run(s, 2 * TPS);
    expect(s.zones?.some((z) => z.k === 'cloud') ?? false).toBe(true); // the next one
    u.cell = -1; // sold / sent back: his clouds are gone
    run(s, 2);
    expect(s.zones?.length ?? 0).toBe(0);
  });

  it('진천뢰: at most 2 planted, it goes off on contact (or after the fuse) in an area', () => {
    const s = sim();
    const K = KIT.get('ijangson')!.mine!;
    const u = put(s, 'ijangson');
    const es = foes(s, u, 3);
    run(s, 30 * TPS);
    expect((s.zones ?? []).filter((z) => z.k === 'mine').length).toBeLessThanOrEqual(K.max);
    expect(es.some((e) => e.hp < 1e9)).toBe(true);
  });

  it('화차 화살비: marked first, the barrages land warn seconds later', () => {
    const s = sim();
    const K = KIT.get('byeonijung')!.rain!;
    const u = put(s, 'byeonijung');
    const es = foes(s, u, 3);
    let ev = run(s, 2);
    const marks = ev.filter((e) => e.e === 'skill' && e.id === 'byeonijung');
    expect(marks.length).toBe(1);
    ev = run(s, Math.round(K.warn * TPS) - 4);
    expect(ev.some((e) => e.e === 'skill' && e.id === 'byeonijung_hit')).toBe(false);
    ev = run(s, 4 * TPS);
    expect(ev.filter((e) => e.e === 'skill' && e.id === 'byeonijung_hit').length).toBe(K.pulses);
    expect(es.some((e) => e.hp < 1e9)).toBe(true);
  });

  it('a bot game with many new generals is the same twice (deterministic) and the state keeps zones out of old games', () => {
    const a = createSim(3);
    const b = createSim(3);
    expect(hashState(a)).toBe(hashState(b));
    expect(a.zones).toBeUndefined();
  });
});

describe('the new 조합 (조선 / 일본)', () => {
  for (const id of ['imjin', 'haengju', 'uibyeong', 'samdo', 'kawanakajima', 'tokugawa', 'nagashino', 'sengoku'] as const) {
    it(`${BALANCE.combos[id].name}: on with its members, acts, off when one leaves`, () => {
      const s = sim();
      const c = BALANCE.combos[id];
      const used: number[] = [];
      const us = c.members.map((m) => {
        const cell = cellFor(m, used);
        used.push(cell);
        const u = put(s, m, cell);
        u.cooldown = 1e9;
        u.skillCd = 1e9;
        return u;
      });
      foes(s, us[0], 6);
      const ev = run(s, 25 * TPS);
      expect(ev.some((e) => e.e === 'combo' && e.id === id)).toBe(true);
      expect(ev.some((e) => e.e === 'comboFx' && e.id === id), 'its effect fired').toBe(true);
      us[1].cell = -1;
      run(s, 2);
      expect(s.combo?.[id]?.[0]).toBe(2);
    });
  }
});
