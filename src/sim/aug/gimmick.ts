// 증강 개인 blocks: the prism gimmicks - rift (이간계), convert (귀순), kongming (공명의 부채), rewind (시간 역행), warp
// (축지법), gravity (중력 반전), musou (무쌍 게이지), titan (거인 장수), turret (꽂힌 화살 포탑), tame (보스 길들이기),
// constellation (별자리), drum (북소리), swap (체력 바꾸기), chaos (혼돈), mirror (거울 궁수), wish (원하는 카드: the
// command augWish in src/sim/aug.ts), gambler (도박사: the skips / payout in src/sim/aug.ts), moon (달 떨어뜨리기), streak
// (연쇄 처치), inverse (화살 크기 반전). Hooks: ./registry.ts (augHook); helpers: AUG_API. Contract: docs/augment-solo.md.
//
// Power control: every stop / rewind / teleport / swap has a cooldown and spares (or halves on) bosses and unstoppable
// enemies; allies (convert, tame) and turrets are AugZones and count toward AUG.caps.zones - past the cap none is made.
// State: ag.gm (AugGim, plain data; per-enemy maps cleaned when the enemy is gone).
//
// UI numbers: ag.gm.c.musou (gauge, full at GIM.musou.full), ag.gm.at.musouEnd (frenzy until), ag.gm.c.titan (rounds
// grown), ag.gm.c.streak, ag.q.wish (wishes left), ag.q.gamble (offers still skipped), ag.gm.chaos (this round's block).
// Draw events (augFx k): rift (x,y turned enemy), warp (x,y -> x1,y1), fan (n = freeze ticks) / fanBurst (x,y), rewind
// (castle), gravity, musou (frenzy starts), titan (general x,y, n = size x100), shake, turretShot (x,y -> x1,y1),
// constellation (an edge x,y -> x1,y1), drum (the heavy beat), swap (x,y -> x1,y1), chaos (n = big block index),
// moonWarn / moon (x,y, r), streak (n = steps).

import { AUG, AUG_BLOCK } from '../../../config/augment';
import { pointAt } from '../map';
import { keyed } from '../rng';
import { enemySpeed, geoOf, rideStep, traitOf, type Enemy, type SimEvent, type SimState } from '../sim';
import { AUG_CARD } from '../aug';
import { AUG_API as A, augHook, nv, sv } from './registry';
import type { AugGim, AugShotKind, AugState } from './types';

/** The gimmicks' fixed numbers (part of each block's meaning; the power is on the cards). Seconds / tiles. */
export const GIM = {
  rift: { secs: 2, cd: 6, r: 1.5, every: 10, max: 6 },
  convert: { secs: 4, speed: 2, r: 0.8, every: 0.5, max: 4 },
  fan: { delay: 3, secs: 2, boss: 1, cap: 40 },
  warp: { cd: 3 },
  gravity: { boss: 0.5 },
  musou: { full: 400, kill: 5 },
  titan: { max: 30, shakeAt: 10, size: 0.04 },
  turret: { range: 3, every: 0.5, max: 6 },
  tame: { secs: 10, r: 2.5, every: 0.5, speed: 1, reach: 0.4 }, // (walks `speed` tiles a second along its road toward the nearest enemy on it, stops within reach x r)
  constellation: { points: 5, keep: 6, gap: 1.2, edge: 0.5, cd: 3 },
  drum: { heavy: 4 },
  moon: { delay: 3, r: 4 },
  streak: { gap: 1, max: 15, arrows: 10 },
  inverse: { full: 30 },
  // 인중여포: rides `speed` tiles a second (after the strongest at chase x when `follow` or fewer enemies are on the road,
  // as 신화 여포), strikes every enemy within r tiles every `every` s; + perTier damage a 소환 tier
  lubu: { speed: 3.5, follow: 3, chase: 1.5, r: 1.3, every: 0.5, perTier: 0.15 },
};
/** 혼돈's big blocks (one a round; its strength = v silver cards' worth of the block). */
export const CHAOS = ['beam', 'railgun', 'meteor', 'dragon', 'tornado', 'orbs', 'pillar', 'chakram', 'quake'];
const ARROWS = new Set<string>(['arrow', 'split', 'bounce', 'giant', 'rain', 'twin', 'shadow', 'store', 'counter', 'burst', 'back', 'mirror'] satisfies AugShotKind[]);

export function gim(ag: AugState): AugGim {
  return (ag.gm ??= { rift: {}, riftCd: {}, warpCd: {}, fanSt: {}, at: {}, c: {}, cs: [] });
}

const free = (e: Enemy) => traitOf(e) !== 'unstoppable';
const movable = (e: Enemy) => e.tier !== 'boss' && free(e);
const seedOf = (s: SimState) => s.daily ?? s.augSeed ?? 0;
const zoneRoom = (ag: AugState) => ag.zn.length < AUG.caps.zones;
const has = (card: string, id: string) => !!AUG_CARD[card]?.b.some((b) => b.id === id);

/** Merged hits: one hit per enemy with the summed multiplier. */
function flush(s: SimState, acc: Map<Enemy, number>, src: string, ev: SimEvent[], nf: boolean) {
  if (!acc.size) return;
  const base = A.baseHit(s);
  for (const [e, m] of acc) A.hit(s, e, base * m, { src, nf }, ev);
  acc.clear();
}

/** A clock that fires every n s (first n s after the block shows up), only with enemies on the field. */
function every(s: SimState, g: AugGim, id: string, secs: number): boolean {
  if (g.at[id] === undefined) g.at[id] = s.tick + A.secs(secs);
  if (s.tick < g.at[id] || !A.enemies(s).length) return false;
  g.at[id] = s.tick + A.secs(secs);
  return true;
}

// ---------------------------------------------------------------- per-enemy maps: cleaned once a second

augHook('tick', (s, ag) => {
  const g = ag.gm;
  if (!g || s.tick % 20) return;
  const live = new Set(s.enemies.filter((e) => e.hp > 0).map((e) => e.id));
  for (const m of [g.rift, g.riftCd, g.warpCd, g.fanSt]) for (const k of Object.keys(m)) if (!live.has(+k)) delete m[+k];
});

// ---------------------------------------------------------------- hits: rift, warp, musou, constellation, titan shake

augHook('hit', (s, ag, h, ev) => {
  const e = h.e;
  const st = ag.st;
  if (!(st.rift || st.warp || st.musou || st.constellation || st.titan)) return;
  const g = gim(ag);
  // 이간계: the hit enemy turns for a while (not bosses), each enemy once per cooldown
  if (st.rift > 0 && e.hp > 0 && movable(e) && s.tick >= (g.riftCd[e.id] ?? 0) && Object.keys(g.rift).length < GIM.rift.max) {
    g.rift[e.id] = s.tick + A.secs(GIM.rift.secs);
    g.riftCd[e.id] = s.tick + A.secs(GIM.rift.cd);
    ev.push({ e: 'augFx', k: 'rift', x: e.x, y: e.y });
  }
  // 축지법: v chance the enemy is sent n tiles back along its road (not bosses), each enemy once per cooldown
  if (st.warp > 0 && e.hp > 0 && movable(e) && s.tick >= (g.warpCd[e.id] ?? 0) && A.rand(s) < st.warp) {
    const x = e.x;
    const y = e.y;
    A.push(e, nv(ag, 'warp', 5), s);
    g.warpCd[e.id] = s.tick + A.secs(GIM.warp.cd);
    ev.push({ e: 'augFx', k: 'warp', x, y, x1: e.x, y1: e.y });
  }
  // 무쌍: a hit fills the gauge (not during the frenzy)
  if (st.musou > 0) musouAdd(s, ag, g, 1, ev);
  // 거인 장수: a grown general's crits shake the screen (at most once a second)
  if (st.titan > 0 && h.crit && h.src === 'arrow' && (g.c.titan ?? 0) >= GIM.titan.shakeAt && s.tick >= (g.at.shake ?? 0)) {
    g.at.shake = s.tick + A.secs(1);
    ev.push({ e: 'augFx', k: 'shake', x: e.x, y: e.y });
  }
  // 별자리: remember where arrows hit; 5 points -> the shape explodes
  if (st.constellation > 0 && ARROWS.has(h.src)) constellation(s, ag, g, e, ev);
});

// ---- 이간계: turned enemies hit their neighbours (x v of the general's hit per s), merged per neighbour
augHook('tick', (s, ag, ev) => {
  const v = sv(ag, 'rift');
  const g = ag.gm;
  if (v <= 0 || !g || s.tick % GIM.rift.every) return;
  const ids = Object.keys(g.rift).map(Number);
  if (!ids.length) return;
  const all = A.enemies(s);
  const acc = new Map<Enemy, number>();
  const m = (v * GIM.rift.every) / A.secs(1);
  for (const id of ids) {
    const t = all.find((e) => e.id === id);
    if (!t || g.rift[id] <= s.tick) {
      delete g.rift[id];
      continue;
    }
    for (const o of all) if (o !== t && Math.hypot(o.x - t.x, o.y - t.y) <= GIM.rift.r) acc.set(o, (acc.get(o) ?? 0) + m);
  }
  flush(s, acc, 'rift', ev, true);
});

// ---------------------------------------------------------------- kills: convert, musou, tame, streak

augHook('kill', (s, ag, e, _h, ev) => {
  const st = ag.st;
  if (!(st.convert || st.musou || st.tame || st.streak)) return;
  const g = gim(ag);
  // 귀순: every nth kill rises as an allied soldier walking back up the road
  if (st.convert > 0) {
    g.c.convert = (g.c.convert ?? 0) + 1;
    if (g.c.convert >= nv(ag, 'convert', 10)) {
      g.c.convert = 0;
      if (zoneRoom(ag) && ag.zn.filter((z) => z.k === 'convert').length < GIM.convert.max) {
        const ev2 = A.secs(GIM.convert.every);
        A.zone(s, { k: 'convert', x: e.x, y: e.y, a: e.dist, t: e.side, r: GIM.convert.r, m: st.convert, next: s.tick + 1, every: ev2, end: s.tick + A.secs(GIM.convert.secs) }, ev);
      }
    }
  }
  if (st.musou > 0) musouAdd(s, ag, g, GIM.musou.kill, ev);
  // 보스 길들이기: a killed boss fights for the general (one at a time)
  if (st.tame > 0 && e.tier === 'boss' && zoneRoom(ag) && !ag.zn.some((z) => z.k === 'tame'))
    A.zone(s, { k: 'tame', x: e.x, y: e.y, a: e.dist, t: e.side, r: GIM.tame.r, m: st.tame, next: s.tick + 1, every: A.secs(GIM.tame.every), end: s.tick + A.secs(GIM.tame.secs) }, ev);
  // 연쇄 처치: kills within 1 s of each other build the streak
  if (st.streak > 0) {
    const close = s.tick - (g.c.lastKill ?? -1e9) <= A.secs(GIM.streak.gap);
    g.c.streak = close ? Math.min(GIM.streak.max, (g.c.streak ?? 0) + 1) : 1;
    g.c.lastKill = s.tick;
    if (close && g.c.streak % 5 === 0) ev.push({ e: 'augFx', k: 'streak', x: e.x, y: e.y, n: g.c.streak });
  }
});

augHook('zone', (s, _ag, z, ev) => {
  if (z.k === 'convert') {
    // walks back up its road; hits the enemies it meets
    const p = geoOf(s).paths[z.t ?? 0] ?? geoOf(s).paths[0];
    z.a = Math.max(0, (z.a ?? 0) - (GIM.convert.speed * z.every) / A.secs(1));
    const q = pointAt(p, z.a);
    z.x = q.x;
    z.y = q.y;
    const acc = new Map<Enemy, number>();
    for (const e of A.near(s, z.x, z.y, z.r)) acc.set(e, z.m);
    flush(s, acc, 'convert', ev, true);
    if (z.a <= 0) z.end = s.tick;
  } else if (z.k === 'tame') {
    // walks its road toward the nearest enemy on it (either way), then fights where it stands
    if (z.a !== undefined) {
      let near: Enemy | undefined;
      for (const e of s.enemies) if (e.hp > 0 && e.side === z.t && (!near || Math.abs(e.dist - z.a) < Math.abs(near.dist - z.a))) near = e;
      const gap = near ? near.dist - z.a : 0;
      if (Math.abs(gap) > GIM.tame.reach * z.r) {
        z.a += Math.sign(gap) * Math.min(Math.abs(gap) - GIM.tame.reach * z.r, (GIM.tame.speed * z.every) / A.secs(1));
        const q = pointAt(geoOf(s).paths[z.t ?? 0] ?? geoOf(s).paths[0], z.a);
        z.x = q.x;
        z.y = q.y;
      }
    }
    const acc = new Map<Enemy, number>();
    for (const e of A.near(s, z.x, z.y, z.r)) acc.set(e, z.m);
    if (acc.size) ev.push({ e: 'augFx', k: 'tameHit', x: z.x, y: z.y, r: z.r, n: acc.size }); // (drawn: its strike)
    flush(s, acc, 'tame', ev, true);
  } else if (z.k === 'turret') {
    let best: Enemy | undefined;
    let bd = Infinity;
    for (const e of A.near(s, z.x, z.y, z.r)) {
      const d = Math.hypot(e.x - z.x, e.y - z.y);
      if (d < bd) ((bd = d), (best = e));
    }
    if (!best) return;
    A.hit(s, best, A.baseHit(s) * z.m, { src: 'turret', nf: true }, ev);
    ev.push({ e: 'augFx', k: 'turretShot', x: z.x, y: z.y, x1: best.x, y1: best.y });
  }
});

// ---------------------------------------------------------------- 무쌍

function musouAdd(s: SimState, ag: AugState, g: AugGim, k: number, ev: SimEvent[]) {
  if (s.tick < (g.at.musouEnd ?? 0)) return;
  g.c.musou = (g.c.musou ?? 0) + k;
  if (g.c.musou < GIM.musou.full) return;
  g.c.musou = 0;
  g.at.musouEnd = s.tick + A.secs(nv(ag, 'musou', 5));
  const p = A.pos(s);
  ev.push({ e: 'augFx', k: 'musou', x: p.x, y: p.y, n: g.at.musouEnd - s.tick });
}

augHook('speed', (s, ag) => {
  const v = sv(ag, 'musou');
  return v > 0 && ag.gm && s.tick < (ag.gm.at.musouEnd ?? 0) ? 1 + v : 1;
});

// ---------------------------------------------------------------- 별자리

function constellation(s: SimState, ag: AugState, g: AugGim, e: Enemy, ev: SimEvent[]) {
  if (s.tick < (g.at.cs ?? 0)) return;
  const cs = g.cs;
  for (let i = 0; i < cs.length; i += 2) if (Math.hypot(cs[i] - e.x, cs[i + 1] - e.y) < GIM.constellation.gap) return;
  cs.push(e.x, e.y);
  if (cs.length > GIM.constellation.keep * 2) cs.splice(0, 2);
  if (cs.length < GIM.constellation.points * 2) return;
  const pts: [number, number][] = [];
  for (let i = 0; i < cs.length; i += 2) pts.push([cs[i], cs[i + 1]]);
  const hull = convexHull(pts);
  g.cs = [];
  g.at.cs = s.tick + A.secs(GIM.constellation.cd);
  const acc = new Map<Enemy, number>();
  const v = sv(ag, 'constellation');
  for (const o of A.enemies(s)) if (inHull(hull, o.x, o.y, GIM.constellation.edge)) acc.set(o, v);
  for (let i = 0; i < hull.length; i++) {
    const [a, b] = [hull[i], hull[(i + 1) % hull.length]];
    ev.push({ e: 'augFx', k: 'constellation', x: a[0], y: a[1], x1: b[0], y1: b[1] });
  }
  flush(s, acc, 'constellation', ev, true);
}

/** Convex hull (monotone chain), counter-clockwise. */
export function convexHull(p: [number, number][]): [number, number][] {
  const pts = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of pts) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const hi: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const q = pts[i];
    while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

function segDist(px: number, py: number, a: number[], b: number[]): number {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const l2 = vx * vx + vy * vy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / l2)) : 0;
  return Math.hypot(px - (a[0] + vx * t), py - (a[1] + vy * t));
}

/** Inside the hull, or within `edge` tiles of its border. */
function inHull(h: [number, number][], x: number, y: number, edge: number): boolean {
  let inside = h.length >= 3;
  for (let i = 0; i < h.length; i++) {
    const a = h[i];
    const b = h[(i + 1) % h.length];
    if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) inside = false;
    if (segDist(x, y, a, b) <= edge) return true;
  }
  return inside;
}

// ---------------------------------------------------------------- round start: titan, kongming, chaos

augHook('round', (s, ag, ev) => {
  const st = ag.st;
  if (st.titan > 0) {
    const g = gim(ag);
    g.c.titan = Math.min(GIM.titan.max, (g.c.titan ?? 0) + 1);
    const p = A.pos(s);
    ev.push({ e: 'augFx', k: 'titan', x: p.x, y: p.y, n: Math.round((1 + g.c.titan * GIM.titan.size) * 100) });
  }
  if (st.kongming > 0) {
    const g = gim(ag);
    if (s.round - (g.at.fanRound ?? -1e9) >= nv(ag, 'kongming', 3)) {
      g.at.fanRound = s.round;
      g.at.fanArm = s.tick + A.secs(GIM.fan.delay); // (the round's enemies are on the road by then)
    }
  }
  if (st.chaos || ag.gm?.chaos) chaos(s, ag, ev);
});

/** 혼돈: last round's block out, this round's in (from the seed and the round: the same game, the same blocks). */
function chaos(s: SimState, ag: AugState, ev: SimEvent[]) {
  const g = gim(ag);
  if (g.chaos) {
    const [id, v, setN] = g.chaos;
    ag.st[id] = (ag.st[id] ?? 0) - v;
    if (Math.abs(ag.st[id]) < 1e-9) {
      delete ag.st[id];
      if (setN) delete ag.sn[id];
    }
    delete g.chaos;
  }
  const v = sv(ag, 'chaos');
  if (v <= 0) return;
  const R = keyed(seedOf(s), 'augchaos', s.round);
  const i = R.rng % CHAOS.length;
  const id = CHAOS[i];
  const b = AUG_BLOCK[id];
  const add = v * b.unit;
  ag.st[id] = (ag.st[id] ?? 0) + add;
  let setN = 0;
  if (b.n && ag.sn[id] === undefined) ((ag.sn[id] = Math.round((b.n[0] + b.n[1]) / 2)), (setN = 1));
  g.chaos = [id, add, setN];
  const p = A.pos(s);
  ev.push({ e: 'augFx', k: 'chaos', x: p.x, y: p.y, n: i });
}

// ---------------------------------------------------------------- every tick: kongming, gravity, swap, moon, drum, streak

augHook('tick', (s, ag, ev) => {
  const st = ag.st;
  if (!ag.gen || !(st.kongming || st.gravity || st.swap || st.moon || st.drum || st.streak)) return;
  const g = gim(ag);
  if (st.kongming > 0) fan(s, ag, g, ev);
  // 중력 반전: every n s all enemies walk backward v s (bosses half; unstoppable ones never)
  if (st.gravity > 0 && every(s, g, 'gravity', Math.max(nv(ag, 'gravity', 9), st.gravity + 1))) {
    for (const e of A.enemies(s)) {
      if (!free(e)) continue;
      const f = A.cc(s, e);
      if (f > 0) e.backTicks = Math.max(e.backTicks ?? 0, Math.max(1, Math.round(A.secs(st.gravity * (e.tier === 'boss' ? GIM.gravity.boss : 1)) * f)));
    }
    const c = A.castle(s);
    ev.push({ e: 'augFx', k: 'gravity', x: c.x, y: c.y, n: A.secs(st.gravity) });
  }
  if (st.swap > 0 && every(s, g, 'swap', nv(ag, 'swap', 8))) swap(s, ag, ev);
  if (st.moon > 0) moon(s, ag, g, ev);
  // 북소리: the drum keeps time - a volley at least every n ticks
  if (st.drum > 0 && ag.cd > nv(ag, 'drum', 9)) ag.cd = nv(ag, 'drum', 9);
  // 연쇄 처치: no kill for 1 s - the streak is gone
  if (g.c.streak && s.tick - (g.c.lastKill ?? 0) > A.secs(GIM.streak.gap)) g.c.streak = 0;
});

/** 공명의 부채: armed at the round start; then every enemy freezes (bosses shorter), its HP noted; when the freeze ends
 *  the damage it took meanwhile bursts again x v (capped). */
function fan(s: SimState, ag: AugState, g: AugGim, ev: SimEvent[]) {
  if (g.at.fanArm !== undefined && s.tick >= g.at.fanArm) {
    const all = A.enemies(s);
    if (!all.length) return;
    delete g.at.fanArm;
    g.at.fanEnd = s.tick + A.secs(GIM.fan.secs);
    g.fanSt = {};
    for (const e of all) {
      if (!free(e)) continue;
      A.stun(s, e, A.secs(e.tier === 'boss' ? GIM.fan.boss : GIM.fan.secs));
      g.fanSt[e.id] = e.hp;
    }
    const c = A.castle(s);
    ev.push({ e: 'augFx', k: 'fan', x: c.x, y: c.y, n: A.secs(GIM.fan.secs) });
  }
  if (g.at.fanEnd !== undefined && s.tick >= g.at.fanEnd) {
    delete g.at.fanEnd;
    const v = sv(ag, 'kongming');
    const base = A.baseHit(s);
    for (const e of A.enemies(s)) {
      const hp0 = g.fanSt[e.id];
      if (hp0 === undefined) continue;
      const lost = Math.max(0, hp0 - e.hp);
      if (lost <= 0) continue;
      A.hit(s, e, Math.min(lost * v, base * GIM.fan.cap), { src: 'kongming', nf: true, crit: false }, ev);
      ev.push({ e: 'augFx', k: 'fanBurst', x: e.x, y: e.y });
    }
    g.fanSt = {};
  }
}

/** 체력 바꾸기: the strongest and the weakest (not bosses) swap HP ratios (only when it helps), then both take x v. */
function swap(s: SimState, ag: AugState, ev: SimEvent[]) {
  const list = A.enemies(s).filter((e) => e.tier !== 'boss' && e.maxHp > 0);
  if (list.length < 2) return;
  let a = list[0];
  let b = list[0];
  for (const e of list) {
    if (e.hp > a.hp || (e.hp === a.hp && e.id < a.id)) a = e;
    if (e.hp < b.hp || (e.hp === b.hp && e.id < b.id)) b = e;
  }
  if (a === b) return;
  const ra = a.hp / a.maxHp;
  const rb = b.hp / b.maxHp;
  if (ra > rb) {
    a.hp = Math.max(1, Math.round(rb * a.maxHp));
    b.hp = Math.max(1, Math.round(ra * b.maxHp));
  }
  ev.push({ e: 'augFx', k: 'swap', x: a.x, y: a.y, x1: b.x, y1: b.y });
  const base = A.baseHit(s) * sv(ag, 'swap');
  A.hit(s, a, base, { src: 'swap' }, ev);
  A.hit(s, b, base, { src: 'swap' }, ev);
}

/** 달 떨어뜨리기: once a boss round, ~3 s after a boss shows up, a moon falls on it (everything within its reach). */
function moon(s: SimState, ag: AugState, g: AugGim, ev: SimEvent[]) {
  if (g.at.moon !== s.round) {
    const boss = A.enemies(s).find((e) => e.tier === 'boss');
    if (!boss) return;
    g.at.moon = s.round;
    g.at.moonFall = s.tick + A.secs(GIM.moon.delay);
    g.moonT = boss.id;
    g.at.moonX = boss.x;
    g.at.moonY = boss.y;
    ev.push({ e: 'augFx', k: 'moonWarn', x: boss.x, y: boss.y, r: GIM.moon.r, n: A.secs(GIM.moon.delay) });
    return;
  }
  if (g.at.moonFall === undefined) return;
  const t = s.enemies.find((e) => e.id === g.moonT && e.hp > 0);
  if (t) ((g.at.moonX = t.x), (g.at.moonY = t.y));
  if (s.tick < g.at.moonFall) return;
  delete g.at.moonFall;
  const x = g.at.moonX;
  const y = g.at.moonY;
  const acc = new Map<Enemy, number>();
  for (const e of A.near(s, x, y, GIM.moon.r)) acc.set(e, sv(ag, 'moon'));
  ev.push({ e: 'augFx', k: 'moon', x, y, r: GIM.moon.r });
  flush(s, acc, 'moon', ev, false);
}

// ---------------------------------------------------------------- the castle hit: rewind

augHook('leak', (s, ag, leaker, ev) => {
  const v = sv(ag, 'rewind');
  if (v <= 0) return 1;
  const g = gim(ag);
  if (g.at.rewind === s.round) return 1;
  g.at.rewind = s.round;
  // every enemy goes back the road it walked in the last v s (its speed x v s); bosses / unstoppable ones never
  const t = A.secs(v);
  for (const e of A.enemies(s)) if (e !== leaker && movable(e)) A.push(e, enemySpeed(e) * t, s);
  const c = A.castle(s);
  ev.push({ e: 'augFx', k: 'rewind', x: c.x, y: c.y, n: t });
  return 0; // (that hit refunded)
});

// ---------------------------------------------------------------- volleys: mirror, drum, streak

augHook('volley', (s, ag, targets, ev) => {
  const st = ag.st;
  if (!(st.mirror || st.drum || st.streak)) return;
  // 거울 궁수: an archer at the general's place mirrored across the map shoots the same targets (no shapes)
  if (st.mirror > 0) {
    const p = A.pos(s);
    const geo = geoOf(s);
    const from = { x: geo.width - p.x, y: geo.height - p.y };
    for (const t of targets) if (t.hp > 0) A.shoot(s, from, t, { m: st.mirror, k: 'mirror' }, ev);
  }
  const g = st.drum > 0 || st.streak > 0 ? gim(ag) : undefined;
  // 북소리: count the beats; the next volley is the heavy one on every 4th
  if (g && st.drum > 0) {
    g.c.beat = (g.c.beat ?? 0) + 1;
    g.c.drumOn = g.c.beat % GIM.drum.heavy === GIM.drum.heavy - 1 ? 1 : 0;
    if (g.c.beat % GIM.drum.heavy === 0) {
      const p = A.pos(s);
      ev.push({ e: 'augFx', k: 'drum', x: p.x, y: p.y });
    }
  }
  // 연쇄 처치: +v arrows per streak step (fractions carry)
  if (g && st.streak > 0 && g.c.streak) {
    g.c.saf = (g.c.saf ?? 0) + g.c.streak * st.streak;
    const n = Math.min(GIM.streak.arrows, Math.floor(g.c.saf));
    g.c.saf -= Math.floor(g.c.saf);
    if (n <= 0) return;
    const used = new Set(targets.map((t) => t.id));
    const from = A.pos(s);
    for (let i = 0; i < n; i++) {
      const t = A.target(s, used) ?? targets[0];
      if (!t || t.hp <= 0) break;
      used.add(t.id);
      A.shoot(s, from, t, { m: 1, k: 'arrow' }, ev);
    }
  }
});

augHook('shot', (_s, ag, sh) => {
  if (sh.k === 'arrow' && !sh.nf && ag.gm?.c.drumOn && sv(ag, 'drum') > 0) sh.m *= 1 + sv(ag, 'drum');
});

// ---------------------------------------------------------------- shots that miss: turret

augHook('land', (s, ag, sh, e, ev) => {
  const v = sv(ag, 'turret');
  if (v <= 0 || e || sh.k !== 'arrow' || sh.nf) return;
  if (!zoneRoom(ag) || ag.zn.filter((z) => z.k === 'turret').length >= GIM.turret.max) return; // (full: none planted)
  A.zone(s, { k: 'turret', x: sh.tx, y: sh.ty, r: GIM.turret.range, m: v, next: s.tick + 1, every: A.secs(GIM.turret.every), end: s.tick + A.secs(nv(ag, 'turret', 6)) }, ev);
});

// ---------------------------------------------------------------- multipliers: titan, inverse

augHook('mult', (s, ag, h) => {
  let k = 1;
  const ti = sv(ag, 'titan');
  if (ti > 0 && h.src === 'arrow') k *= 1 + ti * (ag.gm?.c.titan ?? 0);
  const inv = sv(ag, 'inverse');
  if (inv > 0 && ARROWS.has(h.src)) {
    const g = gim(ag);
    if (g.c.invT !== s.tick) ((g.c.invT = s.tick), (g.c.invN = A.enemies(s).length));
    k *= 1 + inv * (1 - Math.min(1, (g.c.invN ?? 0) / GIM.inverse.full));
  }
  return k;
});

// ---------------------------------------------------------------- picks: wish, gambler

augHook('pick', (s, ag, card, ev) => {
  if (!card) return;
  if (has(card, 'wish')) ag.q.wish = (ag.q.wish ?? 0) + 1; // (src/sim/aug.ts: the augWish command spends it)
  if (has(card, 'gambler')) ag.q.gamble = (ag.q.gamble ?? 0) + 1; // (src/sim/aug.ts: openOffer skips, then pays 2 prisms)
  // 인중여포: 여포 rides out from the road's start and stays all game (one; outside the zone cap: he is never dropped)
  if (has(card, 'lubu') && !ag.zn.some((z) => z.k === 'lubu')) {
    const q = pointAt(geoOf(s).paths[0], 0);
    const z = { k: 'lubu', x: q.x, y: q.y, a: 0, n: 1, r: GIM.lubu.r, m: 0, next: s.tick + 1, every: 1, end: Number.MAX_SAFE_INTEGER, h: s.tick + A.secs(GIM.lubu.every) };
    ag.zn.push(z);
    ev.push({ e: 'augZone', k: z.k, x: z.x, y: z.y, r: z.r, end: z.end });
  }
});

// ---------------------------------------------------------------- 인중여포: 신화 여포's ride (src/sim/sim.ts rideStep) on the road

augHook('zone', (s, ag, z, ev) => {
  if (z.k !== 'lubu') return;
  const path = geoOf(s).paths[0];
  const r = { d: z.a ?? 0, dir: z.n };
  rideStep(r, 0, path.length, GIM.lubu.speed / A.secs(1), A.enemies(s), GIM.lubu.follow, GIM.lubu.chase);
  z.a = r.d;
  z.n = r.dir;
  const q = pointAt(path, r.d);
  z.x = q.x;
  z.y = q.y;
  if (s.tick < (z.h ?? 0)) return;
  z.h = s.tick + A.secs(GIM.lubu.every);
  const m = sv(ag, 'lubu') * (1 + GIM.lubu.perTier * (ag.syn?.summon ?? 0));
  const acc = new Map<Enemy, number>();
  for (const e of A.near(s, z.x, z.y, z.r)) acc.set(e, m);
  if (!acc.size) return;
  ev.push({ e: 'augFx', k: 'lubuHit', x: z.x, y: z.y, n: acc.size });
  flush(s, acc, 'lubu', ev, true);
});
