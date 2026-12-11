// 증강 개인: big shapes (src/sim/aug/big.ts), 삼고초려 (quest.ts), 공성계 / 역린 / 팔진도 (odd.ts).
import { describe, expect, it } from 'vitest';
import { AUG } from '../config/augment';
import { augCommand, augLeak, augTick } from '../src/sim/aug';
import { BIG } from '../src/sim/aug/big';
import { pointAt } from '../src/sim/map';
import { createSim, geoOf, hashState, step, type Enemy, type SimEvent, type SimState } from '../src/sim/sim';

/** A running augment game with the general placed, no volleys (cd huge) unless `shoot`. */
function game(st: Record<string, number>, sn: Record<string, number> = {}, shoot = false): SimState {
  const s = createSim(7, 'solo', false, false, true);
  augCommand(s, { t: 'augGen', gen: '황충' } as never, []);
  const ag = s.ag!;
  ag.st = { ...st };
  ag.sn = { ...sn };
  ag.cd = shoot ? 0 : 1e9;
  s.phase = 'running';
  s.round = 30;
  return s;
}

function foe(s: SimState, dist: number, o: Partial<Enemy> = {}): Enemy {
  const p = pointAt(geoOf(s).paths[0], dist);
  const e = { id: s.nextId++, side: 0, tier: 'normal', category: 'sword', faction: 0, hp: 1e9, maxHp: 1e9, dist, x: p.x, y: p.y, area: 0, slowTicks: 0, slow: 0, ...o } as Enemy;
  s.enemies.push(e);
  return e;
}

/** Run the augment engine alone for n ticks (enemies stand still); every event. */
function run(s: SimState, n: number): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    const ev: SimEvent[] = [];
    augTick(s, ev);
    s.tick++;
    all.push(...ev);
  }
  return all;
}

const lost = (es: Enemy[]) => es.reduce((a, e) => a + (e.maxHp - e.hp), 0);
const fx = (ev: SimEvent[], k: string) => ev.filter((x) => x.e === 'augFx' && (x as { k: string }).k === k).length;
const line = (s: SimState, from: number, n: number, gap = 0.7) => Array.from({ length: n }, (_, i) => foe(s, from + i * gap));

describe('big shapes', () => {
  const timed: [string, number][] = [
    ['beam', 6],
    ['railgun', 5],
    ['meteor', 6],
    ['dragon', 8],
    ['tornado', 8],
    ['pillar', 5],
    ['chakram', 4],
    ['quake', 8],
  ];
  for (const [id, n] of timed)
    it(`${id}: strikes on its clock (not before ${BIG.first} s), deals damage`, () => {
      const s = game({ [id]: 2 }, { [id]: n });
      const es = [...line(s, 30, 8), ...line(s, 50, 6)];
      run(s, 19);
      expect(lost(es)).toBe(0);
      const ev = run(s, 20 * (n + 4));
      expect(lost(es)).toBeGreaterThan(0);
      // a second strike n s later
      const z = ev.filter((x) => x.e === 'augZone' && x.k === id).length + fx(ev, 'pillar');
      if (id !== 'pillar') expect(z).toBeGreaterThanOrEqual(2);
      else expect(fx(ev, 'pillar')).toBeGreaterThanOrEqual(2);
    });

  it('beam + split 2 = 3 rays each act; more damage than one', () => {
    const one = game({ beam: 2 }, { beam: 6 });
    const three = game({ beam: 2, split: 2 }, { beam: 6 });
    const a = line(one, 20, 12, 1.5);
    const b = line(three, 20, 12, 1.5);
    run(one, 21);
    run(three, 21);
    const e1 = run(one, 2);
    const e3 = run(three, 2);
    expect(fx(e3, 'beam')).toBe(3 * fx(e1, 'beam'));
    run(one, 60);
    run(three, 60);
    expect(lost(b)).toBeGreaterThan(lost(a));
  });

  it('railgun: pierces everything on the line; pierce makes it jump to a new line', () => {
    const s = game({ railgun: 2 }, { railgun: 5 });
    const row = line(s, 6, 6, 0.5); // the straight stretch x 0.5 -> 8.5 at y 0.5
    run(s, 20 + 21);
    expect(row.every((e) => e.hp < e.maxHp)).toBe(true);
    const j = game({ railgun: 2, pierce: 2 }, { railgun: 5 });
    line(j, 6, 6, 0.5);
    const off = foe(j, 16, { hp: 2e9, maxHp: 2e9 }); // down the right side, off the first line
    const off2 = foe(j, 22); // the bottom side (a second jump)
    const ev = run(j, 41);
    expect(fx(ev, 'railgun')).toBe(3);
    expect(off.hp).toBeLessThan(off.maxHp);
    expect(off2.hp).toBeLessThan(off2.maxHp);
  });

  it('meteor: count grows with the field, one merged hit per enemy per fall', () => {
    const s = game({ meteor: 2 }, { meteor: 6 });
    line(s, 5, 30, 1.2);
    const ev = run(s, 40);
    const warn = fx(ev, 'meteorWarn');
    expect(warn).toBe(Math.min(BIG.meteor.max, 1 + Math.floor(30 / BIG.meteor.per)));
    const hits = ev.filter((x) => x.e === 'dmg');
    expect(new Set(hits.map((h) => (h as { enemy: number }).enemy)).size).toBe(hits.length);
  });

  it('tornado pulls normal enemies back toward it, not bosses', () => {
    const s = game({ tornado: 1 }, { tornado: 8 });
    const c = foe(s, 30);
    foe(s, 30.2);
    const n = foe(s, 31.5);
    const boss = foe(s, 31.4, { tier: 'boss' });
    run(s, 20 + 40);
    expect(n.dist).toBeLessThan(31.5);
    expect(n.dist).toBeGreaterThanOrEqual(c.dist);
    expect(boss.dist).toBe(31.4);
  });

  it('quake stuns normal enemies, not bosses', () => {
    const s = game({ quake: 1 }, { quake: 8 });
    const n = foe(s, 40);
    const b = foe(s, 41, { tier: 'boss' });
    run(s, 40);
    expect(n.stunTicks ?? 0).toBeGreaterThan(0);
    expect(b.stunTicks ?? 0).toBe(0);
  });

  it('orbs circle the castle, re-hit one enemy at most once a second per orb', () => {
    const s = game({ orbs: 1 }, { orbs: 1 });
    const c = geoOf(s).castle;
    // an enemy on the orb's circle
    const e = foe(s, 1);
    e.x = c.x + BIG.orbs.r;
    e.y = c.y - 1;
    const ev = run(s, 20 * 6);
    const hits = ev.filter((x) => x.e === 'dmg').length;
    expect(hits).toBeGreaterThan(0);
    expect(hits).toBeLessThanOrEqual(7);
  });

  it('lasernet: enemies between two recently hit ones take damage', () => {
    const s = game({ lasernet: 1 }, { lasernet: 4 });
    const a = foe(s, 6);
    const mid = foe(s, 7);
    const b = foe(s, 8);
    const api = s.ag!;
    api.bg = { at: {}, c: {}, id: 0, zd: {}, ln: [a.id, s.tick, b.id, s.tick] };
    run(s, 4);
    expect(mid.hp).toBeLessThan(mid.maxHp);
  });

  it('phoenix: every nth crit crosses the whole road', () => {
    const s = game({ phoenix: 2, crit: 1 }, { phoenix: 5 }, true);
    const es = line(s, 2, 12, 5);
    const ev = run(s, 20 * 12);
    expect(ev.filter((x) => x.e === 'augZone' && x.k === 'phoenix').length).toBeGreaterThan(0);
    expect(es.every((e) => e.hp < e.maxHp)).toBe(true);
  });

  it('black hole: every nth arrow gathers then bursts; shadow arrows count too', () => {
    const s = game({ blackhole: 2, shadow: 0.5 }, { blackhole: 4 }, true);
    line(s, 20, 6, 0.6);
    const ev = run(s, 20 * 12);
    expect(ev.filter((x) => x.e === 'augZone' && x.k === 'blackhole').length).toBeGreaterThan(1);
    expect(ev.filter((x) => x.e === 'augFx' && x.k === 'blackhole' && x.n === 1).length).toBeGreaterThan(0);
    expect(s.ag!.bg!.c.bhS).toBeDefined();
  });

  it('shadow: a clone volley per volley at x v', () => {
    const s = game({ shadow: 0.5 }, {}, true);
    line(s, 20, 3);
    const ev = run(s, 40);
    const shots = ev.filter((x) => x.e === 'shot').length;
    expect(shots).toBeGreaterThanOrEqual(2);
    expect(shots % 2).toBe(0);
  });

  it('zone cap: a beam with the zones full acts at once, adds no zone', () => {
    const s = game({ beam: 2 }, { beam: 6 });
    const es = line(s, 20, 12, 1.5);
    for (let i = 0; i < AUG.caps.zones; i++) s.ag!.zn.push({ k: 'x', x: 0, y: 0, r: 0, m: 0, next: 1e9, every: 1, end: 1e9 });
    run(s, 21);
    expect(s.ag!.zn.length).toBe(AUG.caps.zones);
    expect(lost(es)).toBeGreaterThan(0);
  });
});

describe('삼고초려 / 공성계 / 역린 / 팔진도', () => {
  it('samgo: 3 skips after taking it -> samgoReady (once)', () => {
    const s = game({ samgo: 1 }, { samgo: 3 });
    const q = s.ag!.q;
    q.skips = 2;
    run(s, 1);
    expect(q.samgoSkips).toBe(0);
    q.skips = 4;
    run(s, 1);
    expect(q.samgoSkips).toBe(2);
    expect(q.samgoReady ?? 0).toBe(0);
    q.skips = 5;
    run(s, 1);
    expect(q.samgoReady).toBe(1);
    q.samgoReady = 0;
    q.skips = 9;
    run(s, 1);
    expect(q.samgoReady).toBe(0);
  });

  it('siege: an enemy near the castle freezes everyone v s once a round (bosses half)', () => {
    const s = game({ siege: 2 });
    const L = geoOf(s).paths[0].length;
    const near = foe(s, L - 1);
    const far = foe(s, 5);
    const boss = foe(s, 10, { tier: 'boss' });
    run(s, 1);
    expect(far.stunTicks).toBe(40);
    expect(near.stunTicks).toBe(40);
    expect(boss.stunTicks).toBe(20);
    far.stunTicks = 0;
    run(s, 5);
    expect(far.stunTicks).toBe(0);
  });

  it('counter: a leak fires v counter arrows', () => {
    const s = game({ counter: 3 });
    const L = geoOf(s).paths[0].length;
    const leaker = foe(s, L);
    foe(s, L - 3);
    foe(s, 5);
    const ev: SimEvent[] = [];
    expect(augLeak(s, leaker, ev)).toBe(1);
    expect(ev.filter((x) => x.e === 'shot').length).toBe(3);
  });

  it('traps (2026-12-11): n zones on the last third; sprung -> the enemy hit, the trap moves to a free random spot of the road (not by the spawn / castle), armed after 1 s', () => {
    const s = game({ traps: 1 }, { traps: 3 });
    run(s, 1);
    const traps = s.ag!.zn.filter((z) => z.k === 'traps');
    expect(traps.length).toBe(3);
    const L = geoOf(s).paths[0].length;
    expect(traps.every((z) => (z.a ?? 0) >= (L * 2) / 3)).toBe(true);
    const t0 = traps[0];
    const at = t0.a!;
    const e = foe(s, at);
    const ev = run(s, 3);
    const after = e.hp;
    expect(after).toBeLessThan(e.maxHp);
    expect(ev.some((x) => x.e === 'augFx' && x.k === 'trap') && ev.some((x) => x.e === 'augFx' && x.k === 'trapMove')).toBe(true);
    expect(t0.a).not.toBe(at); // (moved)
    expect(t0.a!).toBeGreaterThanOrEqual(1.5); // (not at the spawn)
    expect(t0.a!).toBeLessThanOrEqual(L - 1 - 1.5); // (nor on the castle's tile)
    expect(s.ag!.zn.filter((z) => z.k === 'traps' && z !== t0).every((z) => Math.abs((z.a ?? 0) - t0.a!) >= 1)).toBe(true); // (not on another trap)
    expect(s.ag!.zn.filter((z) => z.k === 'traps').length).toBe(3); // (the count stays)
    expect((t0.n ?? 0) - s.tick).toBeGreaterThan(10); // (arming: about 1 s)
    run(s, 40);
    expect(e.hp).toBe(after); // (it left: the enemy is not hit again there)
  });

  it('traps move to the same spots in the same game (the seeded roll)', () => {
    const play = () => {
      const s = game({ traps: 1 }, { traps: 3 });
      run(s, 1);
      const t = s.ag!.zn.filter((z) => z.k === 'traps');
      for (const z of t) foe(s, z.a!);
      run(s, 5);
      return t.map((z) => z.a);
    };
    expect(play()).toEqual(play());
  });
});

describe('determinism', () => {
  it('the same game with big shapes replays to the same hash', () => {
    const play = () => {
      const s = createSim(11, 'solo', false, false, true);
      step(s, [{ t: 'augGen', gen: '황충' } as never]);
      Object.assign(s.ag!.st, { beam: 1, railgun: 2, meteor: 2, dragon: 1, tornado: 0.5, blackhole: 2, orbs: 0.5, shadow: 0.4, pillar: 1, chakram: 1, quake: 1, lasernet: 0.5, phoenix: 1, split: 1, pierce: 1, corpse: 0.3, siege: 1, counter: 2, traps: 0.5, crit: 0.3 });
      Object.assign(s.ag!.sn, { beam: 6, railgun: 5, meteor: 6, dragon: 8, tornado: 8, blackhole: 15, orbs: 3, pillar: 5, chakram: 4, quake: 8, lasernet: 5, phoenix: 5, traps: 3 });
      for (let i = 0; i < 1800; i++) step(s);
      return hashState(s);
    };
    expect(play()).toBe(play());
  });
});
