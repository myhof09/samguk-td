// 증강 개인 blocks: 연노 burst, 화살비 rain, giant (growing giant arrow), 쌍궁 twin, 초선차전 store.
// Hooks: ./registry.ts (augHook); helpers: AUG_API. Contract: docs/augment-solo.md.

import { AUG } from '../../../config/augment';
import { AUG_API as A, augHook, nv, sv } from './registry';
import type { SimEvent, SimState } from '../sim';
import type { AugShot, AugState } from './types';

// what each shape means (numbers that are part of the block's meaning; the cards carry the power)
const BURST = { shots: 3, gap: 3, rampPerSec: 0.02, rampMax: 0.5 }; // 연노: 3 arrows 3 ticks apart; attack speed +2% / s of the round, up to +50%
const RAIN = { r: 2, mult: 2 }; // 화살비: area radius (tiles); the area's drops merge into one hit of x mult per enemy
const GIANT = { width: 0.7, grow: 0.15, over: 3 }; // giant: line half-width; +15% damage per tile flown; flies on 3 tiles past the target
const TWIN = { dx: 0.6 }; // 쌍궁: the second bow stands this far beside the first
const STORE = { r: 99 }; // 초선차전: the stored arrows spread over every enemy

let spawning = false; // our own extra arrows must not count as "the nth arrow"

// (a 그림자 궁수 arrow turns with the general's: the clone copies rain / giant at its own x v)
const isPrimary = (sh: AugShot) => (sh.k === 'arrow' || sh.k === 'shadow') && !sh.nf && !sh.hit && !spawning;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

// ---- a primary arrow turns into burst / rain / giant
augHook('shot', (_s, ag, sh) => {
  if (!isPrimary(sh)) return;
  const own = sh.k === 'shadow' ? sh.m : 1; // (the clone's own x v)
  const burst = sv(ag, 'burst');
  if (burst > 0) sh.m = own * burst;
  const gn = nv(ag, 'giant', 0);
  if (gn > 0 && ag.shotN % gn === 0) {
    sh.k = 'giant';
    sh.m = own * sv(ag, 'giant') * (1 + GIANT.grow * Math.hypot(sh.tx - sh.x, sh.ty - sh.y));
    return;
  }
  const rn = nv(ag, 'rain', 0);
  if (rn > 0 && ag.shotN % rn === 0) {
    sh.k = 'rain';
    sh.m = own * sv(ag, 'rain') * RAIN.mult;
  }
});

// ---- 연노: the volley's other 2 arrows of the burst; 쌍궁: the second bow
augHook('volley', (s, ag, targets, ev) => {
  const burst = sv(ag, 'burst');
  const twin = sv(ag, 'twin');
  if (burst <= 0 && twin <= 0) return;
  const from = A.pos(s);
  if (burst > 0) {
    spawning = true;
    for (const t of targets)
      for (let i = 1; i < BURST.shots; i++) {
        const d = dist(from, t);
        A.shoot(s, from, t, { m: burst, k: 'arrow', at: s.tick + i * BURST.gap + Math.max(1, Math.round((d / AUG.arrowSpeed) * A.secs(1))) }, ev);
      }
    spawning = false;
    ev.push({ e: 'augFx', k: 'burst', x: from.x, y: from.y, n: BURST.shots });
  }
  if (twin > 0) {
    const used = new Set(targets.map((t) => t.id));
    const t = A.target(s, used);
    if (t) {
      const b = { x: from.x + TWIN.dx, y: from.y };
      A.shoot(s, b, t, { m: twin, k: 'twin' }, ev);
      ev.push({ e: 'augFx', k: 'twin', x: b.x, y: b.y });
    }
  }
});
augHook('speed', (s, ag) => (sv(ag, 'burst') > 0 ? 1 + Math.min(BURST.rampMax, (s.roundTick / A.secs(1)) * BURST.rampPerSec) : 1));

// ---- landings: rain, giant, store
augHook('land', (s, ag, sh, e, ev) => {
  if (sh.k === 'rain') {
    const cx = e?.x ?? sh.tx;
    const cy = e?.y ?? sh.ty;
    const base = A.baseHit(s) * sh.m;
    for (const o of A.near(s, cx, cy, RAIN.r)) if (!(sh.hit ?? []).includes(o.id)) A.hit(s, o, base, { src: 'rain', nf: true, crit: false }, ev);
    ev.push({ e: 'augFx', k: 'rain', x: cx, y: cy, r: RAIN.r });
  }
  if (sh.k === 'giant') {
    // the line from the bow through the target and on; every enemy on it, more damage the farther it flew
    const dx = sh.tx - sh.x;
    const dy = sh.ty - sh.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const total = len + GIANT.over;
    const v = sv(ag, 'giant');
    const base = A.baseHit(s);
    for (const o of A.enemies(s)) {
      if (e && o.id === e.id) continue;
      const px = o.x - sh.x;
      const py = o.y - sh.y;
      const along = px * ux + py * uy;
      if (along < 0 || along > total) continue;
      if (Math.abs(px * uy - py * ux) > GIANT.width) continue;
      A.hit(s, o, base * v * (1 + GIANT.grow * along), { src: 'giant', nf: true, crit: false }, ev);
    }
    ev.push({ e: 'augFx', k: 'giant', x: sh.x, y: sh.y, x1: sh.x + ux * total, y1: sh.y + uy * total });
  }
  // 초선차전: every arrow that hit is stored; at n they all come back
  const need = nv(ag, 'store', 0);
  if (need > 0 && e && sh.k !== 'store') {
    ag.q.stored = (ag.q.stored ?? 0) + 1;
    if (ag.q.stored >= need) {
      ag.q.stored -= need;
      fireStore(s, ag, need, ev);
    }
  }
});

function fireStore(s: SimState, ag: AugState, n: number, ev: SimEvent[]) {
  const v = sv(ag, 'store');
  const list = A.enemies(s)
    .filter((e) => e.hp > 0)
    .sort((a, b) => b.dist - a.dist || a.id - b.id);
  if (!list.length) return;
  const from = A.pos(s);
  const room = Math.max(0, AUG.caps.shots - ag.sh.length);
  const fly = Math.min(n, room);
  for (let i = 0; i < fly; i++) A.shoot(s, from, list[i % list.length], { m: v, k: 'store', nf: 1 }, ev);
  const rest = n - fly; // past the cap: dealt at once as one merged hit
  if (rest > 0) A.hit(s, list[0], A.baseHit(s) * v * rest, { src: 'store', nf: true, crit: false }, ev);
  ev.push({ e: 'augFx', k: 'store', x: from.x, y: from.y, r: STORE.r, n });
}
