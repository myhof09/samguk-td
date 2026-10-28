// An empty room closes 30 s after the last person leaves, across restarts: the room's own close timer is a storage
// alarm (emptyAt kept in storage), the lobby never keeps a room it could not reach, and a room shown empty for over
// 60 s is asked once when the room list is requested (self-heal). A running game never closes.
import { describe, expect, it } from 'vitest';
import { afterCloseAsk, EMPTY_CLOSE_MS, newRoom, roomWakeAction, STALE_EMPTY_MS, staleEmpty, withEmptySince, type Rooms } from '../src/net/rooms';

const T0 = 1_000_000;

describe("the room's own close timer (restarts)", () => {
  it('restart while the room is empty (emptyAt in storage): waits out the 30 s, then closes', () => {
    expect(roomWakeAction({ started: false, connected: 0, emptyAt: T0 }, T0 + 10_000)).toBe('wait');
    expect(roomWakeAction({ started: false, connected: 0, emptyAt: T0 }, T0 + EMPTY_CLOSE_MS)).toBe('close');
  });

  it('restart that lost when it emptied (no emptyAt): nobody here and no game -> closes at once', () => {
    expect(roomWakeAction({ started: false, connected: 0, emptyAt: 0 }, T0)).toBe('close');
  });

  it('restart while the close timer is pending and someone came back: kept', () => {
    expect(roomWakeAction({ started: false, connected: 1, emptyAt: T0 }, T0 + EMPTY_CLOSE_MS * 2)).toBe('keep');
  });

  it('a running game never closes (even with nobody connected for a moment)', () => {
    expect(roomWakeAction({ started: true, connected: 0, emptyAt: T0 }, T0 + EMPTY_CLOSE_MS * 10)).toBe('keep');
    expect(roomWakeAction({ started: true, connected: 2, emptyAt: 0 }, T0)).toBe('keep');
  });
});

describe('the lobby never keeps a room without a timer', () => {
  const rooms = (): Rooms => ({ 1: newRoom(1, 2, T0), 2: { ...newRoom(2, 2, T0), seated: 1, freeSeats: 1, emptySince: undefined } });

  it('closed -> gone; unreachable (restarting) -> gone; busy -> listed, waiting for the room to close itself', () => {
    expect(afterCloseAsk(rooms(), 1, 'closed')[1]).toBeUndefined();
    expect(afterCloseAsk(rooms(), 1, 'error')[1]).toBeUndefined(); // was: kept with no timer = the ghost room
    const busy = afterCloseAsk(rooms(), 1, 'busy');
    expect(busy[1]).toBeDefined();
    expect(busy[1].emptySince).toBeUndefined();
    expect(afterCloseAsk(rooms(), 3, 'error')).toEqual(rooms()); // not listed: nothing to do
  });

  it('a room in use that was dropped as unreachable is listed again on its next report', () => {
    const r = afterCloseAsk(rooms(), 2, 'error');
    expect(r[2]).toBeUndefined();
    const back = withEmptySince(r[2], { ...newRoom(2, 2, T0), seated: 1, freeSeats: 1 }, T0 + 5000);
    expect(back.seated).toBe(1);
    expect(back.emptySince).toBeUndefined();
  });
});

describe('lobby self-heal when the room list is requested', () => {
  it('asks a room shown empty for over 60 s, once a minute at most; not rooms in use or freshly empty', () => {
    const seen = new Map<number, number>();
    const asked = new Map<number, number>();
    const ghost = { ...newRoom(1, 2, T0) };
    delete ghost.emptySince; // the ghost: empty, but its close timer was lost
    const rooms: Rooms = {
      1: ghost,
      3: { ...newRoom(3, 4, T0), playing: true, seated: 2, freeSeats: 2, emptySince: undefined }, // a game
    };
    expect(staleEmpty(rooms, T0, seen, asked)).toEqual([]); // first seen empty now
    rooms[2] = newRoom(2, 2, T0 + STALE_EMPTY_MS); // a room that emptied just now
    expect(staleEmpty(rooms, T0 + STALE_EMPTY_MS + 1, seen, asked)).toEqual([1]);
    expect(staleEmpty(rooms, T0 + STALE_EMPTY_MS + 5000, seen, asked)).toEqual([]); // asked a moment ago
    expect(staleEmpty(rooms, T0 + STALE_EMPTY_MS + 30_000, seen, asked)).toEqual([]); // room 2: empty 30 s only
    expect(staleEmpty(rooms, T0 + 2 * STALE_EMPTY_MS + 2, seen, asked)).toEqual([1, 2]); // never the game (room 3)
    expect(staleEmpty(rooms, T0 + 2 * STALE_EMPTY_MS + 10, seen, asked)).toEqual([]);
  });

  it('a stored emptySince counts (a lobby restart does not reset the 60 s); someone joining resets it', () => {
    const seen = new Map<number, number>();
    const asked = new Map<number, number>();
    const rooms: Rooms = { 1: newRoom(1, 2, T0) };
    expect(staleEmpty(rooms, T0 + STALE_EMPTY_MS + 1, seen, asked)).toEqual([1]);
    const s2 = new Map<number, number>();
    staleEmpty({ 1: newRoom(1, 2, T0) }, T0, s2, new Map());
    staleEmpty({ 1: { ...newRoom(1, 2, T0), seated: 1, emptySince: undefined } }, T0 + 1000, s2, new Map());
    expect(s2.has(1)).toBe(false);
    expect(staleEmpty({}, T0, s2, asked)).toEqual([]); // closed rooms leave the memory
  });
});
