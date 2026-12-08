// 증강 개인 blocks: the big attack shapes - beam, railgun, lasernet, meteor, dragon, phoenix, tornado, blackhole, orbs,
// shadow, pillar, chakram, quake. Hooks: ./registry.ts (augHook); helpers: AUG_API. Contract: docs/augment-solo.md.
//
// Every continuous effect is an AugZone with its own id (z.n) and numbers (ag.bg.zd[id]); it acts every few ticks on the
// sim clock. When the zone cap is full a new effect runs all its acts at once (merged: one hit per enemy) and is gone.
// Hits of one act are merged per enemy. One-shot strikes (railgun, meteor, dragon, phoenix, pillar, chakram, quake,
// the black hole's burst) are primary hits (on-hit blocks proc); per-tick ones (beam, lasernet, tornado, orbs) are nf.
//
// COMBOS (all blocks combine; these are the ones a big shape reads itself):
//   split (k)          beam: k more beams fanned (x0.6 each)   railgun: k more lines fanned through the target (x0.6)
//                      chakram: k more chakrams, one after the other (x0.6)   pillar: k more pillars on the next strongest
//   pierce + bounce (j) railgun: j more lines, each through the strongest enemy not hit yet (x0.8 per jump)
//                      pillar: the strike jumps on j times to the next strongest within 4 tiles (x0.8 per jump)
//   corpse             black hole: a burst that kills >= 2 bursts again (x0.5 of the last, up to 3 chains)
//   shadow             the clone's arrows count for the black hole too (its own counter, x shadow v); its arrows carry
//                      pierce / bounce / split like the general's (basic.ts). Rain / giant (shapes.ts) count every nth
//                      arrow there.
//   crit               phoenix: every nth crit (not the phoenix's own) - crit / critdmg feed it
//   any primary hit    lasernet: the general's last ~1 s of hit enemies are its nodes
//
// Draw events (augFx k, x, y, x1?, y1?, r?, n?): beam (a ray x,y -> x1,y1 each act), railgunCharge / railgun (a line),
// lasernet (a segment), meteorWarn / meteor (a circle), dragon (head x,y -> x1,y1), phoenix / quake / chakram (head at
// x,y), tornado / blackhole (circle; blackhole n = 1 on the burst), orbs (centre x,y, r, n orbs, x1 = angle of orb 0),
// pillar (a strike at x,y, r splash).

import { AUG } from '../../../config/augment';
import { pointAt } from '../map';
import { geoOf, traitOf, type Enemy, type SimEvent, type SimState } from '../sim';
import { AUG_API as A, AUG_GRID, augHook, nv, sv } from './registry';
import type { AugBig, AugState, AugZone } from './types';
import { stagger } from './onhit';

/** The shapes' fixed numbers (part of each block's meaning; the power is on the cards). Seconds / tiles. */
export const BIG = {
  every: 2, // ticks between acts of a moving / continuous effect
  first: 1, // seconds from picking a timed block to its first strike
  beam: { secs: 2, sweep: 1.8, width: 0.6, len: 30, fan: 0.4 },
  railgun: { charge: 1, width: 0.55, len: 40 },
  lasernet: { keep: 1, width: 0.45, every: 4, nodes: 16 },
  meteor: { delay: 0.5, r: 1.4, per: 6, max: 6 },
  dragon: { speed: 12, r: 0.8, nodes: 12 },
  phoenix: { speed: 30 },
  tornado: { secs: 3, r: 2, pull: 0.2, every: 4 },
  blackhole: { secs: 2, r: 2.2, pull: 0.35, every: 4 },
  orbs: { r: 3, turn: 0.5, hit: 0.7, again: 1 },
  pillar: { splash: 1, splashMult: 0.5, reach: 4 },
  sky: { splash: 0.6, splashMult: 0.4 }, // 천뢰 / 뇌우: a bolt's small splash
  storm: { at: 8, dur: 3, gap: 0.25, per: 2 }, // 뇌우: from 8 s into its round (the field full), 3 s, every 0.25 s 2 bolts
  chakram: { range: 24, speed: 16, gap: 0.3 },
  quake: { speed: 25, stun: 0.5 },
};
export const COMBO = {
  lines: 4, // most extra lines / chakrams / pillars from split
  lineMult: 0.6,
  jumps: 4, // most railgun / pillar jumps from pierce + bounce
  jumpMult: 0.8,
  chains: 3, // black hole + corpse
  chainKills: 2,
  chainMult: 0.5,
};

// ---------------------------------------------------------------- helpers

type Acc = Map<Enemy, number>;

export function big(ag: AugState): AugBig {
  return (ag.bg ??= { at: {}, c: {}, id: 0, zd: {}, ln: [] });
}

const add = (acc: Acc, e: Enemy, m: number) => acc.set(e, (acc.get(e) ?? 0) + m);

function flush(s: SimState, acc: Acc, src: string, ev: SimEvent[], nf: boolean, elem?: 'fire' | 'bolt'): number {
  if (!acc.size) return 0;
  const base = A.baseHit(s);
  let kills = 0;
  for (const [e, m] of acc) {
    const h = A.hit(s, e, base * m, { src, nf, elem }, ev);
    if (h?.killed) kills++;
  }
  acc.clear();
  return kills;
}

const path = (s: SimState) => geoOf(s).paths[0];

/** Perpendicular distance of an enemy from the line through (x, y) at angle a (and how far along it). */
function lineDist(e: Enemy, x: number, y: number, a: number): [number, number] {
  const dx = e.x - x;
  const dy = e.y - y;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  return [Math.abs(-sn * dx + c * dy), c * dx + sn * dy];
}

function segDist(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const vx = x1 - x0;
  const vy = y1 - y0;
  const l2 = vx * vx + vy * vy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - x0) * vx + (py - y0) * vy) / l2)) : 0;
  return Math.hypot(px - (x0 + vx * t), py - (y0 + vy * t));
}

/** The road's direction at an enemy (an angle). */
function roadAngle(s: SimState, e: Enemy): number {
  const p = geoOf(s).paths[e.side] ?? path(s);
  const a = pointAt(p, e.dist - 0.3);
  const b = pointAt(p, e.dist + 0.3);
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** Move an enemy along its road to `dist` (its place too). */
function moveTo(s: SimState, e: Enemy, dist: number, f = 1) {
  if (s.rush || f <= 0) return; // (the safety net: nothing pulls the charging rest)
  dist = e.dist + (dist - e.dist) * f; // (a repeat pull gets weaker)
  const p = pointAt(geoOf(s).paths[e.side] ?? path(s), Math.max(0, dist));
  e.dist = Math.max(0, dist);
  e.x = p.x;
  e.y = p.y;
  AUG_GRID.moved(e);
}

const movable = (e: Enemy) => e.tier !== 'boss' && traitOf(e) !== 'unstoppable';

/** The densest spots (most enemies within r), each away from the ones before. */
function densest(s: SimState, r: number, count: number): Enemy[] {
  const list = A.enemies(s);
  const out: Enemy[] = [];
  const taken = new Set<number>();
  for (let k = 0; k < count; k++) {
    let best: Enemy | undefined;
    let bn = -1;
    for (const e of list) {
      if (taken.has(e.id)) continue;
      let n = 0;
      for (const o of list) if (!taken.has(o.id) && Math.abs(o.x - e.x) <= r && Math.abs(o.y - e.y) <= r && Math.hypot(o.x - e.x, o.y - e.y) <= r) n++;
      if (n > bn) ((bn = n), (best = e));
    }
    if (!best) break;
    out.push(best);
    for (const o of list) if (Math.hypot(o.x - best.x, o.y - best.y) <= r) taken.add(o.id);
  }
  return out;
}

function strongest(s: SimState, skip: Set<number>, near?: { x: number; y: number; r: number }): Enemy | undefined {
  let best: Enemy | undefined;
  for (const e of A.enemies(s)) {
    if (skip.has(e.id)) continue;
    if (near && Math.hypot(e.x - near.x, e.y - near.y) > near.r) continue;
    if (!best || e.hp > best.hp || (e.hp === best.hp && e.id < best.id)) best = e;
  }
  return best;
}

const splitN = (ag: AugState) => Math.min(COMBO.lines, Math.floor(sv(ag, 'split')));
const jumpN = (ag: AugState) => Math.min(COMBO.jumps, Math.floor(sv(ag, 'pierce')) + Math.floor(sv(ag, 'bounce')));

// ---------------------------------------------------------------- zones

/** One act of a big zone: hits go into acc; true when the effect is over. */
type Act = (s: SimState, ag: AugState, z: AugZone, d: number[], acc: Acc, ev: SimEvent[]) => boolean;
const ACTS: Record<string, { act: Act; nf: boolean; elem?: 'fire' | 'bolt' }> = {};

/** Start a big zone (d: its own numbers). Zones full: all its acts now, merged, and gone. */
function start(s: SimState, ag: AugState, z: Omit<AugZone, 'n'>, d: number[], ev: SimEvent[]) {
  const b = big(ag);
  const id = ++b.id;
  const zz: AugZone = { ...z, n: id };
  b.zd[id] = d;
  if (ag.zn.length < AUG.caps.zones) return A.zone(s, zz, ev);
  const k = ACTS[z.k];
  const acc: Acc = new Map();
  for (let i = 0; i < 400 && !k.act(s, ag, zz, d, acc, ev); i++);
  flush(s, acc, z.k, ev, k.nf, k.elem);
  delete b.zd[id];
  delete b.zd['h' + id];
}

augHook('zone', (s, ag, z, ev) => {
  const k = ACTS[z.k];
  if (!k || z.n === undefined) return;
  const b = big(ag);
  const d = b.zd[z.n];
  if (!d) return void (z.end = s.tick);
  const acc: Acc = new Map();
  const done = k.act(s, ag, z, d, acc, ev);
  flush(s, acc, z.k, ev, k.nf, k.elem);
  if (done || !ag.zn.includes(z)) {
    z.end = s.tick;
    delete b.zd[z.n];
    delete b.zd['h' + z.n];
  }
});

/** The enemies a zone already hit (once per pass). */
function hitList(ag: AugState, z: AugZone): number[] {
  const b = big(ag);
  return (b.zd['h' + z.n] ??= []);
}

// ---- beam: d = [angle, step, acts left, lines]
ACTS.beam = {
  nf: true,
  act: (s, _ag, z, d, acc, ev) => {
    const v = z.m;
    const lines = d[3];
    for (let i = 0; i <= lines; i++) {
      const off = i === 0 ? 0 : Math.ceil(i / 2) * BIG.beam.fan * (i % 2 ? 1 : -1);
      const a = d[0] + off;
      const m = i === 0 ? v : v * COMBO.lineMult;
      for (const e of A.enemies(s)) {
        const [w, t] = lineDist(e, z.x, z.y, a);
        if (w <= BIG.beam.width && t >= 0 && t <= BIG.beam.len) add(acc, e, m);
      }
      ev.push({ e: 'augFx', k: 'beam', x: z.x, y: z.y, x1: z.x + Math.cos(a) * BIG.beam.len, y1: z.y + Math.sin(a) * BIG.beam.len });
    }
    d[0] += d[1];
    return --d[2] <= 0;
  },
};

// ---- railgun: d = [angle, charged (0/1)] at x, y (the target's place); fires on its first act
ACTS.railgun = {
  nf: false,
  act: (s, _ag, z, d, acc, ev) => {
    const hit = new Set<number>();
    const line = (x: number, y: number, a: number, m: number) => {
      for (const e of A.enemies(s)) if (lineDist(e, x, y, a)[0] <= BIG.railgun.width) (add(acc, e, m), hit.add(e.id));
      const L = BIG.railgun.len;
      ev.push({ e: 'augFx', k: 'railgun', x: x - Math.cos(a) * L, y: y - Math.sin(a) * L, x1: x + Math.cos(a) * L, y1: y + Math.sin(a) * L });
    };
    const lines = d[2];
    for (let i = 0; i <= lines; i++) {
      const off = i === 0 ? 0 : Math.ceil(i / 2) * 0.45 * (i % 2 ? 1 : -1);
      line(z.x, z.y, d[0] + off, i === 0 ? z.m : z.m * COMBO.lineMult);
    }
    let m = z.m;
    for (let j = 0; j < d[3]; j++) {
      const e = strongest(s, hit);
      if (!e) break;
      m *= COMBO.jumpMult;
      line(e.x, e.y, roadAngle(s, e), m);
    }
    return true;
  },
};

// ---- meteor: d = [x, y, x, y, ...] (the spots), falls on its first act
ACTS.meteor = {
  nf: false,
  act: (s, _ag, z, d, acc, ev) => {
    for (let i = 0; i + 1 < d.length; i += 2) {
      for (const e of A.near(s, d[i], d[i + 1], z.r)) add(acc, e, z.m);
      ev.push({ e: 'augFx', k: 'meteor', x: d[i], y: d[i + 1], r: z.r });
    }
    return true;
  },
};

// ---- dragon: d = [progress, x0, y0, x1, y1, ...] (its path); hits each enemy it passes once
ACTS.dragon = {
  nf: false,
  act: (s, ag, z, d, acc, ev) => {
    const step = (BIG.dragon.speed * BIG.every) / A.secs(1);
    const hit = hitList(ag, z);
    const from = along(d, d[0]);
    d[0] += step;
    const to = along(d, d[0]);
    for (const e of A.enemies(s))
      if (!hit.includes(e.id) && segDist(e.x, e.y, from.x, from.y, to.x, to.y) <= BIG.dragon.r) (hit.push(e.id), add(acc, e, z.m));
    ev.push({ e: 'augFx', k: 'dragon', x: to.x, y: to.y, x1: from.x, y1: from.y });
    return to.end;
  },
};

/** A point at distance t along a polyline d[1..] (pairs). */
function along(d: number[], t: number): { x: number; y: number; end: boolean } {
  let left = t;
  for (let i = 1; i + 3 < d.length; i += 2) {
    const l = Math.hypot(d[i + 2] - d[i], d[i + 3] - d[i + 1]);
    if (left <= l) {
      const f = l ? left / l : 0;
      return { x: d[i] + (d[i + 2] - d[i]) * f, y: d[i + 1] + (d[i + 3] - d[i + 1]) * f, end: false };
    }
    left -= l;
  }
  return { x: d[d.length - 2], y: d[d.length - 1], end: true };
}

/** Road runners (phoenix, quake, chakram out): the head goes from road distance d[0] down by `step`; everything in
 *  between is hit (enemies walk the other way: never twice). */
function runBack(s: SimState, d: number[], step: number, m: number, acc: Acc, k: string, ev: SimEvent[], stop = 0): number[] {
  const hi = d[0];
  const lo = Math.max(stop, hi - step);
  const out: number[] = [];
  for (const e of A.enemies(s)) if (e.side === 0 && e.dist <= hi && e.dist > lo - (lo <= 0 ? 1e9 : 0)) (add(acc, e, m), out.push(e.id));
  d[0] = lo;
  const p = pointAt(path(s), lo);
  ev.push({ e: 'augFx', k, x: p.x, y: p.y });
  return out;
}

// ---- phoenix: d = [road distance of its head]: from the castle along the whole road, sets fire
ACTS.phoenix = {
  nf: false,
  elem: 'fire',
  act: (s, _ag, z, d, acc, ev) => {
    runBack(s, d, (BIG.phoenix.speed * BIG.every) / A.secs(1), z.m, acc, 'phoenix', ev);
    return d[0] <= 0;
  },
};

// ---- quake: d = [road distance of the crack's head]: stuns normal enemies it crosses
ACTS.quake = {
  nf: false,
  act: (s, _ag, z, d, acc, ev) => {
    const ids = runBack(s, d, (BIG.quake.speed * BIG.every) / A.secs(1), z.m, acc, 'quake', ev);
    for (const e of acc.keys()) if (ids.includes(e.id) && e.tier === 'normal' && movable(e)) A.stun(s, e, A.secs(BIG.quake.stun));
    return d[0] <= 0;
  },
};

// ---- chakram: d = [head, phase (0 out / 1 back), turn point, delay acts]; out from the castle along the road and back
ACTS.chakram = {
  nf: false,
  act: (s, ag, z, d, acc, ev) => {
    if (d[3] > 0) return (d[3]--, false);
    const step = (BIG.chakram.speed * BIG.every) / A.secs(1);
    if (d[1] === 0) {
      runBack(s, d, step, z.m, acc, 'chakram', ev, d[2]);
      if (d[0] <= d[2]) d[1] = 1;
      return false;
    }
    const lo = d[0];
    const hi = Math.min(path(s).length, lo + step);
    const hit = hitList(ag, z);
    for (const e of A.enemies(s)) if (e.side === 0 && e.dist >= lo && e.dist <= hi && !hit.includes(e.id)) (hit.push(e.id), add(acc, e, z.m));
    d[0] = hi;
    const p = pointAt(path(s), hi);
    ev.push({ e: 'augFx', k: 'chakram', x: p.x, y: p.y });
    return hi >= path(s).length;
  },
};

// ---- tornado: d = [road distance of its centre, acts left]: pulls (not bosses) back toward it, hits each act
ACTS.tornado = {
  nf: true,
  act: (s, _ag, z, d, acc, ev) => {
    for (const e of A.near(s, z.x, z.y, z.r)) {
      add(acc, e, z.m);
      if (movable(e) && e.dist > d[0]) moveTo(s, e, Math.max(d[0], e.dist - BIG.tornado.pull), A.cc(s, e));
    }
    ev.push({ e: 'augFx', k: 'tornado', x: z.x, y: z.y, r: z.r });
    return --d[1] <= 0;
  },
};

// ---- black hole: d = [road distance of its centre, acts left, chains]: gathers (holds) for its time, then bursts on
// everything gathered (x v); with corpse a burst that kills enough bursts again
ACTS.blackhole = {
  nf: false,
  act: (s, ag, z, d, acc, ev) => {
    for (const e of A.near(s, z.x, z.y, z.r)) {
      if (!movable(e)) continue;
      const to = e.dist > d[0] ? Math.max(d[0], e.dist - BIG.blackhole.pull) : Math.min(d[0], e.dist + BIG.blackhole.pull);
      const f = A.cc(s, e);
      if (f <= 0) continue;
      moveTo(s, e, to, f);
      e.stunTicks = Math.max(e.stunTicks ?? 0, Math.max(1, Math.round((BIG.blackhole.every + 1) * f)));
    }
    if (--d[1] > 0) {
      ev.push({ e: 'augFx', k: 'blackhole', x: z.x, y: z.y, r: z.r });
      return false;
    }
    let m = z.m;
    let r = z.r + 0.5;
    const chains = sv(ag, 'corpse') > 0 ? COMBO.chains : 0;
    for (let c = 0; c <= chains; c++) {
      for (const e of A.near(s, z.x, z.y, r)) add(acc, e, m);
      ev.push({ e: 'augFx', k: 'blackhole', x: z.x, y: z.y, r, n: 1 });
      const kills = flush(s, acc, 'blackhole', ev, false);
      if (kills < COMBO.chainKills) break;
      m *= COMBO.chainMult;
      r += 0.5;
    }
    return true;
  },
};

// ---- orbs (permanent): n orbs circle the castle; each re-hits an enemy at most once per BIG.orbs.again s.
// d = [orb, enemy id, tick, ...] (the last touches)
ACTS.orbs = {
  nf: true,
  act: (s, ag, z, d, acc, ev) => {
    const n = Math.max(1, Math.round(nv(ag, 'orbs', 3)));
    const v = sv(ag, 'orbs');
    if (v <= 0) return true;
    const a0 = (s.tick / A.secs(1)) * BIG.orbs.turn * Math.PI * 2;
    const again = A.secs(BIG.orbs.again);
    for (let i = d.length - 3; i >= 0; i -= 3) if (s.tick - d[i + 2] >= again) d.splice(i, 3);
    let hits = 0;
    for (let o = 0; o < n; o++) {
      const a = a0 + (o * Math.PI * 2) / n;
      const x = z.x + Math.cos(a) * z.r;
      const y = z.y + Math.sin(a) * z.r;
      for (const e of A.near(s, x, y, BIG.orbs.hit)) {
        let seen = false;
        for (let i = 0; i < d.length; i += 3) if (d[i] === o && d[i + 1] === e.id) seen = true;
        if (seen) continue;
        d.push(o, e.id, s.tick);
        add(acc, e, v);
        if (hits++ < n) ev.push({ e: 'augFx', k: 'orbHit', x, y, x1: e.x, y1: e.y }); // (a strike: drawn, never read by the sim)
      }
    }
    // (the orbs: drawn from this; they act every BIG.every ticks from an odd or even start - "tick % 10 === 0" alone never
    // came for an odd start and the orbs were never drawn, 2026-12-07)
    if (s.tick % 10 < Math.max(1, z.every)) ev.push({ e: 'augFx', k: 'orbs', x: z.x, y: z.y, r: z.r, n, x1: a0 });
    return false;
  },
};

// ---------------------------------------------------------------- timers (every n s)

/** Due: the block's clock says fire (started BIG.first s after the block first shows up); enemies on the field. */
function due(s: SimState, ag: AugState, id: string, n: number): boolean {
  const b = big(ag);
  if (b.at[id] === undefined) b.at[id] = s.tick + A.secs(BIG.first);
  if (s.tick < b.at[id] || !A.enemies(s).length) return false;
  b.at[id] = s.tick + A.secs(n);
  return true;
}

augHook('tick', (s, ag, ev) => {
  if (!ag.gen) return;
  const st = ag.st;
  if (st.beam) beam(s, ag, ev);
  if (st.railgun) railgun(s, ag, ev);
  if (st.lasernet) lasernet(s, ag, ev);
  if (st.meteor) meteor(s, ag, ev);
  if (st.dragon) dragon(s, ag, ev);
  if (st.tornado) tornado(s, ag, ev);
  if (st.orbs) orbs(s, ag, ev);
  if (st.pillar) pillar(s, ag, ev);
  if (st.skystrike) skystrike(s, ag, ev);
  if (st.storm) storm(s, ag, ev);
  if (st.chakram) chakram(s, ag, ev);
  if (st.quake) quake(s, ag, ev);
  if (st.phoenix) {
    const b = big(ag);
    if ((b.c.phoenixReady ?? 0) > 0 && A.enemies(s).length) {
      b.c.phoenixReady--;
      const L = path(s).length;
      const p = pointAt(path(s), L);
      start(s, ag, { k: 'phoenix', x: p.x, y: p.y, r: 1, m: sv(ag, 'phoenix'), next: s.tick + 1, every: BIG.every, end: s.tick + A.secs(10) }, [L], ev);
    }
  }
});

function beam(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'beam', nv(ag, 'beam', 9))) return;
  const t = A.target(s);
  if (!t) return;
  const o = A.pos(s);
  const acts = Math.round(A.secs(BIG.beam.secs) / BIG.every);
  const a = Math.atan2(t.y - o.y, t.x - o.x) - BIG.beam.sweep / 2;
  start(s, ag, { k: 'beam', x: o.x, y: o.y, a, r: BIG.beam.len, m: sv(ag, 'beam'), next: s.tick + 1, every: BIG.every, end: s.tick + acts * BIG.every + 2 }, [a, BIG.beam.sweep / acts, acts, splitN(ag)], ev);
}

function railgun(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'railgun', nv(ag, 'railgun', 7))) return;
  const t = A.target(s);
  if (!t) return;
  const a = roadAngle(s, t);
  const ch = A.secs(BIG.railgun.charge);
  ev.push({ e: 'augFx', k: 'railgunCharge', x: t.x, y: t.y, x1: t.x + Math.cos(a), y1: t.y + Math.sin(a), n: ch });
  start(s, ag, { k: 'railgun', x: t.x, y: t.y, a, r: BIG.railgun.width, m: sv(ag, 'railgun'), next: s.tick + ch, every: ch, end: s.tick + ch + 1 }, [a, 0, splitN(ag), jumpN(ag)], ev);
}

function meteor(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'meteor', nv(ag, 'meteor', 9))) return;
  const count = Math.min(BIG.meteor.max, AUG.caps.blasts, 1 + Math.floor(A.enemies(s).length / BIG.meteor.per));
  const spots = densest(s, BIG.meteor.r, count);
  if (!spots.length) return;
  const d: number[] = [];
  for (const e of spots) {
    d.push(e.x, e.y);
    ev.push({ e: 'augFx', k: 'meteorWarn', x: e.x, y: e.y, r: BIG.meteor.r, n: A.secs(BIG.meteor.delay) });
  }
  const dl = A.secs(BIG.meteor.delay);
  start(s, ag, { k: 'meteor', x: d[0], y: d[1], r: BIG.meteor.r, m: sv(ag, 'meteor'), next: s.tick + dl, every: dl, end: s.tick + dl + 1 }, d, ev);
}

function dragon(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'dragon', nv(ag, 'dragon', 11))) return;
  const o = A.pos(s);
  const d = [0, o.x, o.y];
  const left = A.enemies(s);
  let x = o.x;
  let y = o.y;
  for (let k = 0; k < BIG.dragon.nodes && left.length; k++) {
    let bi = 0;
    for (let i = 1; i < left.length; i++) if (Math.hypot(left[i].x - x, left[i].y - y) < Math.hypot(left[bi].x - x, left[bi].y - y)) bi = i;
    const e = left.splice(bi, 1)[0];
    ((x = e.x), (y = e.y));
    d.push(x, y);
  }
  // it flies on past the last one and away
  d.push(x + (x - o.x) * 0.3, y + (y - o.y) * 0.3);
  start(s, ag, { k: 'dragon', x: o.x, y: o.y, r: BIG.dragon.r, m: sv(ag, 'dragon'), next: s.tick + 1, every: BIG.every, end: s.tick + A.secs(12) }, d, ev);
}

function tornado(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'tornado', nv(ag, 'tornado', 11))) return;
  const c = densest(s, BIG.tornado.r, 1)[0];
  if (!c) return;
  const acts = Math.round(A.secs(BIG.tornado.secs) / BIG.tornado.every);
  start(s, ag, { k: 'tornado', x: c.x, y: c.y, a: c.dist, r: BIG.tornado.r, m: sv(ag, 'tornado'), next: s.tick + 1, every: BIG.tornado.every, end: s.tick + acts * BIG.tornado.every + 2 }, [c.dist, acts], ev);
}

function orbs(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (ag.zn.some((z) => z.k === 'orbs') || ag.zn.length >= AUG.caps.zones) return; // (full: tried again next tick)
  const c = A.castle(s);
  start(s, ag, { k: 'orbs', x: c.x, y: c.y - 1, r: BIG.orbs.r, m: 0, next: s.tick + 1, every: BIG.every, end: s.tick + 1e9 }, [], ev);
}

function pillar(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'pillar', nv(ag, 'pillar', 8))) return;
  const v = sv(ag, 'pillar');
  const acc: Acc = new Map();
  const hit = new Set<number>();
  const strike = (e: Enemy, m: number) => {
    hit.add(e.id);
    add(acc, e, m);
    for (const o of A.near(s, e.x, e.y, BIG.pillar.splash)) if (o !== e) add(acc, o, m * BIG.pillar.splashMult);
    ev.push({ e: 'augFx', k: 'pillar', x: e.x, y: e.y, r: BIG.pillar.splash });
  };
  const first = strongest(s, hit);
  if (!first) return;
  strike(first, v);
  // pierce / bounce: it jumps on to the next strongest near
  let at = first;
  let m = v;
  for (let j = 0; j < jumpN(ag); j++) {
    const e = strongest(s, hit, { x: at.x, y: at.y, r: BIG.pillar.reach });
    if (!e) break;
    m *= COMBO.jumpMult;
    strike(e, m);
    at = e;
  }
  // split: more pillars on the next strongest anywhere
  for (let k = 0; k < splitN(ag); k++) {
    const e = strongest(s, hit);
    if (!e) break;
    strike(e, v * COMBO.lineMult);
  }
  flush(s, acc, 'pillar', ev, false, 'bolt');
}

/** A bolt from the sky on a random alive enemy (the general's RNG: replays the same) with a small splash. */
function skyBolt(s: SimState, ag: AugState, acc: Acc, m: number, k: 'sky' | 'skyBig', ev: SimEvent[]) {
  const list = A.enemies(s);
  if (!list.length) return;
  const e = list[Math.floor(A.rand(s) * list.length)];
  const t3 = ((ag.syn as Record<string, number> | undefined)?.bolt ?? 0) >= 3; // (lightning tier 3: a sky bolt staggers all it hits)
  add(acc, e, m);
  if (t3) stagger(s, ag, e, ev);
  for (const o of A.near(s, e.x, e.y, BIG.sky.splash))
    if (o !== e) {
      add(acc, o, m * BIG.sky.splashMult);
      if (t3) stagger(s, ag, o, ev);
    }
  ev.push({ e: 'augFx', k, x: e.x, y: e.y, r: BIG.sky.splash });
}

/** 천뢰: every n s a sky bolt on a random enemy (split: more bolts). */
function skystrike(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'skystrike', nv(ag, 'skystrike', 5))) return;
  const v = sv(ag, 'skystrike');
  const acc: Acc = new Map();
  skyBolt(s, ag, acc, v, 'sky', ev);
  for (let k = 0; k < splitN(ag); k++) skyBolt(s, ag, acc, v * COMBO.lineMult, 'sky', ev);
  flush(s, acc, 'skystrike', ev, false, 'bolt');
}

/** 뇌우: every n rounds, from BIG.storm.at s into the round, a BIG.storm.dur s storm: BIG.storm.per bolts every gap. */
function storm(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (s.round % Math.max(1, nv(ag, 'storm', 3)) !== 0) return;
  const t = s.roundTick - A.secs(BIG.storm.at);
  const gap = Math.max(1, A.secs(BIG.storm.gap));
  if (t < 0 || t >= A.secs(BIG.storm.dur) || t % gap !== 0) return;
  if (t === 0) ev.push({ e: 'augFx', k: 'storm', x: 0, y: 0 }); // (the screen: one flash / shake for the storm)
  const v = sv(ag, 'storm');
  const acc: Acc = new Map();
  for (let k = 0; k < BIG.storm.per; k++) skyBolt(s, ag, acc, v, 'skyBig', ev);
  flush(s, acc, 'storm', ev, false, 'bolt');
}

function chakram(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'chakram', nv(ag, 'chakram', 6))) return;
  const L = path(s).length;
  const turn = Math.max(0, L - BIG.chakram.range);
  const gap = Math.round(A.secs(BIG.chakram.gap) / BIG.every);
  const v = sv(ag, 'chakram');
  const c = A.castle(s);
  for (let k = 0; k <= splitN(ag); k++)
    start(s, ag, { k: 'chakram', x: c.x, y: c.y, r: 0.5, m: k ? v * COMBO.lineMult : v, next: s.tick + 1, every: BIG.every, end: s.tick + A.secs(12) }, [L, 0, turn, k * gap], ev);
}

function quake(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (!due(s, ag, 'quake', nv(ag, 'quake', 11))) return;
  const L = path(s).length;
  const c = A.castle(s);
  start(s, ag, { k: 'quake', x: c.x, y: c.y, r: 0.6, m: sv(ag, 'quake'), next: s.tick + 1, every: BIG.every, end: s.tick + A.secs(10) }, [L], ev);
}

// ---- lasernet: lasers between the enemies the general hit in the last ~1 s (n: most nodes); each act every enemy
// on / near a segment takes x v
function lasernet(s: SimState, ag: AugState, ev: SimEvent[]) {
  if (s.tick % BIG.lasernet.every !== 0) return;
  const b = big(ag);
  const keep = A.secs(BIG.lasernet.keep);
  const ln = b.ln;
  for (let i = ln.length - 2; i >= 0; i -= 2) if (s.tick - ln[i + 1] > keep) ln.splice(i, 2);
  const max = Math.max(2, Math.round(nv(ag, 'lasernet', 6)));
  const all = A.enemies(s);
  const nodes: Enemy[] = [];
  for (let i = ln.length - 2; i >= 0 && nodes.length < max; i -= 2) {
    const e = all.find((x) => x.id === ln[i]);
    if (e) nodes.push(e);
  }
  if (nodes.length < 2) return;
  nodes.sort((p, q) => p.dist - q.dist || p.id - q.id);
  const v = sv(ag, 'lasernet');
  const acc: Acc = new Map();
  for (const e of all)
    for (let i = 0; i + 1 < nodes.length; i++)
      if (segDist(e.x, e.y, nodes[i].x, nodes[i].y, nodes[i + 1].x, nodes[i + 1].y) <= BIG.lasernet.width) {
        add(acc, e, v);
        break;
      }
  for (let i = 0; i + 1 < nodes.length; i++) ev.push({ e: 'augFx', k: 'lasernet', x: nodes[i].x, y: nodes[i].y, x1: nodes[i + 1].x, y1: nodes[i + 1].y });
  flush(s, acc, 'lasernet', ev, true);
}

augHook('hit', (s, ag, h) => {
  const b = ag.st.lasernet || ag.st.phoenix ? big(ag) : undefined;
  if (!b) return;
  if (ag.st.lasernet) {
    const ln = b.ln;
    for (let i = 0; i < ln.length; i += 2) if (ln[i] === h.e.id) (ln.splice(i, 2), (i = ln.length));
    ln.push(h.e.id, s.tick);
    if (ln.length > BIG.lasernet.nodes * 2) ln.splice(0, 2);
  }
  // phoenix: every nth crit (its own crits do not count)
  if (ag.st.phoenix && h.crit && h.src !== 'phoenix') {
    b.c.crits = (b.c.crits ?? 0) + 1;
    if (b.c.crits >= nv(ag, 'phoenix', 8)) ((b.c.crits = 0), (b.c.phoenixReady = Math.min(3, (b.c.phoenixReady ?? 0) + 1)));
  }
});

// ---------------------------------------------------------------- black hole: every nth arrow (the shadow's too)

augHook('land', (s, ag, sh, e, ev) => {
  if (!ag.st.blackhole || !e || (sh.k !== 'arrow' && sh.k !== 'shadow')) return;
  const b = big(ag);
  const key = sh.k === 'shadow' ? 'bhS' : 'bh';
  b.c[key] = (b.c[key] ?? 0) + 1;
  if (b.c[key] < nv(ag, 'blackhole', 25)) return;
  b.c[key] = 0;
  const m = sv(ag, 'blackhole') * (sh.k === 'shadow' ? sv(ag, 'shadow') : 1);
  const acts = Math.round(A.secs(BIG.blackhole.secs) / BIG.blackhole.every);
  const at = e.hp > 0 ? e : { x: sh.tx, y: sh.ty, dist: e.dist };
  start(s, ag, { k: 'blackhole', x: at.x, y: at.y, a: at.dist, r: BIG.blackhole.r, m, next: s.tick + 1, every: BIG.blackhole.every, end: s.tick + acts * BIG.blackhole.every + 2 }, [at.dist, acts, 0], ev);
});

// ---------------------------------------------------------------- shadow: a clone shoots its own volley

augHook('volley', (s, ag, targets, ev) => {
  const v = sv(ag, 'shadow');
  if (v <= 0) return;
  const p = A.pos(s);
  const from = { x: p.x + 0.6, y: p.y - 0.4 };
  for (const t of targets) if (t.hp > 0) A.shoot(s, from, t, { m: v, k: 'shadow' }, ev);
});
