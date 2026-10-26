// Seat rules of the single room, pure (used by the room Durable Object, tested in Node).
// Members: everyone connected. A member with a seat plays; without one they wait (before a game)
// or spectate (during a game). Spectators may queue for the next game; when a game ends the
// first in line get seat offers (accept within NET.offerMs, else the next in line).

import { NET } from './protocol';

export interface Member {
  pid: string;
  nick: string;
  seat: number; // 0 = none
  joined: number; // ms, host order
  queuedAt: number; // 0 = not in the queue
  offerUntil: number; // 0 = no pending offer
}

/** Queue in order: first come, first served. */
export function queueOf(ms: Member[]): Member[] {
  return ms.filter((m) => m.queuedAt > 0 && m.seat === 0).sort((a, b) => a.queuedAt - b.queuedAt || a.pid.localeCompare(b.pid));
}

export function seatedCount(ms: Member[], holding = 0): number {
  return ms.filter((m) => m.seat > 0).length + holding;
}

export function pendingOffers(ms: Member[], now: number): Member[] {
  return ms.filter((m) => m.offerUntil > now);
}

/** Seats anyone without an offer may take right now. */
export function freeSeats(ms: Member[], now: number, holding = 0): number {
  return Math.max(0, NET.seats - seatedCount(ms, holding) - pendingOffers(ms, now).length);
}

/**
 * Expire old offers (that member leaves the queue) and offer the free seats to the next in
 * line. Returns the members whose state changed.
 */
export function refreshOffers(ms: Member[], now: number): Member[] {
  const changed: Member[] = [];
  for (const m of ms) {
    if (m.offerUntil && m.offerUntil <= now) {
      m.offerUntil = 0;
      m.queuedAt = 0;
      changed.push(m);
    }
  }
  let open = NET.seats - seatedCount(ms) - pendingOffers(ms, now).length;
  for (const m of queueOf(ms)) {
    if (open <= 0) break;
    if (m.offerUntil > now) continue;
    m.offerUntil = now + NET.offerMs;
    changed.push(m);
    open--;
  }
  return changed;
}

/** A member takes a specific seat (or 0 = stand up). False when not allowed. */
export function takeSeat(ms: Member[], m: Member, seat: number, now: number): boolean {
  if (seat < 0 || seat > NET.seats) return false;
  if (seat === 0) {
    m.seat = 0;
    return true;
  }
  if (ms.some((o) => o !== m && o.seat === seat)) return false;
  const hasOffer = m.offerUntil > now;
  if (m.seat === 0 && !hasOffer && freeSeats(ms, now) <= 0) return false; // the free seats are promised to the queue
  m.seat = seat;
  m.offerUntil = 0;
  m.queuedAt = 0;
  return true;
}

/** Accept an offer: the first free seat. Decline: leave the queue. */
export function answerOffer(ms: Member[], m: Member, accept: boolean, now: number): boolean {
  if (!(m.offerUntil > now)) return false;
  if (!accept) {
    m.offerUntil = 0;
    m.queuedAt = 0;
    return true;
  }
  for (let s = 1; s <= NET.seats; s++) if (takeSeat(ms, m, s, now)) return true;
  return false;
}

/** Host: the seated member who joined first. */
export function hostOf(ms: Member[]): string {
  return [...ms].filter((m) => m.seat > 0).sort((a, b) => a.joined - b.joined)[0]?.pid ?? '';
}
