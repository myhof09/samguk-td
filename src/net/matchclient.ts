// The browser side of matchmaking (onestore edition): one WebSocket to /match while searching. It sends `join` once
// (and `soft` / `accept` / `decline`); everything else is pushed by the server. No polling, no reconnect loop.

import { isEasyPref } from '../game/difficulty';
import { MATCH, elo, type MatchKind, type MatchServerMsg } from './match';
import { td } from '../i18n';

const RATING_KEY = 'samguk-rating';

/** This device's 경쟁 rating (matchmaking only; not a ranking). */
export function myRating(): number {
  try {
    const v = Number(localStorage.getItem(RATING_KEY));
    return Number.isFinite(v) && v > 0 ? v : MATCH.ratingStart;
  } catch {
    return MATCH.ratingStart;
  }
}

/** After a matched 경쟁 game: Elo against the opponent's rating (score 1 win, 0 loss, 0.5 draw). */
export function updateRating(opp: number, score: number): number {
  const r = elo(myRating(), opp, score);
  try {
    localStorage.setItem(RATING_KEY, String(r));
  } catch {
    /* storage blocked */
  }
  return r;
}

export interface MatchEvents {
  onWait?: (n: number) => void;
  onOffer?: (opp: { nick: string; rating: number }) => void;
  onMatched?: (room: number, seat: number, opp: { nick: string; rating: number }, mates?: { nick: string; rating: number }[]) => void;
  onRequeue?: () => void;
  onError?: (msg: string) => void;
  onClosed?: () => void; // the socket closed without a match (network, server)
}

export class MatchClient {
  private ws: WebSocket | null = null;
  private done = false;
  readonly since = Date.now();

  constructor(
    server: string,
    readonly kind: MatchKind,
    me: { pid: string; nick: string },
    ev: MatchEvents,
  ) {
    const ws = new WebSocket(`${server}/match`);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', kind, ...(isEasyPref() ? { easy: true } : {}), rating: myRating(), nick: me.nick, pid: me.pid }));
    ws.onmessage = (m) => {
      let msg: MatchServerMsg;
      try {
        msg = JSON.parse(String(m.data)) as MatchServerMsg;
      } catch {
        return;
      }
      if (msg.t === 'wait') ev.onWait?.(msg.n);
      else if (msg.t === 'offer') ev.onOffer?.(msg.opp);
      else if (msg.t === 'requeue') ev.onRequeue?.();
      else if (msg.t === 'err') ev.onError?.(td(msg.msg));
      else if (msg.t === 'matched') {
        this.done = true;
        ev.onMatched?.(msg.room, msg.seat, msg.opp, msg.mates);
      }
    };
    ws.onclose = () => {
      this.ws = null;
      if (!this.done) ev.onClosed?.();
    };
  }

  get open() {
    return !!this.ws;
  }

  private send(m: object) {
    try {
      this.ws?.send(JSON.stringify(m));
    } catch {
      /* closed */
    }
  }

  /** I started alone: still matchable (as an offer) until my round 1. */
  soft() {
    this.send({ t: 'soft' });
  }

  accept() {
    this.send({ t: 'accept' });
  }

  decline() {
    this.send({ t: 'decline' });
    this.cancel();
  }

  cancel() {
    this.done = true;
    try {
      this.ws?.close(1000, 'cancel');
    } catch {
      /* already closed */
    }
    this.ws = null;
  }
}
