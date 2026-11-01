// Optional accounts (pure; used by the Lobby Durable Object, tested in Node). Guests keep playing with the random
// browser id; an account is a nickname + password. Stored per account: one key `a:<nick>` with a salted PBKDF2
// hash (WebCrypto), never the password. Sign-up: one read + one write (plus moving this browser's records: its
// profile, the hall-of-fame names, the name index). Log-in: one read. Sessions: a signed token (HMAC with a
// secret kept in the store), so checking it on connect reads nothing.

import { GLOBAL } from '../edition';
import { NICK_BLOCKED_MSG, NICK_RE_ANY, nickBlocked } from './nickfilter';
import { emptyHof, HOF_KEY, nameKey, profileKey, pubId, type Hof, type KV, type Profile } from './records';

export { nameKey };

export const ACCOUNTS = {
  minPassword: 8,
  maxPassword: 64,
  iterations: 100_000, // PBKDF2-SHA-256 (the Workers runtime allows up to 100k)
  tokenDays: 30,
  failMax: 5, // failed log-ins per nickname and per IP ...
  failWindowMs: 10 * 60_000, // ... in this window
};

/** 2-12 characters: Korean syllables, English letters, digits (the global edition: letters and digits of any script, nickfilter.ts). */
export const NICK_RE = GLOBAL ? NICK_RE_ANY : /^[가-힣A-Za-z0-9]{2,12}$/;

export const accountKey = (nick: string) => `a:${nick.toLowerCase()}`;
const SECRET_KEY = 'acct-secret';

export interface Account {
  nick: string; // as typed at sign-up (display)
  pub: string; // profile id (the signing-up browser's, so its records stay with the account)
  salt: string; // hex
  hash: string; // hex, PBKDF2-SHA-256
  iter: number;
  at: number; // ms
}

export interface Identity {
  nick: string;
  pub: string;
}

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (h: string): Uint8Array<ArrayBuffer> => Uint8Array.from((h.match(/../g) ?? []).map((x) => parseInt(x, 16)));
const b64u = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iter: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}

/** Constant-time compare of two hex strings. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function checkSignUp(nick: string, password: string): string | null {
  if (!NICK_RE.test(nick)) return '닉네임은 한글·영문·숫자 2~12자입니다';
  if (GLOBAL && nickBlocked(nick)) return NICK_BLOCKED_MSG;
  if (password.length < ACCOUNTS.minPassword) return `비밀번호는 ${ACCOUNTS.minPassword}자 이상입니다`;
  if (password.length > ACCOUNTS.maxPassword) return `비밀번호는 ${ACCOUNTS.maxPassword}자 이하입니다`;
  return null;
}

/**
 * Sign up: the nickname must be free. The account takes this browser's profile id (from its secret `uid`), so its
 * records move with it: the profile and hall-of-fame rows get the account nickname, and the name index points to it.
 */
export async function signUp(kv: KV, nick: string, password: string, uid: string, now: number): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
  const bad = checkSignUp(nick, password);
  if (bad) return { ok: false, error: bad };
  if (await kv.get<Account>(accountKey(nick))) return { ok: false, error: '이미 있는 닉네임입니다' };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const account: Account = { nick, pub: await pubId(uid), salt: hex(salt), hash: await pbkdf2(password, salt, ACCOUNTS.iterations), iter: ACCOUNTS.iterations, at: now };
  await kv.put(accountKey(nick), account);
  // this browser's records: rename them to the account
  const pr = await kv.get<Profile>(profileKey(account.pub));
  if (pr) {
    pr.nick = nick;
    await kv.put(profileKey(account.pub), pr);
    const hof = await kv.get<Hof>(HOF_KEY);
    if (hof) {
      const h = { ...emptyHof(), ...hof };
      for (const list of [h.avg, h.round, h.clears]) for (const r of list) if (r.pub === account.pub) r.nick = nick;
      await kv.put(HOF_KEY, h);
    }
  }
  await kv.put(nameKey(nick), account.pub);
  return { ok: true, account };
}

/** Log in: one read. null = wrong nickname or password (the caller does not tell which). */
export async function logIn(kv: KV, nick: string, password: string): Promise<Account | null> {
  if (!NICK_RE.test(nick) || password.length > ACCOUNTS.maxPassword) return null;
  const a = await kv.get<Account>(accountKey(nick));
  if (!a) {
    await pbkdf2(password, new Uint8Array(16), ACCOUNTS.iterations); // same time as a real check
    return null;
  }
  return same(await pbkdf2(password, unhex(a.salt), a.iter), a.hash) ? a : null;
}

/** The signing key (created on first use, then read once per object wake-up by the caller). */
export async function tokenSecret(kv: KV): Promise<CryptoKey> {
  let raw = await kv.get<string>(SECRET_KEY);
  if (!raw) {
    raw = hex(crypto.getRandomValues(new Uint8Array(32)));
    await kv.put(SECRET_KEY, raw);
  }
  return crypto.subtle.importKey('raw', unhex(raw), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** Session token: base64url(JSON {n, p, e}) + "." + HMAC. */
export async function makeToken(secret: CryptoKey, a: Identity, now: number): Promise<string> {
  const body = b64u(JSON.stringify({ n: a.nick, p: a.pub, e: now + ACCOUNTS.tokenDays * 86_400_000 }));
  return `${body}.${hex(await crypto.subtle.sign('HMAC', secret, new TextEncoder().encode(body)))}`;
}

export async function verifyToken(secret: CryptoKey, token: string, now: number): Promise<Identity | null> {
  const [body, sig] = token.split('.');
  if (!body || !sig || sig.length !== 64 || !/^[0-9a-f]+$/.test(sig)) return null;
  if (!(await crypto.subtle.verify('HMAC', secret, unhex(sig), new TextEncoder().encode(body)))) return null;
  try {
    const t = JSON.parse(unb64u(body)) as { n: string; p: string; e: number };
    // (signed by us: an account nickname, or a lolcast.kr chat nickname, src/net/lolcast.ts)
    return t.e > now && typeof t.n === 'string' && t.n.length > 0 && t.n.length <= 16 && typeof t.p === 'string' ? { nick: t.n, pub: t.p } : null;
  } catch {
    return null;
  }
}

/** Failed log-ins per key (a nickname, an IP) in a sliding window; kept in memory only (no storage writes). */
export class FailLimiter {
  private fails = new Map<string, number[]>();

  blocked(key: string, now: number): boolean {
    return this.recent(key, now).length >= ACCOUNTS.failMax;
  }

  fail(key: string, now: number) {
    this.fails.set(key, [...this.recent(key, now), now]);
  }

  clear(key: string) {
    this.fails.delete(key);
  }

  private recent(key: string, now: number): number[] {
    const list = (this.fails.get(key) ?? []).filter((t) => now - t < ACCOUNTS.failWindowMs);
    if (list.length) this.fails.set(key, list);
    else this.fails.delete(key);
    return list;
  }
}
