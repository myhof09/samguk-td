// 개인 모드 together (pure seat rules): up to 4 sit in a 개인 room; at the start the host stays on seat 1 and the others
// leave for rooms of their own (worker Room.startParty); nobody sits down in a running 개인 game; 오늘의 도전 keeps 1 seat.
import { describe, expect, it } from 'vitest';
import { canStart, hostOf, newBook, seatCount, setMode, setReady, sit, splitParty, startGame } from '../src/net/seats';

describe('개인 모드 together', () => {
  it('증강 개인 is a 2-player mode: 2 seats (two start together), the host keeps seat 1', () => {
    const b = newBook();
    setMode(b, 'aug');
    expect(seatCount(b)).toBe(2);
    sit(b, 'a', 'A', 1, 10);
    sit(b, 'b', 'B', 2, 20);
    expect(sit(b, 'c', 'C', 3, 30)).not.toBe('');
    setReady(b, 'b', true);
    expect(canStart(b, 'a')).toBe(true);
    expect(splitParty(b).map((s) => s.pid)).toEqual(['b']);
    expect(b.seats).toEqual([expect.objectContaining({ pid: 'a', seat: 1 })]);
  });

  it('4 seats before the game; the host keeps seat 1, the others leave in seat order', () => {
    const b = newBook();
    setMode(b, 'solo');
    expect(seatCount(b)).toBe(4);
    sit(b, 'c', 'C', 3, 10); // (the host need not be on seat 1)
    sit(b, 'a', 'A', 1, 20);
    sit(b, 'd', 'D', 4, 30);
    expect(sit(b, 'e', 'E', 5, 40)).not.toBe('');
    for (const p of ['a', 'd']) setReady(b, p, true);
    expect(hostOf(b)).toBe('c');
    expect(canStart(b, 'c')).toBe(true);
    const out = splitParty(b);
    expect(out.map((s) => s.pid)).toEqual(['a', 'd']);
    expect(b.seats).toEqual([expect.objectContaining({ pid: 'c', seat: 1 })]); // (the 1인 game's seat)
  });

  it('alone: nothing to split', () => {
    const b = newBook();
    setMode(b, 'solo');
    sit(b, 'a', 'A', 2, 0);
    expect(splitParty(b)).toEqual([]);
    expect(b.seats[0].seat).toBe(1);
  });

  it('a running 개인 game is its player own: nobody sits down (watching only)', () => {
    const b = newBook();
    setMode(b, 'solo');
    sit(b, 'a', 'A', 1, 0);
    startGame(b);
    expect(sit(b, 'b', 'B', 2, 5)).not.toBe('');
    expect(b.seats).toHaveLength(1);
  });

  it('오늘의 도전 stays one seat', () => {
    const b = newBook();
    setMode(b, 'solo');
    b.daily = { day: '2026-12-04', owner: 'p', seed: 1 };
    expect(seatCount(b)).toBe(1);
    expect(sit(b, 'a', 'A', 2, 0)).not.toBe('');
  });
});
