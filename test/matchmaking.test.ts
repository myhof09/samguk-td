// Matchmaking (onestore edition): who is paired with whom, the 경쟁 rating gap widening with the wait, players who
// started alone (an offer, never two of them together), Elo.
import { describe, expect, it } from 'vitest';
import { MATCH, canPair, elo, offerReady, pairs, vsGap, type Waiter } from '../src/net/match';

const w = (pid: string, o: Partial<Waiter> = {}): Waiter => ({ pid, nick: pid, kind: 'coop', rating: 1000, since: 0, ...o });

describe('matchmaking', () => {
  it('빠른 매칭: any two, the longest waiting first; an odd one keeps waiting', () => {
    const p = pairs([w('c', { since: 3 }), w('a', { since: 1 }), w('b', { since: 2 })], 10);
    expect(p.map(([x, y]) => [x.pid, y.pid])).toEqual([['a', 'b']]);
  });

  it('경쟁: the allowed rating gap widens with the wait', () => {
    expect(vsGap(0)).toBe(MATCH.vsGapStart);
    expect(vsGap(10_000)).toBe(MATCH.vsGapStart + 10 * MATCH.vsGapPerSec);
    expect(vsGap(10 * 60_000)).toBe(MATCH.vsGapMax);
    const a = w('a', { kind: 'vs', rating: 1000, since: 0 });
    const b = w('b', { kind: 'vs', rating: 1400, since: 0 });
    expect(canPair(a, b, 1_000)).toBe(false); // gap 400 > 175 at 1 s
    const at = ((400 - MATCH.vsGapStart) / MATCH.vsGapPerSec) * 1000;
    expect(canPair(a, b, at + 1)).toBe(true); // ~10 s later it is allowed
    expect(pairs([a, b], 1_000)).toEqual([]);
    expect(pairs([a, b], at + 1)).toHaveLength(1);
  });

  it('경쟁: the closest rating within the gap is taken; kinds never mix', () => {
    const a = w('a', { kind: 'vs', rating: 1000 });
    const far = w('far', { kind: 'vs', rating: 1120, since: 0 });
    const near = w('near', { kind: 'vs', rating: 1030, since: 5 });
    const coop = w('coop', { since: 0 });
    const p = pairs([a, far, near, coop], 10);
    expect(p.map(([x, y]) => [x.pid, y.pid])).toEqual([['a', 'near']]);
  });

  it('started alone: paired only with someone waiting at the screen (an offer), never two alone players', () => {
    expect(pairs([w('s1', { soft: true }), w('s2', { soft: true, since: 1 })], 10)).toEqual([]);
    const p = pairs([w('s1', { soft: true }), w('h', { since: 1 })], 10);
    expect(p).toHaveLength(1);
    // an offer is ready when every alone player accepted
    const [x, y] = p[0];
    expect(offerReady(x, y)).toBe(false);
    expect(offerReady({ ...x, accepted: true }, y)).toBe(true);
    // a player with a pending offer is not paired again
    expect(pairs([w('a', { offer: 'z' }), w('b')], 10)).toEqual([]);
  });

  it('Elo: a win against a stronger player gains more', () => {
    expect(elo(1000, 1000, 1)).toBe(1016);
    expect(elo(1000, 1000, 0)).toBe(984);
    expect(elo(1000, 1400, 1)).toBeGreaterThan(elo(1000, 1000, 1));
    expect(elo(1000, 1000, 0.5)).toBe(1000);
  });
});
