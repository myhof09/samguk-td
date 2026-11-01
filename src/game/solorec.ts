// 1인 records (client side): the game runs on this device alone (no room, no socket), so the record is ONE request at
// its end or when it was left: POST /solo/record {pid, u, t, nick, sum, playMs} (src/net/records.ts soloGame decides
// what counts: every game from round 1, plausible numbers). To keep "quit and start over" from erasing a bad game, the
// summary is also kept in this browser (localStorage, no request) at every round; a game that was never finished
// (closed tab, killed app) is sent from there the next time the game opens.
import type { Client } from './client';
import { RECORDS, type GameSummary } from '../net/records';

const PENDING = 'samguk-solo-pending';

export interface SoloWho {
  pid: string;
  u: string; // the browser's uid (the profile id comes from it, or from the account token)
  t?: string; // account token
  nick: string;
}

interface Pending {
  sum: GameSummary;
  startedAt: number;
  at: number;
}

function load(): Pending | null {
  try {
    return JSON.parse(localStorage.getItem(PENDING) ?? 'null') as Pending | null;
  } catch {
    return null;
  }
}
function save(p: Pending | null) {
  try {
    if (p) localStorage.setItem(PENDING, JSON.stringify(p));
    else localStorage.removeItem(PENDING);
  } catch {
    /* storage blocked: the end-of-game request still goes */
  }
}

function send(url: string, who: SoloWho, sum: GameSummary, playMs: number) {
  const body = JSON.stringify({ pid: who.pid, u: who.u, ...(who.t ? { t: who.t } : {}), nick: who.nick, sum, playMs: Math.round(playMs) });
  // (keepalive: it still goes when the page is closing)
  void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

/** A game left unfinished earlier (this browser): send its record once, then forget it. */
export function flushPendingSolo(url: string, who: () => SoloWho) {
  const p = load();
  if (!p) return;
  save(null);
  if (p.sum.round >= RECORDS.minRounds) send(url, who(), p.sum, p.at - p.startedAt);
}

export interface SoloRecorder {
  /** The game is over or left: one request (when round 1 was reached), the saved copy is dropped. Safe to call twice. */
  finish: () => void;
}

/** Watch a 1인 game of `client` from its start. */
export function startSoloRecorder(client: Client, url: string, who: () => SoloWho): SoloRecorder {
  const startedAt = Date.now();
  let done = false;
  let last = 0;
  const timer = setInterval(() => {
    const round = client.sim.round;
    if (round === last || round < 1) return;
    last = round;
    save({ sum: client.summary(), startedAt, at: Date.now() });
  }, 1000);
  const finish = () => {
    if (done) return;
    done = true;
    clearInterval(timer);
    window.removeEventListener('pagehide', finish);
    save(null);
    const sum = client.summary();
    if (sum.round >= RECORDS.minRounds) send(url, who(), sum, Date.now() - startedAt);
  };
  window.addEventListener('pagehide', finish);
  return { finish };
}
