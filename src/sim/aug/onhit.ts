// 증강 개인 blocks: burn (적벽 spread), link (연환계), critbolt, corpse, frost (freeze at 3, shatter), poison (burst at 10),
// mark, armorbreak, knock, stun, chain, bleed, overkill; the element amps fireup / frostup / poisonup / boltup and the
// hidden 3-card sets and two-tag combos. Hooks: ./registry.ts (augHook); helpers: AUG_API. Contract: docs/augment-solo.md.
//
// Per-enemy state lives in plain maps on ag (ag.bn, ag.ps, ...: AugState), keyed by enemy id, cleaned when it is gone.
// Every secondary hit is nf (no on-hit procs of procs) and has no crit roll of its own.

import { AUG } from '../../../config/augment';
import type { Enemy, SimEvent, SimState } from '../sim';
import { AUG_CARD } from '../aug';
import { AUG_API as A, augHook, nv, sv } from './registry';
import type { AugHit, AugState } from './types';

type Elem = NonNullable<AugHit['elem']>;

// ---- what each block means (the cards carry the power)
const BURN = { secs: 3, every: 10, spread: 1.5 }; // burn ticks every 10 sim ticks; a burning death spreads within 1.5 tiles
const FROST = { slow: 0.3, slowSecs: 2, freezeAt: 3, freezeSecs: 1, shatterR: 1.5 };
const POISON = { burstAt: 10, secs: 4, spreadR: 2.5 }; // a stack lives 4 s; a burst deals the stacks' damage for 4 s
const CORPSE = { r: 1.5, boss: 0.1, cap: 2 };
const CHAIN = { every: 4, jumps: 2, r: 4 };
const CRITBOLT = { jumps: 3 };
const ARMOR = { max: 5, secs: 4 };
const STUN = { secs: 0.5 };
const BLEED = { secs: 3 };
const SET_NEED = AUG.setNeed; // cards of one element tag for its hidden set

// hidden element sets: 3 picked cards with the same tag. Recorded in ag.q.set<Name> = 1 (the UI shows set progress from
// ag.q.tag<Name> = the number of picked cards with the tag).
const SETS: { tag: Elem; q: string; n: string }[] = [
  { tag: 'fire', q: 'setFire', n: 'tagFire' }, // burns spread twice as far, burn +50%
  { tag: 'frost', q: 'setFrost', n: 'tagFrost' }, // freezes last 2x, a shatter hits around
  { tag: 'poison', q: 'setPoison', n: 'tagPoison' }, // a poison burst spreads stacks to neighbours
  { tag: 'bolt', q: 'setBolt', n: 'tagBolt' }, // every lightning chain +2 jumps
];
const SET = { fireSpread: 2, fireBurn: 1.5, frostFreeze: 2, boltJumps: 2 };
// two-tag combos: need COMBO_NEED picked cards of each tag
const COMBO_NEED = 2;
const COMBOS: { a: Elem; b: Elem; q: string }[] = [
  { a: 'fire', b: 'frost', q: 'comboSteam' }, // 증기 폭발: a freeze bursts into steam
  { a: 'poison', b: 'bolt', q: 'comboToxic' }, // lightning detonates the poison
  { a: 'fire', b: 'bolt', q: 'comboIgnite' }, // lightning sets enemies burning
];
const STEAM = { r: 2, m: 1.5 };
const IGNITE_DPS = 0.12; // the burn lightning sets without a burn card (x the hit per s)

const on = (ag: AugState, q: string) => (ag.q[q] ?? 0) > 0;

/** Recount the picked cards' tags and unlock the sets / combos (they are never lost). */
function syncSets(ag: AugState) {
  if (ag.q.setSync === ag.cards.length) return;
  ag.q.setSync = ag.cards.length;
  const cnt: Record<string, number> = {};
  for (const id of ag.cards) for (const t of AUG_CARD[id]?.tags ?? []) cnt[t] = (cnt[t] ?? 0) + 1;
  for (const S of SETS) {
    ag.q[S.n] = Math.max(ag.q[S.n] ?? 0, cnt[S.tag] ?? 0);
    if ((cnt[S.tag] ?? 0) >= SET_NEED) ag.q[S.q] = 1;
  }
  for (const C of COMBOS) if ((cnt[C.a] ?? 0) >= COMBO_NEED && (cnt[C.b] ?? 0) >= COMBO_NEED) ag.q[C.q] = 1;
}

// ---- helpers
/** One secondary hit: nf, no crit roll. */
const sec = (s: SimState, e: Enemy, base: number, src: string, ev: SimEvent[], elem?: Elem) => A.hit(s, e, base, { src, nf: true, crit: false, ...(elem ? { elem } : {}) }, ev);

/** At most AUG.caps.blasts area effects per tick. */
function blast(s: SimState, ag: AugState): boolean {
  if (ag.q.blastT !== s.tick) ((ag.q.blastT = s.tick), (ag.q.blastN = 0));
  if ((ag.q.blastN ?? 0) >= AUG.caps.blasts) return false;
  ag.q.blastN++;
  return true;
}

function ignite(s: SimState, ag: AugState, e: Enemy, dps: number, ticks = A.secs(BURN.secs)) {
  if (e.hp <= 0 || dps <= 0) return;
  const bn = (ag.bn ??= {});
  const o = bn[e.id];
  bn[e.id] = [o ? Math.max(o[0], dps) : dps, Math.max(o ? o[1] : 0, s.tick + ticks)];
}

function nearestOther(s: SimState, from: { x: number; y: number }, skip: Set<number>, r: number): Enemy | undefined {
  let best: Enemy | undefined;
  let bd = r;
  for (const e of A.enemies(s)) {
    if (skip.has(e.id)) continue;
    const d = Math.hypot(e.x - from.x, e.y - from.y);
    if (d < bd || (d === bd && best && e.id < best.id)) ((bd = d), (best = e));
  }
  return best;
}

/** Lightning from an enemy: `jumps` more enemies one after another, each x m of `base`. */
function lightning(s: SimState, ag: AugState, from: Enemy, jumps: number, base: number, ev: SimEvent[]) {
  if (on(ag, 'setBolt')) jumps += SET.boltJumps;
  const hit = new Set<number>([from.id]);
  let at: { x: number; y: number } = from;
  for (let i = 0; i < jumps; i++) {
    const t = nearestOther(s, at, hit, CHAIN.r);
    if (!t) break;
    hit.add(t.id);
    ev.push({ e: 'augFx', k: 'bolt', x: at.x, y: at.y, x1: t.x, y1: t.y });
    at = { x: t.x, y: t.y };
    sec(s, t, base, 'bolt', ev, 'bolt');
    if (t.hp <= 0) continue;
    if (on(ag, 'comboIgnite')) ignite(s, ag, t, Math.max(sv(ag, 'burn'), IGNITE_DPS) * A.baseHit(s) * (on(ag, 'setFire') ? SET.fireBurn : 1));
    if (on(ag, 'comboToxic') && ag.ps?.[t.id]) poisonBurst(s, ag, t, ev);
  }
}

function poisonBurst(s: SimState, ag: AugState, e: Enemy, ev: SimEvent[]) {
  const p = ag.ps?.[e.id];
  if (!p) return;
  delete ag.ps![e.id];
  if (!blast(s, ag)) return;
  ev.push({ e: 'augFx', k: 'poison', x: e.x, y: e.y, r: POISON.spreadR, n: p[0] });
  if (on(ag, 'setPoison')) {
    // the set: half the stacks (and their damage) go to each neighbour
    const half = Math.max(1, Math.floor(p[0] / 2));
    for (const o of A.near(s, e.x, e.y, POISON.spreadR)) {
      if (o.id === e.id) continue;
      const q = ((ag.ps ??= {})[o.id] ??= [0, 0, 0]);
      q[0] += half;
      q[1] += p[1] / 2;
      q[2] = Math.max(q[2], s.tick + A.secs(POISON.secs));
    }
  }
  if (e.hp > 0) sec(s, e, p[1] * POISON.secs, 'poison', ev, 'poison');
}

function steam(s: SimState, ag: AugState, e: Enemy, base: number, ev: SimEvent[]) {
  if (!blast(s, ag)) return;
  ev.push({ e: 'augFx', k: 'steam', x: e.x, y: e.y, r: STEAM.r });
  for (const o of A.near(s, e.x, e.y, STEAM.r)) sec(s, o, base * STEAM.m, 'steam', ev, 'fire');
}

// ---- element amps + mark
augHook('mult', (_s, ag, h) => {
  let k = 1;
  if (h.elem === 'fire') k *= 1 + sv(ag, 'fireup');
  else if (h.elem === 'frost') k *= 1 + sv(ag, 'frostup');
  else if (h.elem === 'poison') k *= 1 + sv(ag, 'poisonup');
  else if (h.elem === 'bolt') k *= 1 + sv(ag, 'boltup');
  if (ag.mk === h.e.id) k *= 1 + sv(ag, 'mark');
  return k;
});

// ---- mark: bounce / pierce prefer the marked enemy
augHook('shot', (s, ag, sh) => {
  if (ag.mk === undefined || !sh.hit?.length || sh.hit.includes(ag.mk) || sh.t === ag.mk) return;
  const m = A.enemies(s).find((e) => e.id === ag.mk);
  if (!m || Math.hypot(m.x - sh.x, m.y - sh.y) > 4.5) return;
  const d = Math.hypot(m.x - sh.x, m.y - sh.y);
  sh.t = m.id;
  sh.tx = m.x;
  sh.ty = m.y;
  sh.at = s.tick + Math.max(1, Math.round((d / AUG.arrowSpeed) * A.secs(1)));
});

// ---- on every hit of an arrow (not secondary hits)
augHook('hit', (s, ag, h, ev) => {
  syncSets(ag);
  const e = h.e;
  const base = h.base;
  const alive = e.hp > 0;

  // burn (적벽)
  const burn = sv(ag, 'burn');
  if (burn > 0 && alive) ignite(s, ag, e, burn * base * (on(ag, 'setFire') ? SET.fireBurn : 1));

  // frost: slows, the 3rd hit freezes, a frozen enemy hit again shatters
  const frost = sv(ag, 'frost');
  if (frost > 0 && alive) {
    const fz = (ag.fz ??= {});
    const fzu = (ag.fzu ??= {});
    if ((fzu[e.id] ?? 0) > s.tick) {
      delete fzu[e.id];
      ev.push({ e: 'augFx', k: 'shatter', x: e.x, y: e.y, r: on(ag, 'setFrost') ? FROST.shatterR : 0 });
      sec(s, e, base * frost, 'shatter', ev, 'frost');
      if (on(ag, 'setFrost') && blast(s, ag)) for (const o of A.near(s, e.x, e.y, FROST.shatterR)) if (o.id !== e.id) sec(s, o, base * frost, 'shatter', ev, 'frost');
    } else {
      A.slow(e, FROST.slow, A.secs(FROST.slowSecs), ev);
      fz[e.id] = (fz[e.id] ?? 0) + 1;
      if (fz[e.id] >= FROST.freezeAt) {
        fz[e.id] = 0;
        const t = A.secs(FROST.freezeSecs) * (on(ag, 'setFrost') ? SET.frostFreeze : 1);
        A.slow(e, 0, t, ev, 'stun');
        fzu[e.id] = s.tick + t;
        ev.push({ e: 'augFx', k: 'freeze', x: e.x, y: e.y });
        if (on(ag, 'comboSteam')) steam(s, ag, e, base, ev);
      }
    }
  }

  // poison: each hit a stack; at 10 it bursts
  const poison = sv(ag, 'poison');
  if (poison > 0 && alive) {
    const p = ((ag.ps ??= {})[e.id] ??= [0, 0, 0]);
    p[0]++;
    p[1] += poison * base;
    p[2] = s.tick + A.secs(POISON.secs);
    if (p[0] >= POISON.burstAt) poisonBurst(s, ag, e, ev);
  }

  // armor break: +v damage taken per stack
  const ab = sv(ag, 'armorbreak');
  if (ab > 0 && alive) {
    const o = ((ag.ab ??= {})[e.id] ??= [0, 0]);
    o[0] = Math.min(ARMOR.max, o[0] + 1);
    o[1] = s.tick + A.secs(ARMOR.secs);
    A.amp(e, 'augab', o[0] * ab, A.secs(ARMOR.secs));
  }

  // knock back / stun (not bosses)
  const knock = sv(ag, 'knock');
  if (knock > 0 && alive && e.tier !== 'boss') A.push(e, knock, s);
  const stun = sv(ag, 'stun');
  if (stun > 0 && alive && e.tier !== 'boss' && A.rand(s) < stun) A.slow(e, 0, A.secs(STUN.secs), ev, 'stun');

  // bleed
  const bleed = sv(ag, 'bleed');
  if (bleed > 0 && alive) {
    const o = ((ag.bl ??= {})[e.id] ??= [0, 0, e.dist]);
    o[0] = Math.max(o[0], bleed * base);
    o[1] = s.tick + A.secs(BLEED.secs);
  }

  // link (연환계): damage to one linked enemy goes to the others
  const link = sv(ag, 'link');
  if (link > 0 && ag.lk?.includes(e.id)) {
    for (const id of ag.lk) {
      if (id === e.id) continue;
      const o = s.enemies.find((x) => x.id === id && x.hp > 0);
      if (o) A.hit(s, o, base * link, { src: 'link', nf: true, crit: h.crit }, ev);
    }
  }

  // lightning: a crit (critbolt), every 4th hit (chain)
  const cb = sv(ag, 'critbolt');
  if (cb > 0 && h.crit) lightning(s, ag, e, CRITBOLT.jumps, base * cb, ev);
  const ch = sv(ag, 'chain');
  if (ch > 0) {
    ag.q.chainN = (ag.q.chainN ?? 0) + 1;
    if (ag.q.chainN % CHAIN.every === 0) lightning(s, ag, e, CHAIN.jumps, base * ch, ev);
  }
});

// ---- kills
augHook('kill', (s, ag, e, _h, ev) => {
  // burn: a burning death spreads the burn
  const b = ag.bn?.[e.id];
  if (b) {
    delete ag.bn![e.id];
    if (blast(s, ag)) {
      const r = BURN.spread * (on(ag, 'setFire') ? SET.fireSpread : 1);
      for (const o of A.near(s, e.x, e.y, r)) ignite(s, ag, o, b[0]);
      ev.push({ e: 'augFx', k: 'burn', x: e.x, y: e.y, r });
    }
  }
  // corpse explosion: v of its max HP around (a boss: x0.1)
  const corpse = sv(ag, 'corpse');
  if (corpse > 0 && blast(s, ag)) {
    // (at most CORPSE.cap x the general's hit: a share of the enemy's HP must not chain through any HP - 육항's lesson)
    const dmg = Math.min(e.maxHp * corpse, A.baseHit(s) * CORPSE.cap) * (e.tier === 'boss' ? CORPSE.boss : 1);
    ev.push({ e: 'augFx', k: 'corpse', x: e.x, y: e.y, r: CORPSE.r });
    for (const o of A.near(s, e.x, e.y, CORPSE.r)) if (o.id !== e.id) sec(s, o, dmg, 'corpse', ev);
  }
  // overkill: the part past its HP (capped at its max HP: execute) goes to the nearest enemy
  const ok = sv(ag, 'overkill');
  if (ok > 0) {
    const over = Math.min(Math.max(0, -e.hp), e.maxHp, A.baseHit(s) * CORPSE.cap); // (never more than a few of the general's hits)
    if (over > 0 && blast(s, ag)) {
      const t = nearestOther(s, e, new Set([e.id]), 99);
      if (t) {
        ev.push({ e: 'augFx', k: 'overkill', x: e.x, y: e.y, x1: t.x, y1: t.y });
        sec(s, t, over * ok, 'overkill', ev);
      }
    }
  }
  // mark / link: a dead one is replaced on the next beat
  if (ag.mk === e.id) delete ag.mk;
  if (ag.lk) ag.lk = ag.lk.filter((id) => id !== e.id);
});

// ---- timers (sim clock)
augHook('tick', (s, ag, ev) => {
  const t = s.tick;
  // the damage over time, 2 beats a second
  if (t % BURN.every === 0) {
    const sec2 = BURN.every / A.secs(1);
    let ids: Map<number, Enemy> | undefined;
    const alive = () => (ids ??= new Map(s.enemies.map((e) => [e.id, e])));
    if (ag.bn)
      for (const k of Object.keys(ag.bn)) {
        const id = Number(k);
        const o = ag.bn[id];
        const e = alive().get(id);
        if (!o || !e || e.hp <= 0 || o[1] <= t) {
          delete ag.bn[id];
          continue;
        }
        sec(s, e, o[0] * sec2, 'burn', ev, 'fire');
      }
    if (ag.ps)
      for (const k of Object.keys(ag.ps)) {
        const id = Number(k);
        const o = ag.ps[id];
        const e = alive().get(id);
        if (!o || !e || e.hp <= 0 || o[2] <= t) {
          delete ag.ps[id];
          continue;
        }
        sec(s, e, o[1] * sec2, 'poison', ev, 'poison');
      }
    if (ag.bl)
      for (const k of Object.keys(ag.bl)) {
        const id = Number(k);
        const o = ag.bl[id];
        const e = alive().get(id);
        if (!o || !e || e.hp <= 0 || o[1] <= t) {
          delete ag.bl[id];
          continue;
        }
        if (e.dist > o[2] + 0.01) sec(s, e, o[0] * sec2, 'bleed', ev);
        o[2] = e.dist;
      }
  }
  // every second: housekeeping, the mark, the links
  if (t % A.secs(1) === 0) {
    const live = new Map(s.enemies.filter((e) => e.hp > 0).map((e) => [e.id, e]));
    for (const m of [ag.bn, ag.ps, ag.ab, ag.bl, ag.fz, ag.fzu] as (Record<number, unknown> | undefined)[])
      if (m) for (const k of Object.keys(m)) if (!live.has(Number(k))) delete m[Number(k)];
    for (const [id, until] of Object.entries(ag.fzu ?? {})) if (until <= t) delete ag.fzu![Number(id)];
    for (const [id, o] of Object.entries(ag.ab ?? {})) if (o[1] <= t) delete ag.ab![Number(id)];
    const strongest = (skip: Set<number>) => {
      let best: Enemy | undefined;
      for (const e of live.values()) if (!skip.has(e.id) && (!best || e.hp > best.hp || (e.hp === best.hp && e.id < best.id))) best = e;
      return best;
    };
    if (sv(ag, 'mark') > 0 && (ag.mk === undefined || !live.has(ag.mk))) {
      const m = strongest(new Set());
      if (m) ag.mk = m.id;
      else delete ag.mk;
    }
    const n = nv(ag, 'link', 0);
    if (sv(ag, 'link') > 0 && n > 0) {
      const lk = (ag.lk ?? []).filter((id) => live.has(id));
      const skip = new Set(lk);
      while (lk.length < n) {
        const m = strongest(skip);
        if (!m) break;
        lk.push(m.id);
        skip.add(m.id);
      }
      ag.lk = lk;
    }
  }
});
