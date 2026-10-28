// 롤캐 계정: the Firebase ID token check (RS256, Google's keys cached by Cache-Control, aud / iss / exp / sub), the
// read-only nickname GET, and the link (created on first log-in, renamed when the chat nickname changes, a mark when a
// samguk-td account has that name, only uid + nickname kept, storage reads / writes per log-in).
import { beforeEach, describe, expect, it } from 'vitest';
import { accountKey, makeToken, signUp, tokenSecret, verifyToken } from '../src/net/accounts';
import { cleanNick, LOLCAST, LOLCAST_MARK, lolcastKey, lolcastLogIn, maxAge, readNickname, resetKeyCache, verifyIdToken } from '../src/net/lolcast';
import type { KV } from '../src/net/records';

const P = LOLCAST.projectId;
const NOW = 1_800_000_000_000;
const t = NOW / 1000;
const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

const pair = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const keys = { a: await pair(), b: await pair() };

async function jwt(claims: Record<string, unknown>, kid = 'a', key = keys.a.privateKey, alg = 'RS256') {
  const body = `${enc({ alg, kid, typ: 'JWT' })}.${enc({ aud: P, iss: `https://securetoken.google.com/${P}`, sub: 'uid-123', iat: t - 10, auth_time: t - 10, exp: t + 3600, ...claims })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body));
  return `${body}.${Buffer.from(sig).toString('base64url')}`;
}

/** Google's JWK endpoint with these kids; counts fetches. */
function google(kids: (keyof typeof keys)[], cc = 'public, max-age=3600') {
  let calls = 0;
  const f = async (url: string) => {
    calls++;
    expect(url).toContain('securetoken@system.gserviceaccount.com');
    const list = await Promise.all(kids.map(async (k) => ({ ...(await crypto.subtle.exportKey('jwk', keys[k].publicKey)), kid: k, alg: 'RS256', use: 'sig' })));
    return new Response(JSON.stringify({ keys: list }), { headers: { 'Cache-Control': cc } });
  };
  return { f, calls: () => calls };
}

function store() {
  const map = new Map<string, unknown>();
  let reads = 0;
  let writes = 0;
  const kv: KV = {
    get: async <T,>(k: string) => (reads++, map.get(k) as T | undefined),
    put: async <T,>(k: string, v: T) => void (writes++, map.set(k, structuredClone(v))),
  };
  return { kv, map, counts: () => ({ reads, writes }), reset: () => ((reads = 0), (writes = 0)) };
}

beforeEach(() => resetKeyCache());

describe('lolcast ID token', () => {
  it('accepts a token of the chat project signed by a Google key -> uid', async () => {
    expect(await verifyIdToken(await jwt({}), google(['a']).f, NOW)).toBe('uid-123');
  });

  it('rejects another project, another issuer, expired, future iat, no sub, bad signature, unknown key, other alg', async () => {
    const g = google(['a']).f;
    const bad = [
      await jwt({ aud: 'other-project' }),
      await jwt({ iss: 'https://securetoken.google.com/other-project' }),
      await jwt({ iss: 'https://accounts.google.com' }),
      await jwt({ exp: t - 1 }),
      await jwt({ iat: t + 3600 }),
      await jwt({ auth_time: t + 3600 }),
      await jwt({ sub: '' }),
      await jwt({}, 'a', keys.b.privateKey), // signed by someone else's key under Google's kid
      await jwt({}, 'zz'),
      await jwt({}, 'a', keys.a.privateKey, 'none'),
      'not.a.token',
      '',
    ];
    for (const tok of bad) expect(await verifyIdToken(tok, g, NOW)).toBeNull();
    const tok = await jwt({});
    const [h, p, s] = tok.split('.');
    const forged = `${h}.${enc({ ...JSON.parse(Buffer.from(p, 'base64url').toString()), sub: 'someone-else' })}.${s}`;
    expect(await verifyIdToken(forged, g, NOW)).toBeNull();
  });

  it("caches Google's keys for the Cache-Control max-age, refetches after it or for a new kid", async () => {
    const g = google(['a', 'b'], 'public, max-age=600, must-revalidate');
    const tok = await jwt({});
    for (let i = 0; i < 5; i++) expect(await verifyIdToken(tok, g.f, NOW + i * 1000)).toBe('uid-123');
    expect(g.calls()).toBe(1);
    await verifyIdToken(tok, g.f, NOW + 601_000);
    expect(g.calls()).toBe(2);
    resetKeyCache();
    const only = google(['a']);
    await verifyIdToken(tok, only.f, NOW);
    await verifyIdToken(await jwt({}, 'b', keys.b.privateKey), only.f, NOW); // unknown kid: one refetch, still unknown
    expect(only.calls()).toBe(2);
    expect(maxAge('public, max-age=19317, must-revalidate, no-transform')).toBe(19317);
    expect(maxAge('no-store')).toBe(0);
    expect(maxAge(null)).toBe(0);
  });
});

describe('lolcast nickname (read-only)', () => {
  it("one GET of users/{uid} (nickname only) with the user's token; never writes", async () => {
    const seen: { url: string; init?: RequestInit }[] = [];
    const f = async (url: string, init?: RequestInit) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ fields: { nickname: { stringValue: ' 조자룡<b> ' } } }));
    };
    expect(await readNickname('uid-1', 'ID.TOK.EN', f)).toBe('조자룡b');
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe(`https://firestore.googleapis.com/v1/projects/${P}/databases/(default)/documents/users/uid-1?mask.fieldPaths=nickname`);
    expect(seen[0].init?.method ?? 'GET').toBe('GET');
    expect((seen[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer ID.TOK.EN');
    expect(await readNickname('u', 't', async () => new Response('', { status: 404 }))).toBe('');
    expect(await readNickname('u', 't', async () => new Response('', { status: 403 }))).toBeUndefined();
    expect(await readNickname('u', 't', async () => Promise.reject(new Error('net')))).toBeUndefined();
  });

  it('cleans: markup, control and bidi characters out, 10 characters at most', () => {
    expect(cleanNick('a‮b"c&d\u0007e')).toBe('abcde');
    expect(cleanNick('열한글자닉네임입니다요')).toBe('열한글자닉네임입니다');
  });
});

describe('lolcast link', () => {
  it('first log-in creates the link (uid + nickname only), later ones read it; the nickname follows the chat', async () => {
    const { kv, map, counts, reset } = store();
    const a = await lolcastLogIn(kv, 'uid-1', '관우', 1);
    expect(a.nick).toBe('관우');
    expect(counts()).toEqual({ reads: 2, writes: 1 });
    const link = map.get(lolcastKey('uid-1'));
    expect(Object.keys(link as object).sort()).toEqual(['at', 'nick', 'pub', 'shown']);
    reset();
    expect(await lolcastLogIn(kv, 'uid-1', '관우', 2)).toEqual(a);
    expect(counts()).toEqual({ reads: 2, writes: 0 }); // unchanged: no write
    reset();
    const b = await lolcastLogIn(kv, 'uid-1', '관운장', 3);
    expect(b).toEqual({ nick: '관운장', pub: a.pub }); // same records, new name
    expect(counts()).toEqual({ reads: 2, writes: 1 });
    expect((await lolcastLogIn(kv, 'uid-1', undefined, 4)).nick).toBe('관운장'); // chat unreadable: keep it
    expect((await lolcastLogIn(kv, 'uid-new-9a3f', '', 5)).nick).toBe('사용자9a3f'); // no chat nickname
    expect((await lolcastLogIn(kv, 'uid-2', '관운장', 6)).pub).not.toBe(a.pub);
  });

  it("a samguk-td account's name: shown with a mark, the account is left alone", async () => {
    const { kv, map } = store();
    await signUp(kv, '조자룡', 'password1', 'browser-1', 1);
    const before = JSON.stringify(map.get(accountKey('조자룡')));
    const id = await lolcastLogIn(kv, 'uid-7', '조자룡', 2);
    expect(id.nick).toBe(`조자룡${LOLCAST_MARK}`);
    expect(JSON.stringify(map.get(accountKey('조자룡')))).toBe(before);
    expect((await lolcastLogIn(kv, 'uid-7', '자룡', 3)).nick).toBe('자룡'); // renamed in the chat: no clash, no mark
  });

  it('our session token carries the chat nickname (also with spaces or the mark)', async () => {
    const secret = await tokenSecret(store().kv);
    for (const nick of ['롤캐 유저', `조자룡${LOLCAST_MARK}`, 'a·b']) {
      expect(await verifyToken(secret, await makeToken(secret, { nick, pub: 'abcd1234abcd1234' }, 0), 1)).toEqual({ nick, pub: 'abcd1234abcd1234' });
    }
  });
});
