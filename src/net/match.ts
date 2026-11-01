// Matchmaking (the onestore edition; pure, tested in Node; run by the Match Durable Object in worker/src/index.ts).
// One queue per kind: 빠른 매칭 (coop: 2인 협동, any two players) and 경쟁 매칭 (vs: 1v1, by rating; the allowed gap
// widens the longer someone waits). A player who gave up waiting and started alone ("soft") can still be offered a
// partner until their round 1: the offer waits for their 수락 (the other one waits too; no answer in time = back to
// the queue). Everything is push-only: the queue tells the browsers when a count changes, an offer or a match happens.

export type MatchKind = 'coop' | 'vs' | 'coop4';

/** One waiting player (a socket attachment in the Match DO: survives hibernation). */
export interface Waiter {
  pid: string;
  nick: string;
  kind: MatchKind;
  easy?: true; // 난이도 쉬움: matched only with 쉬움 players (absent = 어려움)
  rating: number;
  since: number; // ms
  soft?: boolean; // started alone meanwhile (an offer needs their 수락)
  offer?: string; // pid of the player they are being offered to
  offerUntil?: number;
  accepted?: boolean;
}

export const MATCH = {
  offerMs: 15_000, // an offer to a player who started alone waits this long for 수락
  soloAfterMs: 25_000, // the client offers 혼자 시작 after this long without a match
  vsGapStart: 150, // 경쟁: the rating gap allowed at once ...
  vsGapPerSec: 25, // ... + this per second of the longer wait ...
  vsGapMax: 1200, // ... up to this (then anyone)
  recheckMs: 3_000, // 경쟁 with 2+ unmatched waiting: look again this often (the DO alarm; no client polling)
  ratingStart: 1000,
  eloK: 32,
};

/** The rating gap two vs players may have after `waitMs` (the longer wait of the two). */
export const vsGap = (waitMs: number) => Math.min(MATCH.vsGapMax, MATCH.vsGapStart + (MATCH.vsGapPerSec * waitMs) / 1000);

export const canPair = (a: Waiter, b: Waiter, now: number) =>
  a.kind === b.kind &&
  !!a.easy === !!b.easy &&
  a.kind !== 'coop4' &&
  a.pid !== b.pid &&
  !a.offer &&
  !b.offer &&
  (a.kind === 'coop' || Math.abs(a.rating - b.rating) <= vsGap(now - Math.min(a.since, b.since)));

/**
 * The pairs to make now among the free waiters of one kind: the longest waiting first, each with the closest rating
 * it may have (coop: the next longest waiting). Two players who both started alone are not paired (neither is
 * waiting at the screen).
 */
export function pairs(ws: Waiter[], now: number): [Waiter, Waiter][] {
  const free = ws.filter((w) => !w.offer).sort((a, b) => a.since - b.since);
  const used = new Set<string>();
  const out: [Waiter, Waiter][] = [];
  for (const a of free) {
    if (used.has(a.pid)) continue;
    let best: Waiter | undefined;
    for (const b of free) {
      if (used.has(b.pid) || b === a || (a.soft && b.soft) || !canPair(a, b, now)) continue;
      if (!best || (a.kind === 'vs' ? Math.abs(a.rating - b.rating) < Math.abs(a.rating - best.rating) : b.since < best.since)) best = b;
    }
    if (best) {
      used.add(a.pid);
      used.add(best.pid);
      out.push([a, best]);
    }
  }
  return out;
}

/** The first four free 4인 협동 waiters of one 난이도 (longest waiting first); a player who started alone is not grouped. */
export function group4(ws: Waiter[]): Waiter[] {
  for (const easy of [false, true]) {
    const free = ws.filter((w) => w.kind === 'coop4' && !!w.easy === easy && !w.offer && !w.soft).sort((a, b) => a.since - b.since);
    if (free.length >= 4) return free.slice(0, 4);
  }
  return [];
}

/** Whether a pending offer pair is ready (every soft one accepted). */
export const offerReady = (a: Waiter, b: Waiter) => (!a.soft || !!a.accepted) && (!b.soft || !!b.accepted);

/** Elo after one 경쟁 game (score 1 win, 0 loss, 0.5 draw). */
export function elo(mine: number, opp: number, score: number): number {
  const expect = 1 / (1 + 10 ** ((opp - mine) / 400));
  return Math.round(mine + MATCH.eloK * (score - expect));
}

/** Client -> Match DO. */
export type MatchClientMsg = { t: 'join'; kind: MatchKind; easy?: boolean; rating: number; nick: string; pid: string } | { t: 'soft' } | { t: 'accept' } | { t: 'decline' };
/** Match DO -> client. */
export type MatchServerMsg =
  | { t: 'wait'; n: number } // players searching this kind (and 난이도) now (sent when it changes)
  | { t: 'offer'; opp: { nick: string; rating: number } } // (to a player who started alone) a partner: 수락?
  | { t: 'matched'; room: number; seat: number; opp: { nick: string; rating: number }; mates?: { nick: string; rating: number }[] }
  | { t: 'requeue' } // the offer lapsed: back in the queue
  | { t: 'err'; msg: string };
