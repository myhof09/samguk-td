// 증강 개인 blocks: burn (적벽 spread), link (연환계), critbolt, corpse, frost (freeze at 3, shatter), poison (burst at 10),
// mark, armorbreak, knock, stun, chain, bleed, overkill; the element amps fireup / frostup / poisonup / boltup and the
// element synergy / combo blocks (synfire, synfrost, synpoison, synbolt, steam, toxic, ignite). Hooks: ./registry.ts
// (augHook); helpers: AUG_API. Contract: docs/augment-solo.md.
//
// Per-enemy state lives in plain maps on ag (ag.bn, ag.ps, ...: AugState), keyed by enemy id, cleaned when it is gone.
// Every secondary hit is nf (no on-hit procs of procs) and has no crit roll of its own.

import { AUG } from '../../../config/augment';
import type { Enemy, SimEvent, SimState } from '../sim';
import { AUG_API as A, augHook, nv, sv } from './registry';
import type { AugHit, AugState } from './types';

type Elem = NonNullable<AugHit['elem']>;

// ---- what each block means (the cards carry the power)
const BURN = { secs: 3, every: 10, spread: 1.5, hitCap: 5 }; // burn ticks every 10 sim ticks; a burning death spreads within 1.5 tiles
// (burn / bleed take the hit at most hitCap x the general's hit: a merged late hit of dozens of arrows is one burn of a few)
// frost (2026-12-09): a long freeze, rarely - 6 stacks freeze an enemy solid 2.5 s (the 4th shows a crust); tier 3: the
// frozen one also slows those behind it
const FROST = { slow: 0.3, slowSecs: 2, freezeAt: 6, crustAt: 4, freezeSecs: 2.5, shatterR: 1.5, behindR: 1.5, behindSlow: 0.5 };
// fire (2026-12-09): a burning death spreads to at most n of the nearest (tier 3: nT3, 1.3x as far), each generation
// x decay of the burn, at most maxGen generations, no re-lighting by a spread for relight s
const FIRE = { decay: 0.6, maxGen: 3, n: 3, nT3: 5, farT3: 1.3, relight: 2 };
// freeze / stagger on one enemy (2026-12-09): each use x step of the last, none after max within window s; a boss takes
// x bossFreeze / x bossStagger; nothing during the safety rush (no build holds a wave)
const HOLD = { max: 3, window: 4, step: 0.5, bossFreeze: 0.15, bossStagger: 0.1 };
// lightning (2026-12-09): a short stagger - every chain / crit bolt hit, and an arrow hit by chance (by the bolt tier)
const STAGGER = { secs: 0.25, chance: [0, 0.1, 0.2, 0.3] };
const POISON = { burstAt: 10, secs: 4, spreadR: 2.5, hitCap: 2, slow: 0.15, bossSlow: 0.5, ampPer: 0.01, ampCap: 0.1, ampPerT3: 0.015, ampCapT3: 0.18, weakAt: 3 };
// poison clouds (2026-12-09): a poisoned death leaves one on the road for secs s (tier 3: rT3 wide); whoever walks in
// takes `stacks` stacks once; at most max clouds (a new one near another merges, past max the nearest is refreshed)
const CLOUD = { r: 1.1, rT3: 1.35, secs: 4, stacks: 1, max: 12 }; // a stack lives 4 s; a burst deals the stacks' damage for 4 s
// (a stack's power: v of the hit, the hit counted at most hitCap x the general's hit - a merged late hit of many arrows
// must not make one stack worth dozens of arrows; at most burstAt stacks; stacks a burst gives away never burst a
// neighbour on their own, so a crowd does not chain: the +19 rounds of poison tier 3)
const CORPSE = { r: 1.5, boss: 0.1, cap: 2 };
const CHAIN = { every: 4, jumps: 2, r: 4 };
const CRITBOLT = { jumps: 3 };
const ARMOR = { max: 5, secs: 4 };
const STUN = { secs: 0.5 };
const BLEED = { secs: 3 };
// the element synergies (src/sim/aug/synergy.ts, config AUG_SYNERGY / AUG_COMBOS) give these blocks:
//   synfire (burn x(1+v), a burning death spreads 2x as far), synfrost (freezes x(1+v) longer, a shatter hits around),
//   synpoison (a burst gives v of its stacks to neighbours), synbolt (+v jumps), steam (a freeze bursts into steam x v),
//   toxic (lightning detonates poison), ignite (lightning sets enemies burning at v of the hit per s)
const SYN = { fireSpread: 2 };
const STEAM = { r: 2 };

const has = (ag: AugState, id: string) => sv(ag, id) > 0;
/** A hit as the base of a poison stack / burn / bleed: at most cap x the general's hit (merged hits of many arrows). */
const capBase = (s: SimState, base: number, cap: number) => Math.min(base, A.baseHit(s) * cap);
const burnK = (ag: AugState) => 1 + sv(ag, 'synfire');
/** A tag's active synergy tier (0-3). */
const tierOf = (ag: AugState, tag: string) => (ag.syn as Record<string, number> | undefined)?.[tag] ?? 0;

/** A freeze / stagger: weaker on each repeat within HOLD.window, none past HOLD.max; bosses far less; never in the rush.
 *  Returns the ticks held (0: immune now). */
function hold(s: SimState, ag: AugState, e: Enemy, ticks: number, bossK: number, kind: 'ec' | 'es' = 'ec'): number {
  if (s.rush || e.hp <= 0) return 0;
  const ec = (ag[kind] ??= {}); // (freezes and staggers counted apart: lightning never uses up frost's freezes)
  let o = ec[e.id];
  if (!o || o[1] <= s.tick) o = ec[e.id] = [0, s.tick + A.secs(HOLD.window)];
  if (o[0] >= HOLD.max) return 0;
  const t = Math.max(1, Math.round(ticks * HOLD.step ** o[0] * (e.tier === 'boss' ? bossK : 1)));
  o[0]++;
  e.stunTicks = Math.max(e.stunTicks ?? 0, t);
  return t;
}

/** Lightning's stagger: a very short stop (and a jolt to see). */
export function stagger(s: SimState, ag: AugState, e: Enemy, ev: SimEvent[]) {
  if (hold(s, ag, e, A.secs(STAGGER.secs), HOLD.bossStagger, 'es')) ev.push({ e: 'augFx', k: 'jolt', x: e.x, y: e.y });
}

/** Poison weakens: slower, and more damage taken from everything (by its stacks, capped; tier 3 more). */
function weaken(_s: SimState, ag: AugState, e: Enemy, stacks: number, ev: SimEvent[]) {
  const t3 = tierOf(ag, 'poison') >= 3;
  A.amp(e, 'augpsn', Math.min(t3 ? POISON.ampCapT3 : POISON.ampCap, stacks * (t3 ? POISON.ampPerT3 : POISON.ampPer)), A.secs(POISON.secs));
  A.slow(e, POISON.slow * (e.tier === 'boss' ? POISON.bossSlow : 1), A.secs(1), ev);
}

/** A poison cloud where a poisoned enemy died (merged into one near it; past CLOUD.max the nearest is refreshed). */
function cloud(s: SimState, ag: AugState, x: number, y: number, per: number, ev: SimEvent[]) {
  const r = tierOf(ag, 'poison') >= 3 ? CLOUD.rT3 : CLOUD.r;
  const end = s.tick + A.secs(CLOUD.secs);
  const pc = (ag.pc ??= []);
  const near = pc.find((c) => Math.hypot(c.x - x, c.y - y) < c.r);
  if (near) {
    near.end = end;
    near.per = Math.max(near.per, per);
    near.r = Math.min(r * 1.4, near.r + 0.15);
    return;
  }
  if (pc.length >= CLOUD.max) {
    let best = pc[0];
    for (const c of pc) if (Math.hypot(c.x - x, c.y - y) < Math.hypot(best.x - x, best.y - y)) best = c;
    Object.assign(best, { x, y, r, end, per, hit: [] });
  } else pc.push({ x, y, r, end, per, hit: [] });
  ev.push({ e: 'augFx', k: 'pcloud', x, y, r });
}

// ---- helpers
/** One secondary hit: nf, no crit roll. */
const sec = (s: SimState, e: Enemy, base: number, src: string, ev: SimEvent[], elem?: Elem) => A.hit(s, e, base, { src, nf: true, crit: false, elem }, ev);

/** At most AUG.caps.blasts area effects per tick. */
function blast(s: SimState, ag: AugState): boolean {
  if (ag.q.blastT !== s.tick) ((ag.q.blastT = s.tick), (ag.q.blastN = 0));
  if ((ag.q.blastN ?? 0) >= AUG.caps.blasts) return false;
  ag.q.blastN++;
  return true;
}

function ignite(s: SimState, ag: AugState, e: Enemy, dps: number, ticks = A.secs(BURN.secs), gen = 0, spread = false) {
  if (e.hp <= 0 || dps <= 0) return;
  if (spread) {
    const t0 = ag.bns?.[e.id];
    if (t0 !== undefined && s.tick - t0 < A.secs(FIRE.relight)) return; // (a spread does not light it again so soon)
    (ag.bns ??= {})[e.id] = s.tick;
  }
  const bn = (ag.bn ??= {});
  const o = bn[e.id];
  bn[e.id] = [o ? Math.max(o[0], dps) : dps, Math.max(o ? o[1] : 0, s.tick + ticks), o ? Math.min(o[2] ?? 0, gen) : gen];
}

const nearestOther = (s: SimState, from: { x: number; y: number }, skip: Set<number>, r: number): Enemy | undefined => A.nearest(s, from.x, from.y, r, skip);

/** Lightning from an enemy: `jumps` more enemies one after another, each x m of `base`. */
function lightning(s: SimState, ag: AugState, from: Enemy, jumps: number, base: number, ev: SimEvent[]) {
  jumps += Math.floor(sv(ag, 'synbolt'));
  const hit = new Set<number>([from.id]);
  stagger(s, ag, from, ev);
  let at: { x: number; y: number } = from;
  for (let i = 0; i < jumps; i++) {
    const t = nearestOther(s, at, hit, CHAIN.r);
    if (!t) break;
    hit.add(t.id);
    ev.push({ e: 'augFx', k: 'bolt', x: at.x, y: at.y, x1: t.x, y1: t.y });
    at = { x: t.x, y: t.y };
    sec(s, t, base, 'bolt', ev, 'bolt');
    if (t.hp <= 0) continue;
    stagger(s, ag, t, ev);
    if (has(ag, 'ignite')) ignite(s, ag, t, Math.max(sv(ag, 'burn'), sv(ag, 'ignite')) * A.baseHit(s) * burnK(ag));
    if (has(ag, 'toxic') && ag.ps?.[t.id]) poisonBurst(s, ag, t, ev);
  }
}

function poisonBurst(s: SimState, ag: AugState, e: Enemy, ev: SimEvent[]) {
  const p = ag.ps?.[e.id];
  if (!p) return;
  delete ag.ps![e.id];
  if (!blast(s, ag)) return;
  ev.push({ e: 'augFx', k: 'poison', x: e.x, y: e.y, r: POISON.spreadR, n: p[0] });
  const share = sv(ag, 'synpoison');
  if (share > 0) {
    // the synergy: a share of the stacks (and their damage) goes to each neighbour
    const half = Math.max(1, Math.floor(p[0] * share));
    const per = p[1] / Math.max(1, p[0]); // (one stack's damage)
    for (const o of A.near(s, e.x, e.y, POISON.spreadR)) {
      if (o.id === e.id) continue;
      const q = ((ag.ps ??= {})[o.id] ??= [0, 0, 0]);
      const add = Math.max(0, Math.min(half, POISON.burstAt - 1 - q[0])); // (never up to a burst: no chain through a crowd)
      q[0] += add;
      q[1] += per * add;
      q[2] = Math.max(q[2], s.tick + A.secs(POISON.secs));
    }
  }
  if (e.hp > 0) sec(s, e, p[1] * POISON.secs, 'poison', ev, 'poison');
}

function steam(s: SimState, ag: AugState, e: Enemy, base: number, ev: SimEvent[]) {
  if (!blast(s, ag)) return;
  ev.push({ e: 'augFx', k: 'steam', x: e.x, y: e.y, r: STEAM.r });
  for (const o of A.near(s, e.x, e.y, STEAM.r)) sec(s, o, base * sv(ag, 'steam'), 'steam', ev, 'fire');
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
  const e = h.e;
  const base = h.base;
  const alive = e.hp > 0;

  // burn (적벽)
  const burn = sv(ag, 'burn');
  if (burn > 0 && alive) ignite(s, ag, e, burn * capBase(s, base, BURN.hitCap) * burnK(ag));

  // frost: slows, the 3rd hit freezes, a frozen enemy hit again shatters
  const frost = sv(ag, 'frost');
  if (frost > 0 && alive) {
    const fz = (ag.fz ??= {});
    const fzu = (ag.fzu ??= {});
    if ((fzu[e.id] ?? 0) > s.tick) {
      delete fzu[e.id];
      ev.push({ e: 'augFx', k: 'shatter', x: e.x, y: e.y, r: has(ag, 'synfrost') ? FROST.shatterR : 0 });
      sec(s, e, base * frost, 'shatter', ev, 'frost');
      if (has(ag, 'synfrost') && blast(s, ag)) for (const o of A.near(s, e.x, e.y, FROST.shatterR)) if (o.id !== e.id) sec(s, o, base * frost, 'shatter', ev, 'frost');
    } else {
      A.slow(e, FROST.slow, A.secs(FROST.slowSecs), ev);
      fz[e.id] = (fz[e.id] ?? 0) + 1;
      if (fz[e.id] === FROST.crustAt) ev.push({ e: 'augFx', k: 'crust', x: e.x, y: e.y });
      if (fz[e.id] >= FROST.freezeAt) {
        fz[e.id] = 0;
        const t = hold(s, ag, e, Math.round(A.secs(FROST.freezeSecs) * (1 + sv(ag, 'synfrost'))), HOLD.bossFreeze);
        if (t) {
          fzu[e.id] = s.tick + t;
          ev.push({ e: 'augFx', k: 'freeze', x: e.x, y: e.y, n: t });
          // tier 3: the frozen one blocks - those right behind it slow down while it stands
          if (tierOf(ag, 'frost') >= 3) for (const o of A.near(s, e.x, e.y, FROST.behindR)) if (o.id !== e.id && o.dist < e.dist) A.slow(o, FROST.behindSlow, t, ev);
          if (has(ag, 'steam')) steam(s, ag, e, base, ev);
        }
      }
    }
  }

  // poison: each hit a stack; at 10 it bursts
  const poison = sv(ag, 'poison');
  if (poison > 0 && alive) {
    const p = ((ag.ps ??= {})[e.id] ??= [0, 0, 0]);
    p[0] = Math.min(POISON.burstAt, p[0] + 1);
    p[1] = Math.min(p[1] + poison * capBase(s, base, POISON.hitCap), poison * A.baseHit(s) * POISON.hitCap * POISON.burstAt);
    p[2] = s.tick + A.secs(POISON.secs);
    weaken(s, ag, e, p[0], ev);
    if (p[0] === POISON.weakAt) ev.push({ e: 'augFx', k: 'weak', x: e.x, y: e.y });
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
  if (stun > 0 && alive && e.tier !== 'boss' && A.rand(s) < stun) A.stun(s, e, A.secs(STUN.secs));

  // bleed
  const bleed = sv(ag, 'bleed');
  if (bleed > 0 && alive) {
    const o = ((ag.bl ??= {})[e.id] ??= [0, 0, e.dist]);
    o[0] = Math.max(o[0], bleed * capBase(s, base, BURN.hitCap));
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

  // lightning's stagger on an arrow hit, by chance (the bolt tier)
  const bt = Math.min(3, tierOf(ag, 'bolt'));
  if (bt > 0 && alive && A.rand(s) < STAGGER.chance[bt]) stagger(s, ag, e, ev);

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
    const gen = b[2] ?? 0;
    if (gen < FIRE.maxGen && blast(s, ag)) {
      // it bursts: the nearest few catch fire, each generation weaker
      const t3 = tierOf(ag, 'fire') >= 3;
      const r = BURN.spread * (has(ag, 'synfire') ? SYN.fireSpread : 1) * (t3 ? FIRE.farT3 : 1);
      const near = A.near(s, e.x, e.y, r)
        .filter((o) => o.id !== e.id && o.hp > 0)
        .sort((p, q) => Math.hypot(p.x - e.x, p.y - e.y) - Math.hypot(q.x - e.x, q.y - e.y) || p.id - q.id)
        .slice(0, t3 ? FIRE.nT3 : FIRE.n);
      ev.push({ e: 'augFx', k: 'burn', x: e.x, y: e.y, r });
      for (const o of near) {
        ignite(s, ag, o, b[0] * FIRE.decay, undefined, gen + 1, true);
        ev.push({ e: 'augFx', k: 'fireJump', x: e.x, y: e.y, x1: o.x, y1: o.y });
      }
    }
  }
  // poison: a poisoned death leaves a cloud on the road
  const pz = ag.ps?.[e.id];
  if (pz && pz[0] > 0) cloud(s, ag, e.x, e.y, pz[1] / pz[0], ev);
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
    if (ag.pc?.length) {
      // the clouds: whoever walks in is poisoned once (CLOUD.stacks stacks of the cloud's strength)
      ag.pc = ag.pc.filter((c) => c.end > t);
      for (const c of ag.pc)
        for (const o of A.near(s, c.x, c.y, c.r)) {
          if (o.hp <= 0 || c.hit.includes(o.id)) continue;
          c.hit.push(o.id);
          const q = ((ag.ps ??= {})[o.id] ??= [0, 0, 0]);
          const add = Math.max(0, Math.min(CLOUD.stacks, POISON.burstAt - 1 - q[0])); // (a cloud never bursts anyone)
          q[0] += add;
          q[1] += c.per * add;
          q[2] = Math.max(q[2], t + A.secs(POISON.secs));
          if (q[0] > 0) weaken(s, ag, o, q[0], ev);
        }
      if (t % A.secs(1) === 0) for (const c of ag.pc) ev.push({ e: 'augFx', k: 'pcloud', x: c.x, y: c.y, r: c.r }); // (the screen keeps it while it lasts)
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
    for (const m of [ag.bn, ag.ps, ag.ab, ag.bl, ag.fz, ag.fzu, ag.bns, ag.ec, ag.es] as (Record<number, unknown> | undefined)[])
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
