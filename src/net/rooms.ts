// Rooms on demand (pure; used by the Lobby DO, tested in Node). Up to MAX_ROOMS rooms (web: 방 1-NET.webRooms): 방 만들기 takes the
// lowest free number with the chosen mode; a room with nobody in it (no player, no spectator, no game) closes after
// EMPTY_CLOSE_MS and frees its number. The registry lives in the Lobby DO's memory and storage (one key per room,
// written when a room is created / closed or its stored status changes; never per message).
// Daily budget guard (src/net/budget.ts): over it, one room may run a game at a time and no second room is created.

import { easyField, modeField, NET, seatsOfMode, type RoomInfo, type RoomMode } from './protocol';

import { EDITION } from '../edition';

// the rooms at once of this build's edition (every edition has the public room list; onestore also its matches)
export const MAX_ROOMS = NET.rooms[EDITION];
export const EMPTY_CLOSE_MS = 30_000;
export const ROOMS_FULL = '방이 모두 만들어졌습니다. 빈 방이 생기면 다시 시도해 주세요.';
export const ROOMS_BUDGET = '오늘은 사용량이 많아 방을 1개만 열 수 있어요';

export type Rooms = Record<number, RoomInfo>;

/** The lowest free room number, 0 = all MAX_ROOMS exist. */
export function freeSlot(rooms: Rooms): number {
  for (let n = 1; n <= MAX_ROOMS; n++) if (!rooms[n]) return n;
  return 0;
}

/** A new room: waiting, nobody in it yet (closes if its creator never comes). */
export function newRoom(room: number, mode: RoomMode, now: number, easy = false): RoomInfo {
  const n = seatsOfMode(mode);
  return { room, round: 0, playing: false, seated: 0, freeSeats: n, spectators: 0, names: Array.from({ length: n }, () => ''), ...modeField(mode), ...easyField(easy), emptySince: now };
}

export const isEmptyRoom = (r: RoomInfo) => !r.playing && r.seated === 0 && r.spectators === 0;

// A report is a billed request and the round is what changes most (every ~30 s per room, only for the "N라운드" on the
// start screen): a report with nothing else new waits this long. Anything else (seats, start, end) goes at once.
export const ROUND_REPORT_MS = 5 * 60_000; // (2026-12-10: 2 -> 5 min, fewer lobby calls)
// A playing room reports at the first round change after ROUND_REPORT_MS: heard from this recently, it is alive.
export const REPORT_FRESH_MS = ROUND_REPORT_MS + 60_000;

const withoutRound = (r: RoomInfo) => JSON.stringify({ ...r, round: 0 });

/** Does this status go to the Lobby? `last`: what it was last told, at `lastAt` (null = nothing yet, or that report failed). */
export function reportDue(last: RoomInfo | null, lastAt: number, info: RoomInfo, now: number): boolean {
  if (!last || withoutRound(last) !== withoutRound(info)) return true;
  return last.round !== info.round && now - lastAt >= ROUND_REPORT_MS;
}

/** The Lobby woke up: is this stored room worth asking whether it is alive? Not when empty (its close timer does that) or playing and just heard from. */
export function needsVerify(r: RoomInfo, now: number): boolean {
  if (r.emptySince !== undefined) return false;
  return !(r.playing && r.seen !== undefined && now - r.seen < REPORT_FRESH_MS);
}

/** The rooms still to ask once the verify time has come; the set is emptied then, also when all of them have closed
 *  meanwhile (left in it, they would re-arm the Lobby's alarm every second). */
export function takeVerify(verify: Set<number>, verifyAt: number, rooms: Rooms, now: number): number[] {
  if (now < verifyAt) return [];
  const ask = [...verify].filter((n) => rooms[n]);
  verify.clear();
  return ask;
}

/** A room's reported status, with the time it became empty kept (still empty), set (just emptied) or cleared. */
export function withEmptySince(prev: RoomInfo | undefined, info: RoomInfo, now: number): RoomInfo {
  const { emptySince: _, ...rest } = info;
  if (!isEmptyRoom(info)) return rest;
  return { ...rest, emptySince: prev?.emptySince ?? now };
}

/** Rooms empty for EMPTY_CLOSE_MS or longer. */
export function dueToClose(rooms: Rooms, now: number): number[] {
  return Object.values(rooms)
    .filter((r) => r.emptySince !== undefined && isEmptyRoom(r) && now - r.emptySince >= EMPTY_CLOSE_MS)
    .map((r) => r.room);
}

/** When the next empty room closes (0 = none waiting). */
export function nextCloseAt(rooms: Rooms): number {
  let at = 0;
  for (const r of Object.values(rooms)) if (r.emptySince !== undefined && isEmptyRoom(r) && (!at || r.emptySince + EMPTY_CLOSE_MS < at)) at = r.emptySince + EMPTY_CLOSE_MS;
  return at;
}

/**
 * A room object's own close check - its alarm (persisted: it survives a deploy / restart / eviction), or a wake-up
 * with nobody connected. `emptyAt`: when it last became empty (stored; 0 = unknown, e.g. lost): keep = a game runs or
 * someone is connected; wait = not 30 s yet; close = empty and no game: close and tell the lobby.
 */
export function roomWakeAction(st: { started: boolean; connected: number; emptyAt: number }, now: number): 'keep' | 'wait' | 'close' {
  if (st.started || st.connected > 0) return 'keep';
  if (st.emptyAt && now - st.emptyAt < EMPTY_CLOSE_MS) return 'wait';
  return 'close';
}

/**
 * The lobby after asking room n to close: closed -> its entry goes; busy (someone is there) -> listed, the room's
 * own close timer tells the lobby later; unreachable (restarting, failed) -> its entry goes too (a room in use reports
 * again and is listed again), never left behind with no timer.
 */
export function afterCloseAsk(rooms: Rooms, n: number, result: 'closed' | 'busy' | 'error'): Rooms {
  const out = { ...rooms };
  if (!out[n]) return out;
  if (result === 'busy') {
    const { emptySince: _, ...rest } = out[n];
    out[n] = rest;
  } else delete out[n];
  return out;
}

/** A room shown with nobody in it this long is asked once whether it is really alive (when the list is requested). */
export const STALE_EMPTY_MS = 60_000;

/**
 * Lobby self-heal on a room-list request: the rooms shown empty (no player, spectator or game) for over
 * STALE_EMPTY_MS, not asked in the last STALE_EMPTY_MS. `seen`: when each room first looked empty here (memory),
 * `asked`: when it was last asked (memory); both updated. At most MAX_ROOMS tiny checks, only on a request.
 */
export function staleEmpty(rooms: Rooms, now: number, seen: Map<number, number>, asked: Map<number, number>): number[] {
  const out: number[] = [];
  for (const k of [...seen.keys()]) if (!rooms[k]) seen.delete(k);
  for (const r of Object.values(rooms)) {
    if (!isEmptyRoom(r)) {
      seen.delete(r.room);
      continue;
    }
    const since = Math.min(seen.get(r.room) ?? now, r.emptySince ?? now);
    seen.set(r.room, since);
    if (now - since > STALE_EMPTY_MS && now - (asked.get(r.room) ?? -Infinity) > STALE_EMPTY_MS) {
      asked.set(r.room, now);
      out.push(r.room);
    }
  }
  return out;
}

/** 방 만들기: '' = allowed, else the reason. Over the daily budget only one room may exist. */
export function createRefusal(rooms: Rooms, budgetOpen: boolean): string {
  if (!freeSlot(rooms)) return ROOMS_FULL;
  if (!budgetOpen && Object.keys(rooms).length >= 1) return ROOMS_BUDGET;
  return '';
}

/** May this room start a game? Under the budget always; over it only while no other room is playing. */
export function mayStart(rooms: Rooms, room: number, budgetOpen: boolean): boolean {
  return budgetOpen || !Object.values(rooms).some((r) => r.room !== room && r.playing);
}

/** The rooms for the start screen, by number. */
export const roomList = (rooms: Rooms): RoomInfo[] => Object.values(rooms).sort((a, b) => a.room - b.room);
