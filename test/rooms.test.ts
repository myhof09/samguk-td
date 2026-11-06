// Rooms on demand (src/net/rooms.ts): up to 4, the lowest free number, an empty room closes after 30 s, the budget
// guard (one room at a time over it).
import { describe, expect, it } from 'vitest';
import { createRefusal, dueToClose, EMPTY_CLOSE_MS, freeSlot, MAX_ROOMS, mayStart, needsVerify, newRoom, nextCloseAt, REPORT_FRESH_MS, reportDue, ROUND_REPORT_MS, roomList, ROOMS_BUDGET, ROOMS_FULL, takeVerify, withEmptySince, type Rooms } from '../src/net/rooms';

const T = 1_000_000;

describe('status reports to the Lobby', () => {
  const playing = { ...newRoom(1, 'solo', T), emptySince: undefined, playing: true, round: 5, seated: 1, freeSeats: 0 };

  it('a round alone goes at most once per ROUND_REPORT_MS', () => {
    const next = { ...playing, round: 6 };
    expect(reportDue(playing, T, next, T + ROUND_REPORT_MS - 1)).toBe(false);
    expect(reportDue(playing, T, next, T + ROUND_REPORT_MS)).toBe(true);
    expect(reportDue(playing, T, playing, T + ROUND_REPORT_MS * 10)).toBe(false); // nothing new
  });

  it('anything else goes at once, with the round as it is now: seats, spectators, the end, the first report, after a failed one', () => {
    const just = T + 1;
    expect(reportDue(playing, T, { ...playing, spectators: 1 }, just)).toBe(true);
    expect(reportDue(playing, T, { ...playing, seated: 0, freeSeats: 1 }, just)).toBe(true);
    expect(reportDue(playing, T, { ...playing, playing: false, round: 0 }, just)).toBe(true);
    expect(reportDue({ ...playing, playing: false, round: 0 }, T, { ...playing, round: 1 }, just)).toBe(true); // the start
    expect(reportDue(null, T, playing, just)).toBe(true);
  });

  it('a woken Lobby asks only about rooms it has not just heard from', () => {
    expect(needsVerify({ ...playing, seen: T }, T + REPORT_FRESH_MS - 1)).toBe(false);
    expect(needsVerify({ ...playing, seen: T }, T + REPORT_FRESH_MS)).toBe(true); // silent too long
    expect(needsVerify(playing, T)).toBe(true); // stored by an older build
    expect(needsVerify({ ...playing, playing: false, seen: T }, T + 1)).toBe(true); // waiting rooms report nothing: as before
    expect(needsVerify(newRoom(1, 2, T), T + 1)).toBe(false); // empty: its close timer
  });

  it('rooms to verify: asked once when due; a set whose rooms all closed is emptied too (else the alarm re-arms every second)', () => {
    const rooms: Rooms = { 2: playing };
    const verify = new Set([1, 2]);
    expect(takeVerify(verify, T, rooms, T - 1)).toEqual([]);
    expect(verify.size).toBe(2); // not yet
    expect(takeVerify(verify, T, rooms, T)).toEqual([2]);
    expect(verify.size).toBe(0);
    const gone = new Set([1]);
    expect(takeVerify(gone, T, {}, T)).toEqual([]);
    expect(gone.size).toBe(0);
  });

  it('a room playing x1 still reports within the fresh window (a round is ~31 s)', () => {
    expect(ROUND_REPORT_MS + 31_000).toBeLessThan(REPORT_FRESH_MS);
  });
});

describe('rooms on demand', () => {
  it('방 만들기 takes the lowest free number (2인용 / 4인용); the 9th room (web: NET.webRooms = 8) is refused with the message', () => {
    const rooms: Rooms = {};
    expect(freeSlot(rooms)).toBe(1);
    rooms[1] = newRoom(1, 2, T);
    rooms[3] = newRoom(3, 4, T);
    expect(freeSlot(rooms)).toBe(2);
    expect(rooms[3]).toMatchObject({ mode: 4, freeSeats: 4, seated: 0, playing: false, names: ['', '', '', ''] });
    expect(rooms[1].mode).toBeUndefined();
    expect(rooms[1].freeSeats).toBe(2);
    rooms[2] = newRoom(2, 2, T);
    rooms[4] = newRoom(4, 2, T);
    expect(MAX_ROOMS).toBe(8);
    expect(freeSlot(rooms)).toBe(5);
    for (let n = 5; n <= 8; n++) rooms[n] = newRoom(n, 2, T);
    expect(freeSlot(rooms)).toBe(0);
    expect(createRefusal(rooms, true)).toBe(ROOMS_FULL);
    expect(ROOMS_FULL).toBe('방이 모두 만들어졌습니다. 빈 방이 생기면 다시 시도해 주세요.');
    expect(roomList(rooms).map((r) => r.room)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('an empty room (no player, no spectator, no game) closes 30 s after it emptied; anyone inside keeps it', () => {
    const rooms: Rooms = { 1: newRoom(1, 2, T) }; // the maker never came: closes 30 s after 방 만들기
    expect(nextCloseAt(rooms)).toBe(T + EMPTY_CLOSE_MS);
    expect(dueToClose(rooms, T + EMPTY_CLOSE_MS - 1)).toEqual([]);
    expect(dueToClose(rooms, T + EMPTY_CLOSE_MS)).toEqual([1]);
    // the maker came in (spectator, then seat 1): not empty
    rooms[1] = withEmptySince(rooms[1], { ...rooms[1], seated: 1, freeSeats: 1, names: ['A', ''] }, T + 1000);
    expect(rooms[1].emptySince).toBeUndefined();
    expect(nextCloseAt(rooms)).toBe(0);
    // a running game with nobody online but a held seat (seated stays 1): kept
    rooms[1] = withEmptySince(rooms[1], { ...rooms[1], playing: true, round: 12, spectators: 0 }, T + 2000);
    expect(dueToClose(rooms, T + 999_999)).toEqual([]);
    // the game ended and everyone left: 30 s from that moment, kept through further empty reports
    rooms[1] = withEmptySince(rooms[1], { ...rooms[1], playing: false, round: 0, seated: 0, freeSeats: 2, names: ['', ''] }, T + 5000);
    rooms[1] = withEmptySince(rooms[1], { ...rooms[1] }, T + 9000);
    expect(rooms[1].emptySince).toBe(T + 5000);
    expect(dueToClose(rooms, T + 5000 + EMPTY_CLOSE_MS)).toEqual([1]);
    // only spectators: kept
    expect(withEmptySince(rooms[1], { ...rooms[1], spectators: 1 }, T).emptySince).toBeUndefined();
  });

  it('over the daily budget guard: one room exists at most and one game runs at a time; under it no limit', () => {
    const rooms: Rooms = {};
    expect(createRefusal(rooms, false)).toBe('');
    rooms[1] = { ...newRoom(1, 2, T), playing: true };
    expect(createRefusal(rooms, false)).toBe(ROOMS_BUDGET);
    expect(createRefusal(rooms, true)).toBe('');
    rooms[2] = newRoom(2, 4, T);
    expect(mayStart(rooms, 2, true)).toBe(true);
    expect(mayStart(rooms, 2, false)).toBe(false);
    expect(mayStart(rooms, 1, false)).toBe(true);
    rooms[1].playing = false;
    expect(mayStart(rooms, 2, false)).toBe(true);
  });
});
