// Optional accounts: sign-up / log-in / tokens, nickname uniqueness, records moved on sign-up, the failed-login
// limit, and that no password is ever stored.
import { describe, expect, it } from 'vitest';
import { ACCOUNTS, accountKey, FailLimiter, logIn, makeToken, nameKey, signUp, tokenSecret, verifyToken, type Account } from '../src/net/accounts';
import { emptyHof, emptyProfile, HOF_KEY, profileKey, pubId, type KV } from '../src/net/records';

function store() {
  const map = new Map<string, unknown>();
  let reads = 0;
  let writes = 0;
  const kv: KV = {
    get: async <T,>(k: string) => {
      reads++;
      return map.get(k) as T | undefined;
    },
    put: async <T,>(k: string, v: T) => {
      writes++;
      map.set(k, structuredClone(v));
    },
  };
  return { kv, map, counts: () => ({ reads, writes }), reset: () => ((reads = 0), (writes = 0)) };
}

describe('accounts', () => {
  it('signs up, logs in with the right password only, and stores no password', async () => {
    const { kv, map } = store();
    const r = await signUp(kv, '조자룡', 'correct horse', 'browser-1', 1000);
    expect(r.ok).toBe(true);
    const acc = map.get(accountKey('조자룡')) as Account;
    expect(acc.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(acc.iter).toBe(ACCOUNTS.iterations);
    expect(JSON.stringify([...map.values()])).not.toContain('correct horse');
    expect((await logIn(kv, '조자룡', 'correct horse'))?.nick).toBe('조자룡');
    expect(await logIn(kv, '조자룡', 'wrong password')).toBeNull();
    expect(await logIn(kv, '없는사람', 'correct horse')).toBeNull();
  });

  it('nicknames are unique (case-insensitive) and checked: 2-12 Korean / English / digits, password 8+', async () => {
    const { kv } = store();
    expect((await signUp(kv, 'Zilong', 'password1', 'b1', 1)).ok).toBe(true);
    expect(await signUp(kv, 'zilong', 'password2', 'b2', 2)).toEqual({ ok: false, error: '이미 있는 닉네임입니다' });
    expect((await signUp(kv, 'a', 'password1', 'b3', 3)).ok).toBe(false);
    expect((await signUp(kv, '닉네임은열두자를넘으면안됨', 'password1', 'b3', 3)).ok).toBe(false);
    expect((await signUp(kv, '띄어 쓰기', 'password1', 'b3', 3)).ok).toBe(false);
    expect((await signUp(kv, '짧은비번', '1234567', 'b3', 3)).ok).toBe(false);
  });

  it("moves this browser's records into the account on sign-up (profile, hall of fame names, name search)", async () => {
    const { kv, map, counts, reset } = store();
    const pub = await pubId('browser-9');
    const pr = { ...emptyProfile(pub, '손님닉'), games: 3 };
    map.set(profileKey(pub), pr);
    map.set(HOF_KEY, { ...emptyHof(), avg: [{ pub, nick: '손님닉', v: 10, n: 3 }] });
    reset();
    const r = await signUp(kv, '관운장', 'password1', 'browser-9', 5);
    expect(r.ok && r.account.pub).toBe(pub);
    expect((map.get(profileKey(pub)) as typeof pr).nick).toBe('관운장');
    expect((map.get(profileKey(pub)) as typeof pr).games).toBe(3);
    expect((map.get(HOF_KEY) as ReturnType<typeof emptyHof>).avg[0].nick).toBe('관운장');
    expect(map.get(nameKey('관운장'))).toBe(pub);
    // one read + write for the account, the profile and the hall of fame, one name index write
    expect(counts()).toEqual({ reads: 3, writes: 4 });
    reset();
    await logIn(kv, '관운장', 'password1');
    expect(counts()).toEqual({ reads: 1, writes: 0 }); // log-in: one read
  });

  it('session tokens: verified without storage, tamper-proof, expire after the configured days', async () => {
    const { kv } = store();
    const secret = await tokenSecret(kv);
    const t = await makeToken(secret, { nick: '조자룡', pub: 'abcd1234abcd1234' }, 0);
    expect(await verifyToken(secret, t, 1000)).toEqual({ nick: '조자룡', pub: 'abcd1234abcd1234' });
    expect(await verifyToken(secret, t, ACCOUNTS.tokenDays * 86_400_000 + 1)).toBeNull();
    const [body, sig] = t.split('.');
    expect(await verifyToken(secret, `${body}x.${sig}`, 1000)).toBeNull();
    expect(await verifyToken(secret, `${body}.${'0'.repeat(64)}`, 1000)).toBeNull();
    expect(await verifyToken(await tokenSecret(store().kv), t, 1000)).toBeNull(); // another server's key
    expect(await tokenSecret(kv)).toBeTruthy(); // the key is kept: same store, same key
    expect(await verifyToken(await tokenSecret(kv), t, 1000)).not.toBeNull();
  });

  it('failed log-ins: 5 per 10 minutes per key, then blocked until the window passes', () => {
    const f = new FailLimiter();
    for (let i = 0; i < ACCOUNTS.failMax; i++) {
      expect(f.blocked('n:조자룡', i * 1000)).toBe(false);
      f.fail('n:조자룡', i * 1000);
    }
    expect(f.blocked('n:조자룡', 10_000)).toBe(true);
    expect(f.blocked('ip:1.2.3.4', 10_000)).toBe(false);
    expect(f.blocked('n:조자룡', ACCOUNTS.failWindowMs + 5_000)).toBe(false);
  });
});
