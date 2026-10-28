// Rooms on demand (pure; used by the Lobby DO, tested in Node). Up to MAX_ROOMS rooms (방 1-4): 방 만들기 takes the
// lowest free number with the chosen mode; a room with nobody in it (no player, no spectator, no game) closes after
// EMPTY_CLOSE_MS and frees its number. The registry lives in the Lobby DO's memory and storage (one key per room,
// written when a room is created / closed or its stored status changes; never per message).
// Daily budget guard (src/net/budget.ts): over it, one room may run a game at a time and no second room is created.

import { NET, type RoomInfo } from './protocol';

export const MAX_ROOMS = 4;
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
export function newRoom(room: number, mode: 2 | 4, now: number): RoomInfo {
  const n = mode === 4 ? NET.seats4 : NET.seats;
  return { room, round: 0, playing: false, seated: 0, freeSeats: n, spectators: 0, names: Array.from({ length: n }, () => ''), ...(mode === 4 ? { mode: 4 as const } : {}), emptySince: now };
}

export const isEmptyRoom = (r: RoomInfo) => !r.playing && r.seated === 0 && r.spectators === 0;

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
