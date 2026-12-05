// 증강 개인 blocks: 공성계 siege, 역린 counter, 팔진도 traps.
// Hooks: ./registry.ts (augHook); helpers: AUG_API. Contract: docs/augment-solo.md.
// Draw events: augFx siege (castle x,y, r = reach, n = freeze ticks), trap (x,y: a trap sprung). Traps are AugZones
// (k 'traps', a = their road distance, n = the tick they are armed again).

import { AUG } from '../../../config/augment';
import { pointAt } from '../map';
import { geoOf, traitOf, type Enemy } from '../sim';
import { big } from './big';
import { AUG_API as A, augHook, nv, sv } from './registry';

export const ODD = {
  siege: { reach: 2, bossFactor: 0.5 },
  counter: { mult: 3 },
  traps: { from: 2 / 3, width: 0.5, rearm: 3, every: 2 },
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
    e.stunTicks = Math.max(e.stunTicks ?? 0, e.tier === 'boss' ? Math.round(t * ODD.siege.bossFactor) : t);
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

// ---- 팔진도: n trap tiles along the last third of the road; an enemy on one takes x v, the trap re-arms after 3 s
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
  z.n = s.tick + A.secs(ODD.traps.rearm);
  ev.push({ e: 'augFx', k: 'trap', x: z.x, y: z.y, r: z.r });
});
