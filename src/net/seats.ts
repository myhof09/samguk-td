// Seat rules of the single room, pure (used by the room Durable Object, tested in Node).
// Members: everyone connected. A member with a seat plays; without one they wait (before a game)
// or spectate (during a game). Spectators may queue for the next game; when a game ends the
// first in line get seat offers (accept within NET.offerMs, else the next in line).

import { BALANCE } from '../../config/balance';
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

/** held: seats of players who dropped mid-game (not online, but the seat is theirs). */
export function seatedCount(ms: Member[], held: number[] = []): number {
  return ms.filter((m) => m.seat > 0).length + held.length;
}

export function pendingOffers(ms: Member[], now: number): Member[] {
  return ms.filter((m) => m.offerUntil > now);
}

/** Seats anyone without an offer may take right now. */
export function freeSeats(ms: Member[], now: number, held: number[] = []): number {
  return Math.max(0, NET.seats - seatedCount(ms, held) - pendingOffers(ms, now).length);
}

/**
 * Expire old offers (that member leaves the queue) and offer the free seats to the next in
 * line. Returns the members whose state changed.
 */
export function refreshOffers(ms: Member[], now: number, held: number[] = []): Member[] {
  const changed: Member[] = [];
  for (const m of ms) {
    if (m.offerUntil && m.offerUntil <= now) {
      m.offerUntil = 0;
      m.queuedAt = 0;
      changed.push(m);
    }
  }
  let open = NET.seats - seatedCount(ms, held) - pendingOffers(ms, now).length;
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
export function takeSeat(ms: Member[], m: Member, seat: number, now: number, held: number[] = []): boolean {
  if (seat < 0 || seat > NET.seats) return false;
  if (seat === 0) {
    m.seat = 0;
    return true;
  }
  if (held.includes(seat) || ms.some((o) => o !== m && o.seat === seat)) return false;
  const hasOffer = m.offerUntil > now;
  if (m.seat === 0 && !hasOffer && freeSeats(ms, now, held) <= 0) return false; // the free seats are promised to the queue
  m.seat = seat;
  m.offerUntil = 0;
  m.queuedAt = 0;
  return true;
}

/** Accept an offer: the first free seat. Decline: leave the queue. */
export function answerOffer(ms: Member[], m: Member, accept: boolean, now: number, held: number[] = []): boolean {
  if (!(m.offerUntil > now)) return false;
  if (!accept) {
    m.offerUntil = 0;
    m.queuedAt = 0;
    return true;
  }
  for (let s = 1; s <= NET.seats; s++) if (takeSeat(ms, m, s, now, held)) return true;
  return false;
}

/** Host: the seated member who joined first. */
export function hostOf(ms: Member[]): string {
  return [...ms].filter((m) => m.seat > 0).sort((a, b) => a.joined - b.joined)[0]?.pid ?? '';
}

// ---------------------------------------------------------------- game rules (single room)

export const RULES = {
  minPlayers: 2, // a game starts by ready vote with at least this many seated players
  autoStartMs: 10_000, // all 4 seats filled: the game starts after this, ready or not
  afkRounds: 3, // no game command for this many full rounds -> warning
  afkWarnMs: 15_000, // then the seat is freed after this (unless the player acts)
  maxGameMs: 70 * 60_000, // watchdog: a game never runs longer
  stuckMs: 2 * 60_000, // watchdog: no tick progress for this long (not paused)
  roundTicks: BALANCE.rounds.seconds * BALANCE.ticksPerSecond,
  prepTicks: BALANCE.rounds.prepSeconds * BALANCE.ticksPerSecond,
};

/** Seated players all ready and at least minPlayers of them: start now. */
export function readyVotePasses(seated: { ready: boolean }[]): boolean {
  return seated.length >= RULES.minPlayers && seated.every((p) => p.ready);
}

/** Round number at a sealed tick (rounds have a fixed length). */
export function roundAtTick(tick: number): number {
  return tick < RULES.prepTicks ? 0 : Math.floor((tick - RULES.prepTicks) / RULES.roundTicks) + 1;
}

/** AFK: no command since `lastCmdTick` for afkRounds full rounds. */
export function isAfk(lastCmdTick: number, upTo: number): boolean {
  return upTo - lastCmdTick >= RULES.afkRounds * RULES.roundTicks;
}

/** Surrender: a strict majority of the connected players voted. */
export function surrenderPasses(votes: number, connected: number): boolean {
  return connected > 0 && votes * 2 > connected;
}

/** Watchdog: why a game must be stopped now ('' = fine). */
export function watchdogReason(now: number, startedAt: number, lastProgressAt: number, paused: boolean): '' | 'timeout' | 'stuck' {
  if (now - startedAt > RULES.maxGameMs) return 'timeout';
  if (!paused && now - lastProgressAt > RULES.stuckMs) return 'stuck';
  return '';
}
