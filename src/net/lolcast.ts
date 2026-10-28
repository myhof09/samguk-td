// "롤캐 계정으로 시작": log in with the lolcast.kr chat's Firebase account (pure; used by the Worker, tested in Node).
// The browser signs in to the chat's Firebase project (Google) and sends us its Firebase ID token once. The Worker
// checks it (RS256 with Google's securetoken keys, cached by Cache-Control; aud / iss / exp / iat / sub), reads the
// chat nickname with that same token (Firestore REST, one GET of `users/{uid}`, field `nickname` only) and the Lobby
// links the Firebase uid to a samguk-td identity. Nothing is ever written to the chat's project. We keep the uid and
// the nickname only (no email). After that the player holds our own session token, so games cost nothing extra.

import { accountKey, type Identity } from './accounts';
import { pubId, type KV } from './records';

/** The chat's public web config (from lolcast.kr's page source). */
export const LOLCAST = {
  apiKey: 'AIzaSyBE0jnW4b09Fh7xLcuPHrYFZXh4HbmyZHg',
  authDomain: 'lolcast.kr',
  projectId: 'lolcast-dab2d',
  databaseURL: 'https://lolcast-dab2d-default-rtdb.firebaseio.com',
  appId: '1:706992585618:web:5ba24340aed85b06995f4b',
} as const;

export const LOLCAST_MARK = '·롤캐'; // shown after a chat nickname that is also a samguk-td account's name
const KEYS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const SKEW_S = 60; // clock skew allowed on iat / auth_time

export const lolcastKey = (uid: string) => `lc:${uid}`;

/** Stored per linked player: the uid (in the key), the chat nickname, the name shown here and the profile id. */
export interface LolcastLink {
  nick: string; // the chat nickname (cleaned)
  shown: string; // nick, or nick + LOLCAST_MARK when a samguk-td account has that name
  pub: string;
  at: number; // ms, last change
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

// ---------------------------------------------------------------- Google's public keys (cached)

interface Jwk extends JsonWebKey {
  kid: string;
}
let keyCache: { keys: Map<string, CryptoKey>; until: number } | null = null;
let keyLoad: Promise<Map<string, CryptoKey>> | null = null;

/** Test hook: forget the cached keys. */
export function resetKeyCache() {
  keyCache = null;
  keyLoad = null;
}

/** max-age of a Cache-Control header in seconds (0 = do not cache). */
export function maxAge(cc: string | null): number {
  const m = /(?:^|,)\s*max-age=(\d+)/i.exec(cc ?? '');
  return m && !/no-store|no-cache/i.test(cc ?? '') ? Number(m[1]) : 0;
}

async function googleKeys(fetcher: Fetch, now: number): Promise<Map<string, CryptoKey>> {
  if (keyCache && keyCache.until > now) return keyCache.keys;
  keyLoad ??= (async () => {
    try {
      const r = await fetcher(KEYS_URL);
      if (!r.ok) throw new Error(`keys ${r.status}`);
      const { keys } = (await r.json()) as { keys: Jwk[] };
      const map = new Map<string, CryptoKey>();
      for (const k of keys) {
        if (k.kty !== 'RSA' || !k.kid) continue;
        map.set(k.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: k.n, e: k.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
      }
      keyCache = { keys: map, until: now + maxAge(r.headers.get('Cache-Control')) * 1000 };
      return map;
    } finally {
      keyLoad = null;
    }
  })();
  return keyLoad;
}

// ---------------------------------------------------------------- the ID token

const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = <T>(s: string) => JSON.parse(new TextDecoder().decode(unb64u(s))) as T;

/**
 * A Firebase ID token of the chat's project -> its uid, or null (bad signature, other project, expired, ...).
 * Fetches Google's keys only when the cached ones are past their Cache-Control max-age (or the kid is new).
 */
export async function verifyIdToken(token: string, fetcher: Fetch, now = Date.now(), projectId: string = LOLCAST.projectId): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 3 || token.length > 4096) return null;
  try {
    const head = json<{ alg?: string; kid?: string }>(parts[0]);
    const p = json<{ aud?: string; iss?: string; exp?: number; iat?: number; auth_time?: number; sub?: string }>(parts[1]);
    if (head.alg !== 'RS256' || !head.kid) return null;
    const t = now / 1000;
    if (p.aud !== projectId || p.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (typeof p.exp !== 'number' || p.exp <= t) return null;
    if (typeof p.iat !== 'number' || p.iat > t + SKEW_S) return null;
    if (typeof p.auth_time === 'number' && p.auth_time > t + SKEW_S) return null;
    if (typeof p.sub !== 'string' || !p.sub || p.sub.length > 128) return null;
    let keys = await googleKeys(fetcher, now);
    if (!keys.has(head.kid)) {
      // keys rotate: a kid we do not know yet -> one fresh fetch
      keyCache = null;
      keys = await googleKeys(fetcher, now);
    }
    const key = keys.get(head.kid);
    if (!key) return null;
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    return ok ? p.sub : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- the chat nickname

/** As shown here: no markup characters, no control / bidi characters, at most 10 (the chat's own limit). */
export function cleanNick(n: string): string {
  return [...n.replace(/[<>&"\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '').trim()].slice(0, 10).join('').trim();
}

/** The chat's default for a user without a nickname. */
export const defaultNick = (uid: string) => `사용자${uid.slice(-4)}`;

/**
 * The chat nickname: one read-only Firestore GET (`users/{uid}`, field `nickname`) with the user's own ID token, so
 * the chat's security rules apply. undefined = could not read it (keep the stored one); '' = the user has none.
 */
export async function readNickname(uid: string, idToken: string, fetcher: Fetch, projectId: string = LOLCAST.projectId): Promise<string | undefined> {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}?mask.fieldPaths=nickname`;
  try {
    const r = await fetcher(url, { headers: { Authorization: `Bearer ${idToken}` } });
    if (r.status === 404) return '';
    if (!r.ok) return undefined;
    const doc = (await r.json()) as { fields?: { nickname?: { stringValue?: string } } };
    return cleanNick(doc.fields?.nickname?.stringValue ?? '');
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------- the link (Lobby storage)

/**
 * Log-in: the link for this uid (created on first log-in), its nickname updated when it changed in the chat.
 * Reads: the link + the account index for the nickname (2). Writes: only when new or changed (1).
 * A nickname that is also a samguk-td account's name is shown with LOLCAST_MARK (the account stays its owner's).
 */
export async function lolcastLogIn(kv: KV, uid: string, chatNick: string | undefined, now: number): Promise<Identity> {
  const old = await kv.get<LolcastLink>(lolcastKey(uid));
  const nick = chatNick || old?.nick || defaultNick(uid);
  const shown = (await kv.get(accountKey(nick))) ? `${nick}${LOLCAST_MARK}` : nick;
  const link: LolcastLink = { nick, shown, pub: old?.pub ?? (await pubId(`lolcast:${uid}`)), at: now };
  if (!old || old.nick !== nick || old.shown !== shown) await kv.put(lolcastKey(uid), link);
  return { nick: link.shown, pub: link.pub };
}
