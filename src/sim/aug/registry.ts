// 증강 개인: where the block modules hook into the engine (src/sim/aug.ts). A module (src/sim/aug/*.ts) imports only
// this file and calls augHook at its top level; the engine runs every hook of a kind in registration order. The engine
// hands its helpers in through AUG_API (set by src/sim/aug.ts before any game runs: no import cycle).
//
// Determinism: hooks may only use the sim state, the tick clock (s.tick) and api.rand (the general's own RNG). No
// Math.random, no Date, no object identity order.

import type { Enemy, SimEvent, SimState } from '../sim';
import type { AugHit, AugShot, AugState, AugZone } from './types';

export interface AugApi {
  /** Deal damage to an enemy as the general (crit, conditionals, amp, armor, credit, kill, on-hit hooks unless h.nf). */
  hit(s: SimState, e: Enemy, base: number, o: { src: string; elem?: AugHit['elem']; nf?: boolean; crit?: boolean }, ev: SimEvent[]): AugHit | null;
  /** Fire an arrow (capped: past AUG.caps.shots it lands at once). */
  shoot(s: SimState, from: { x: number; y: number }, target: Enemy, shot: Partial<AugShot> & { m: number; k: AugShot['k'] }, ev: SimEvent[]): void;
  /** Start a big effect (capped: past AUG.caps.zones it acts once at once and is gone). */
  zone(s: SimState, z: AugZone, ev: SimEvent[]): void;
  /** The general's hit (황충's attack, the augments' attack bonuses): the base of every multiplier. */
  baseHit(s: SimState): number;
  /** Alive, targetable enemies (spawned, not hidden / crumbled). */
  enemies(s: SimState): Enemy[];
  /** Alive enemies within r of (x, y), in wave order (a bucket grid: cheap). */
  near(s: SimState, x: number, y: number, r: number): Enemy[];
  /** The nearest alive enemy closer than r, not in skip (ties: the lower id). */
  nearest(s: SimState, x: number, y: number, r: number, skip?: Set<number>): Enemy | undefined;
  /** The next target by the player's toggle (맨 앞 / 체력 높은 적 / 보스), not in `skip` if possible. */
  target(s: SimState, skip?: Set<number>): Enemy | undefined;
  rand(s: SimState): number; // [0, 1) from the general's RNG
  pos(s: SimState): { x: number; y: number }; // the general's place
  castle(s: SimState): { x: number; y: number };
  secs(x: number): number; // seconds -> ticks
  cc(s: SimState, e: Enemy): number; // crowd-control strength [0, 1] of one more use on e (AUG.cc: weaker on repeat, 0 = immune now); counts the use
  stun(s: SimState, e: Enemy, ticks: number): void; // a stun / freeze through cc (nothing if immune)
  slow(e: Enemy, strength: number, ticks: number, ev: SimEvent[], kind?: 'slow' | 'stun'): void;
  amp(e: Enemy, src: string, v: number, ticks: number): void;
  push(e: Enemy, tiles: number, s?: SimState): void; // back along its road (not past its start); with s: its place updated now
}

export const AUG_API = {} as AugApi;

/** A block moved an enemy outside the movement step (knock back, pulls): call AUG_GRID.moved(e) after its x / y
 *  changed - the engine's enemy grid follows (not game state). */
export const AUG_GRID = { moved: (_e: Enemy) => {} };

type Hooks = {
  /** a multiplier for a hit about to land (conditionals): return the factor (1 = none) */
  mult: (s: SimState, ag: AugState, h: AugHit) => number;
  /** after a hit landed (not for secondary hits with nf) */
  hit: (s: SimState, ag: AugState, h: AugHit, ev: SimEvent[]) => void;
  /** an enemy the general killed */
  kill: (s: SimState, ag: AugState, e: Enemy, h: AugHit, ev: SimEvent[]) => void;
  /** a volley is fired (targets: the arrows' targets in order); add shapes / extra shots */
  volley: (s: SimState, ag: AugState, targets: Enemy[], ev: SimEvent[]) => void;
  /** a shot about to fly (change its fields: pierce, bounce, kind, ...) */
  shot: (s: SimState, ag: AugState, shot: AugShot) => void;
  /** a shot landed on its target (after the hit) */
  land: (s: SimState, ag: AugState, shot: AugShot, e: Enemy | undefined, ev: SimEvent[]) => void;
  /** every running tick (timers, big effects) */
  tick: (s: SimState, ag: AugState, ev: SimEvent[]) => void;
  /** a zone acts (its block's module handles its own k) */
  zone: (s: SimState, ag: AugState, z: AugZone, ev: SimEvent[]) => void;
  /** a round starts (after the offer for the last one is queued) */
  round: (s: SimState, ag: AugState, ev: SimEvent[]) => void;
  /** an enemy got through: return the factor on its castle damage (curses) */
  leak: (s: SimState, ag: AugState, e: Enemy, ev: SimEvent[]) => number;
  /** attack speed factor (1 = none) */
  speed: (s: SimState, ag: AugState) => number;
  /** a card was picked (quests that start counting, one-off effects) */
  pick: (s: SimState, ag: AugState, card: string, ev: SimEvent[]) => void;
};

export const HOOKS: { [K in keyof Hooks]: Hooks[K][] } = { mult: [], hit: [], kill: [], volley: [], shot: [], land: [], tick: [], zone: [], round: [], leak: [], speed: [], pick: [] };

export function augHook<K extends keyof Hooks>(kind: K, fn: Hooks[K]) {
  HOOKS[kind].push(fn as never);
}

/** A block's summed v (0 when not picked) and its n (`d` when none). */
export const sv = (ag: AugState, id: string): number => ag.st[id] ?? 0;
export const nv = (ag: AugState, id: string, d: number): number => ag.sn[id] ?? d;
