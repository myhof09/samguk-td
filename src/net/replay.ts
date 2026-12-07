// 1인 기록 검증 (2026-11-02): game tokens and input logs. Shared by the client, the room server and the offline check
// (scripts/verify.ts); no sim here (the server never simulates).
//   token  the server's word on a game: {g: game id, t: issue time (server clock), s: seed (server-chosen)} signed with
//          HMAC-SHA256. The client plays that seed; the record names it; a profile takes a token only once (Profile.tokT).
//   log    every command of the game with its tick (and the start hold), JSON -> deflate-raw -> base64: sent with the
//          record, kept only for ranking candidates, re-simulated on the admin's PC.
import type { Command } from '../sim';

export interface GameToken {
  g: string; // game id (hex)
  t: number; // issued (server ms)
  s: number; // seed (u32)
}

/** One input: the tick it ran on and the command (no seat: 1인 has one); `_hold` = the start hold switched on / off. */
type NoSeat<T> = T extends unknown ? Omit<T, 'seat'> : never; // (per command kind: Omit on the union would lose its fields)
export type LogCmd = NoSeat<Command> | { t: '_hold'; on: 0 | 1 };
export type LogEntry = [number, LogCmd];

/** What the record claims, compared with the replay. */
export interface Claim {
  round: number;
  won: boolean;
  conquered: boolean;
  dmg: number;
  kills: number;
}

/** A ranking candidate waiting for the offline check (Lobby key `vlog:<id>`). */
export interface VerifyEntry {
  id: string;
  src: 'solo' | 'room'; // offline 1인 (POST /solo/record) or a web 1인 room
  pub: string;
  nick: string;
  season: number;
  mode: 1 | 5; // 5: 증강 개인 (replayed with the aug flag)
  at: number; // recorded (server ms)
  t0: number; // token issued / the room's game started (server ms)
  build: string; // the client build (offline) / the room's build: the sim to replay with
  roster?: number; // the general pool it was played with (config ROSTER; absent = 1, before 2026-11-14)
  seed: number;
  easy: boolean;
  daily?: true; // 오늘의 도전: the sim's keyed rolls (createSim's daily)
  aug?: true; // 증강 개인: createSim's aug flag (the general pick, offers, picks and rerolls are in the log)
  ticks: number; // the sim tick of the claimed result (lv 2: the input clock, src/sim clockOf)
  log: string; // packLog()
  claim: Claim;
  lv?: number; // the log's version: absent = 1 (stamped with the tick; no 일기토), 2 = the input clock (2026-11-17), 3 = 신화, 4 = 무한도전 (2026-11-19)
}

const enc = new TextEncoder();
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toB64 = (b: Uint8Array) => {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(`samguk-token:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data))).slice(0, 16);
}

/** A new signed game token (server). */
export async function issueToken(secret: string, now: number): Promise<string> {
  const r = crypto.getRandomValues(new Uint32Array(3));
  const p: GameToken = { g: r[0].toString(16).padStart(8, '0') + r[1].toString(16).padStart(8, '0'), t: now, s: r[2] >>> 0 };
  const body = b64url(enc.encode(JSON.stringify(p)));
  return `${body}.${b64url(await hmac(secret, body))}`;
}

/** The token's content without checking it (client: the seed to play). */
export function readToken(tok: unknown): GameToken | null {
  if (typeof tok !== 'string' || tok.length > 300) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(unb64url(tok.split('.')[0]))) as GameToken;
    return typeof p.g === 'string' && Number.isFinite(p.t) && Number.isInteger(p.s) ? p : null;
  } catch {
    return null;
  }
}

/** The token's content when its signature is ours (server). */
export async function verifyToken(secret: string, tok: unknown): Promise<GameToken | null> {
  const p = readToken(tok);
  if (!p) return null;
  const [body, sig] = (tok as string).split('.');
  return sig === b64url(await hmac(secret, body)) ? p : null;
}

/** Commands with ticks -> compact text (tick deltas, deflate-raw, base64). */
export async function packLog(entries: LogEntry[]): Promise<string> {
  let last = 0;
  const rows = entries.map(([t, c]) => {
    const r = [t - last, c];
    last = t;
    return r;
  });
  const stream = new Blob([JSON.stringify(rows)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return toB64(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export async function unpackLog(text: string): Promise<LogEntry[]> {
  const bin = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const rows = JSON.parse(await new Response(stream).text()) as [number, LogCmd][];
  let t = 0;
  return rows.map(([d, c]) => [(t += d), c]);
}
