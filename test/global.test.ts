import { describe, expect, it } from 'vitest';
import { cleanNick, foldNick, nickBlocked, NICK_RE_ANY } from '../src/net/nickfilter';
import { GLOBAL_DAILY, GLOBAL_LIMITS, RateLimiter } from '../src/net/ratelimit';

describe('global edition: nickname rules', () => {
  it('accepts letters and digits of any script, 2-12 characters', () => {
    for (const ok of ['Tiger7', '관우장군', '曹操', '織田信長', 'ひらがな', 'José_88', 'Привет'.slice(0, 6)]) expect(NICK_RE_ANY.test(ok), ok).toBe(true);
    for (const bad of ['a', 'x'.repeat(13), 'has space', 'a<b>c', '<>', 'a-b', '😀😀']) expect(NICK_RE_ANY.test(bad), bad).toBe(false);
  });

  it('blocks abusive terms in four languages, also disguised', () => {
    for (const bad of ['fuck_you', 'F.U.C.K', 'fuuuuck', 'sh1t', 'b!tch', '씨발놈', '시.발', '병 신', '傻逼', '他妈的', 'ちんこ', 'クソ野郎', 'Admin01', '운영자', 'ADM1N', 'http://x', 'a.com', 'x@y'])
      expect(nickBlocked(bad), bad).toBe(true);
  });

  it('lets ordinary names through', () => {
    for (const ok of ['Guest', 'Tiger7', '관우', '曹操', '織田信長', 'Classic', 'Sushi', '맑은하늘', 'Hello']) expect(nickBlocked(ok), ok).toBe(false);
  });

  it('cleanNick strips markup and invisible characters and cuts at 12 characters', () => {
    expect(cleanNick('a<b>"c&', 'Guest')).toBe('abc');
    expect(cleanNick('‮evil​', 'Guest')).toBe('evil');
    expect(cleanNick('   ', 'Guest')).toBe('Guest');
    expect([...cleanNick('가나다라마바사아자차카타파하', 'Guest')]).toHaveLength(12);
    expect(foldNick('Ｆｕｃｋ')).toBe('fuck');
  });
});

describe('global edition: rate limits', () => {
  it('lets max requests through per window, then refuses, then lets more through', () => {
    const rl = new RateLimiter();
    const lim = GLOBAL_LIMITS['/create'];
    for (let i = 0; i < lim.max; i++) expect(rl.allow('ip', lim, i * 1000)).toBe(true);
    expect(rl.allow('ip', lim, 10_000)).toBe(false);
    expect(rl.allow('other', lim, 10_000)).toBe(true);
    expect(rl.allow('ip', lim, lim.windowMs + 5000)).toBe(true);
  });

  it('has a daily cap above the short window and keeps its memory bounded', () => {
    for (const [p, d] of Object.entries(GLOBAL_DAILY)) expect(d.max).toBeGreaterThan(GLOBAL_LIMITS[p].max);
    const rl = new RateLimiter();
    for (let i = 0; i < 30000; i++) rl.allow(`k${i}`, { max: 1, windowMs: 1000 }, i);
    expect(rl.size()).toBeLessThan(30000);
  });
});
