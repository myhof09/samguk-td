// 1인 records (client side): the game runs on this device alone (no room, no socket), so the record is ONE request at
// its end or when it was left: POST /solo/record {pid, u, t, nick, sum, playMs, tok, log, build, roster, ticks} (src/net/records.ts
// soloGame decides what counts: every game from round 1, plausible numbers). To keep "quit and start over" from erasing a
// bad game, the summary is also kept in this browser (localStorage, no request) at every round; a game that was never
// finished (closed tab, killed app) is sent from there the next time the game opens.
// 기록 검증 (2026-11-02): every game plays the seed of a server game token (src/net/replay.ts). The record's reply
// brings the token of the next game, so normally no request is made for it; only when none is kept (first game, lost
// storage) one small GET /solo/token goes before the game. The record carries the input log (commands with ticks):
// the server keeps it only for ranking candidates and the admin's PC re-simulates those.
import type { Client } from './client';
import { ROSTER } from '../../config/balance';
import { RECORDS, type GameSummary } from '../net/records';
import { packLog, readToken, type LogEntry } from '../net/replay';
import { BUILD_ID } from '../net/version';

const PENDING = 'samguk-solo-pending';
const TOKEN = 'samguk-solo-token';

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
  tok?: string;
  log?: LogEntry[];
  ticks?: number;
}

const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* storage blocked: the end-of-game request still goes (and the next game asks for a token) */
  }
};

function load(): Pending | null {
  try {
    return JSON.parse(get(PENDING) ?? 'null') as Pending | null;
  } catch {
    return null;
  }
}
const save = (p: Pending | null) => set(PENDING, p ? JSON.stringify(p) : null);

/** The token for the next game: the kept one (from the last record's reply), else one small request. */
export async function takeToken(base: string): Promise<{ tok: string; seed: number } | null> {
  let tok = get(TOKEN);
  set(TOKEN, null); // one token, one game
  if (!readToken(tok)) {
    tok = null;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 3000);
      const r = await fetch(`${base}/solo/token`, { signal: ctl.signal });
      clearTimeout(timer);
      tok = ((await r.json()) as { tok?: string }).tok ?? null;
    } catch {
      /* offline: the game still plays (its record will not count for the rankings) */
    }
  }
  const p = readToken(tok);
  return p && tok ? { tok, seed: p.s } : null;
}

async function send(url: string, who: SoloWho, sum: GameSummary, playMs: number, extra: { tok?: string; log?: LogEntry[]; ticks?: number }) {
  const log = extra.log ? await packLog(extra.log).catch(() => undefined) : undefined;
  const body = JSON.stringify({
    pid: who.pid, u: who.u, ...(who.t ? { t: who.t } : {}), nick: who.nick, sum, playMs: Math.round(playMs),
    ...(extra.tok ? { tok: extra.tok, build: BUILD_ID, roster: ROSTER, ticks: extra.ticks } : {}), ...(log ? { log } : {}),
  });
  // (keepalive: it still goes when the page is closing; then the reply - the next token - is simply lost)
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: body.length < 60_000 });
    const next = ((await r.json()) as { next?: string }).next;
    if (next && readToken(next)) set(TOKEN, next);
  } catch {
    /* no reply: the next game asks for its token */
  }
}

/** A game left unfinished earlier (this browser): send its record once, then forget it. */
export function flushPendingSolo(url: string, who: () => SoloWho) {
  const p = load();
  if (!p) return;
  save(null);
  if (p.sum.round >= RECORDS.minRounds) void send(url, who(), p.sum, p.at - p.startedAt, p);
}

export interface SoloRecorder {
  /** The game is over or left: one request (when round 1 was reached), the saved copy is dropped. Safe to call twice. */
  finish: () => void;
}

/** Watch a 1인 game of `client` from its start (`tok`: the game token whose seed it plays). */
export function startSoloRecorder(client: Client, url: string, who: () => SoloWho, tok?: string): SoloRecorder {
  const startedAt = Date.now();
  let done = false;
  let last = 0;
  const timer = setInterval(() => {
    const round = client.sim.round;
    if (round === last || round < 1) return;
    last = round;
    save({ sum: client.summary(), startedAt, at: Date.now(), tok, log: client.inLog ?? undefined, ticks: client.sim.tick });
  }, 1000);
  const finish = () => {
    if (done) return;
    done = true;
    clearInterval(timer);
    window.removeEventListener('pagehide', finish);
    save(null);
    const sum = client.summary();
    if (sum.round >= RECORDS.minRounds) void send(url, who(), sum, Date.now() - startedAt, { tok, log: client.inLog ?? undefined, ticks: client.sim.tick });
    else if (tok) set(TOKEN, tok); // not played: the token stays for the next game
  };
  window.addEventListener('pagehide', finish);
  return { finish };
}
