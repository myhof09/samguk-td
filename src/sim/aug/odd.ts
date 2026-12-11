// 증강 개인 blocks: 공성계 siege, 역린 counter, 팔진도 traps.
// Hooks: ./registry.ts (augHook); helpers: AUG_API. Contract: docs/augment-solo.md.
// Draw events: augFx siege (castle x,y, r = reach, n = freeze ticks), trap (x,y: a trap sprung, r its width, n enemies
// hit), trapMove (x,y -> x1,y1: it reappears there, armed at tick n). Traps are AugZones (k 'traps', a = their road
// distance, n = the tick they are armed).

import { AUG } from '../../../config/augment';
import { pointAt } from '../map';
import { keyed, nextU32 } from '../rng';
import { geoOf, traitOf, type Enemy, type SimState } from '../sim';
import { big } from './big';
import { AUG_API as A, augHook, nv, sv } from './registry';

export const ODD = {
  siege: { reach: 2, bossFactor: 0.5 },
  counter: { mult: 3 },
  // 팔진도 (2026-12-11): a sprung trap reappears at a random free spot of the road (not within `ends` tiles of the spawn or
  // the castle, `gap` x width from another trap), armed after `arm` s
  traps: { from: 2 / 3, width: 0.5, arm: 1, every: 2, ends: 1.5, gap: 2 },
};

// ---- 공성계: once a round, when an enemy comes within 2 tiles of the castle, every enemy freezes v s (bosses half)
augHook('tick', (s, ag, ev) => {
  const v = sv(ag, 'siege');
  if (v <= 0) return;
  const b = big(ag);
  if (b.siege === s.round) return;
  const c = A.castle(s);
  const all = A.enemies(s);
  if (!all.some((e) => Math.hypot(e.x - c.x, e.y - c.y) <= ODD.siege.reach)) return;
  b.siege = s.round;
  const t = A.secs(v);
  for (const e of all) {
    if (traitOf(e) === 'unstoppable') continue;
    A.stun(s, e, e.tier === 'boss' ? Math.round(t * ODD.siege.bossFactor) : t);
  }
  ev.push({ e: 'augFx', k: 'siege', x: c.x, y: c.y, r: ODD.siege.reach, n: t });
});

// ---- 역린: the castle is hit -> v counter arrows at x3 at the enemies nearest the castle
augHook('leak', (s, ag, leaker, ev) => {
  const v = Math.floor(sv(ag, 'counter'));
  if (v <= 0) return 1;
  const c = A.castle(s);
  const list = A.enemies(s)
    .filter((e) => e !== leaker)
    .sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y) || p.id - q.id);
  if (!list.length) return 1;
  const targets: Enemy[] = [];
  for (let i = 0; i < v; i++) targets.push(list[i % Math.min(list.length, v)]);
  for (const t of targets) A.shoot(s, c, t, { m: ODD.counter.mult, k: 'counter' }, ev);
  return 1;
});

// ---- 팔진도: n trap tiles along the last third of the road; enemies on an armed one take x v, then it moves to a
//      random spot of the road and arms again after 1 s (the seeded keyed roll: the same game, the same spots)
augHook('tick', (s, ag, ev) => {
  const v = sv(ag, 'traps');
  if (v <= 0) return;
  const n = Math.max(1, Math.round(nv(ag, 'traps', 2)));
  const b = big(ag);
  if (b.trapN === n) return;
  b.trapN = n;
  ag.zn = ag.zn.filter((z) => z.k !== 'traps');
  const p = geoOf(s).paths[0];
  const L = p.length;
  const from = L * ODD.traps.from;
  const span = L - 1 - from; // (not on the castle's own tile)
  for (let i = 0; i < n && ag.zn.length < AUG.caps.zones; i++) {
    const d = from + (span * (i + 0.5)) / n;
    const q = pointAt(p, d);
    A.zone(s, { k: 'traps', x: q.x, y: q.y, a: d, r: ODD.traps.width, m: 0, n: 0, next: s.tick + 1, every: ODD.traps.every, end: s.tick + 1e9 }, ev);
  }
});

augHook('zone', (s, ag, z, ev) => {
  if (z.k !== 'traps' || s.tick < (z.n ?? 0)) return;
  const on = A.enemies(s).filter((e) => e.side === 0 && Math.abs(e.dist - (z.a ?? 0)) <= ODD.traps.width);
  if (!on.length) return;
  const base = A.baseHit(s) * sv(ag, 'traps');
  for (const e of on) A.hit(s, e, base, { src: 'traps' }, ev);
  ev.push({ e: 'augFx', k: 'trap', x: z.x, y: z.y, r: z.r, n: on.length });
  const p = geoOf(s).paths[0];
  const d = trapSpot(s, ag.zn, z.a ?? 0, p.length);
  const q = pointAt(p, d);
  ev.push({ e: 'augFx', k: 'trapMove', x: z.x, y: z.y, x1: q.x, y1: q.y });
  z.a = d;
  z.x = q.x;
  z.y = q.y;
  z.n = s.tick + A.secs(ODD.traps.arm);
});

/** A sprung trap's next spot: a random road distance (keyed by the game seed, the tick and its old spot), not near the
 *  spawn or the castle, not on another trap (a few tries; the last one stands). */
function trapSpot(s: SimState, zn: { k: string; a?: number }[], old: number, L: number): number {
  const T = ODD.traps;
  const lo = T.ends;
  const hi = Math.max(lo, L - 1 - T.ends);
  const R = keyed(s.daily ?? s.augSeed ?? 0, 'trap', s.tick, Math.round(old * 100));
  let d = lo;
  for (let i = 0; i < 8; i++) {
    d = lo + ((nextU32(R) % 10000) / 10000) * (hi - lo);
    if (!zn.some((o) => o.k === 'traps' && o.a !== old && Math.abs((o.a ?? 0) - d) < T.width * T.gap)) break;
  }
  return Math.round(d * 100) / 100;
}
