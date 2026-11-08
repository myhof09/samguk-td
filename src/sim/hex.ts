// 축성: the hex field's ways. Pure and deterministic like the rest of the sim; only types come from sim.ts.
//
// Blocked hexes = walls and units on the field. Two distance fields over the OPEN hexes, rebuilt only when the blocked
// set changes (a small cache keyed by that set: derived data, never part of the state):
// - `castle`: steps to the castle hex (-1 = no open way from there); a way only counts when it never steps up (back
//   toward the flag): sideways and down only, so a wall in front makes enemies strike instead of turning back;
// - `block`: steps to the nearest open hex next to a blocker (where a cut-off enemy stands to attack it), and per such
//   hex the blocker it attacks.
// An enemy walks from hex centre to hex centre: downhill on `castle` while it has a way, else downhill on `block`, then
// it attacks. Neighbour order breaks ties the same way everywhere (downward first).

import type { HexGrid } from './map';
import type { Enemy, SimState } from './sim';

export interface HexField {
  key: string;
  blocked: Uint8Array; // 1 = wall or unit
  castle: Int16Array; // steps to the castle hex, -1 = no open way
  block: Int16Array; // steps to the nearest hex next to a blocker, -1 = none reachable
  target: Int16Array; // per open hex next to a blocker: the blocker it attacks (-1 = none)
}

/** Neighbour order for walking and attacking: down first (SE, SW), then sideways, then up. */
const ORDER = [2, 3, 0, 1, 4, 5];

/** The open neighbours of a hex in walking order (nb is E, W, SE, SW, NE, NW; edge hexes have fewer). */
function ordered(h: HexGrid, c: number): number[] {
  const row = h.rc[c][1];
  const out: number[] = [];
  // re-derive each neighbour's direction from its position (the stored list skips missing ones)
  const dir = (n: number) => {
    const nr = h.rc[n][1];
    if (nr === row) return h.cells[n].x > h.cells[c].x ? 0 : 1;
    const right = h.cells[n].x > h.cells[c].x;
    return nr > row ? (right ? 2 : 3) : right ? 4 : 5;
  };
  const by = new Map(h.nb[c].map((n) => [dir(n), n]));
  for (const d of ORDER) {
    const n = by.get(d);
    if (n !== undefined) out.push(n);
  }
  return out;
}

const NB = new WeakMap<HexGrid, number[][]>();
/** Each hex's neighbours in walking order (built once per grid). */
export function hexNeighbours(h: HexGrid): number[][] {
  let nb = NB.get(h);
  if (!nb) NB.set(h, (nb = h.cells.map((_, c) => ordered(h, c))));
  return nb;
}

/** The blocked hexes now: walls still standing and units on the field. */
export function blockedCells(s: SimState): number[] {
  const out: number[] = [];
  for (const w of s.walls ?? []) out.push(w.cell);
  for (const u of s.units) if (u.cell >= 0) out.push(u.cell);
  return out.sort((a, b) => a - b);
}

let cache: HexField | null = null;
let cacheGrid: HexGrid | null = null;

/** The distance fields for the field's blocked hexes now (rebuilt when they changed). */
export function hexField(s: SimState, h: HexGrid): HexField {
  const list = blockedCells(s);
  const key = list.join(',');
  if (cache && cacheGrid === h && cache.key === key) return cache;
  const n = h.cells.length;
  const nb = hexNeighbours(h);
  const blocked = new Uint8Array(n);
  for (const c of list) blocked[c] = 1;
  const castle = new Int16Array(n).fill(-1);
  const block = new Int16Array(n).fill(-1);
  const target = new Int16Array(n).fill(-1);
  // castle field: BFS from the castle hex over open hexes
  let q = [h.castleCell];
  castle[h.castleCell] = 0;
  while (q.length) {
    const next: number[] = [];
    // (o -> c must not be a step up: enemies never walk back toward the flag; a way that needs it does not count)
    for (const c of q) for (const o of nb[c]) if (!blocked[o] && castle[o] < 0 && h.rc[o][1] <= h.rc[c][1]) ((castle[o] = castle[c] + 1), next.push(o));
    q = next;
  }
  // block field: from every open hex that touches a blocker (its target: the first blocker in walking order)
  q = [];
  for (let c = 0; c < n; c++) {
    if (blocked[c]) continue;
    const b = nb[c].find((o) => blocked[o]);
    if (b !== undefined) ((block[c] = 0), (target[c] = b), q.push(c));
  }
  while (q.length) {
    const next: number[] = [];
    for (const c of q) for (const o of nb[c]) if (!blocked[o] && block[o] < 0) ((block[o] = block[c] + 1), next.push(o));
    q = next;
  }
  cache = { key, blocked, castle, block, target };
  cacheGrid = h;
  return cache;
}

/** The next hex from c toward the castle (or toward the nearest blocker when cut off); -1 = stay (attack or stuck). */
export function nextHex(h: HexGrid, f: HexField, c: number): number {
  const nb = hexNeighbours(h)[c];
  if (f.castle[c] > 0) return nb.find((o) => f.castle[o] === f.castle[c] - 1 && h.rc[o][1] >= h.rc[c][1]) ?? -1;
  if (f.castle[c] === 0) return -1; // (the castle hex: the castle itself is next)
  if (f.block[c] > 0) return nb.find((o) => !f.blocked[o] && f.block[o] === f.block[c] - 1) ?? -1;
  return -1;
}

/** One step back from c (away from the castle): the open neighbour one step farther, or -1. */
function prevHex(h: HexGrid, f: HexField, c: number): number {
  if (f.castle[c] < 0) return -1;
  return hexNeighbours(h)[c].find((o) => f.castle[o] === f.castle[c] + 1) ?? -1;
}

/**
 * The point `delta` tiles along an enemy's way from where it is now (forward: hex centres toward the castle; back:
 * the hex it came from, then farther from the castle). Stops where the way ends.
 */
export function hexAlong(s: SimState, h: HexGrid, castlePt: { x: number; y: number }, e: Enemy, delta: number): { x: number; y: number } {
  const f = hexField(s, h);
  let x = e.x;
  let y = e.y;
  let left = Math.abs(delta);
  let to = delta >= 0 ? (e.hc ?? -1) : (e.pc ?? -1);
  for (let guard = 0; left > 0 && guard < 64; guard++) {
    const p = to === -2 ? castlePt : to >= 0 ? h.cells[to] : null; // (-2: the castle itself)
    if (!p) break;
    const dx = p.x - x;
    const dy = p.y - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= left) {
      x += (dx / d) * left;
      y += (dy / d) * left;
      break;
    }
    x = p.x;
    y = p.y;
    left -= d;
    if (to < 0) break;
    to = delta >= 0 ? (f.castle[to] === 0 ? -2 : nextHex(h, f, to)) : prevHex(h, f, to);
  }
  return { x, y };
}
