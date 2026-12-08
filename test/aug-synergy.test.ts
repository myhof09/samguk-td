// 증강 개인 synergies: tiers at 2 / 3 / 4 cards of a tag (2026-12-09; was 2 / 4 / 6), named combos fire once and are recorded, the offers' tag
// weighting (deterministic, a real lean), the UI helpers, one replay hash.
import { describe, expect, it } from 'vitest';
import { AUG_SYNERGY, type AugTag } from '../config/augment';
import { AUG_CARDS, augDrawOf, augGrant } from '../src/sim/aug';
import { comboList, tagCounts, tierOf, wouldRaise } from '../src/sim/aug/synergy';
import { createSim, hashState, step, type SimEvent } from '../src/sim/sim';
import { validateSynergy } from '../scripts/aug-validate';
import { AUG_API as A } from '../src/sim/aug/registry';
import { rig } from './aug-w1-util';

const game = (seed = 5) => {
  const s = createSim(seed, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: '황충' } as never]);
  return s;
};
/** silver cards with only this tag and only one block (not one of the tiers' own blocks twice by accident) */
const only = (tag: AugTag) => AUG_CARDS.filter((c) => c.r === 'silver' && c.tags?.length === 1 && c.tags[0] === tag && c.b.length === 1).map((c) => c.id);
const oneBlock = (id: string) => AUG_CARDS.find((c) => c.r === 'silver' && c.b.length === 1 && c.b[0].id === id)!.id;

describe('증강 개인 synergies', () => {
  it('the data is valid', () => {
    expect(validateSynergy()).toEqual([]);
  });

  it('tiers apply at 2 / 3 / 4 cards, their blocks once each', () => {
    const s = game();
    const ag = s.ag!;
    const ids = only('rapid').filter((id) => AUG_CARDS.find((c) => c.id === id)!.b[0].id !== 'aspd').slice(0, 6); // (no aspd cards: the tiers' aspd adds up alone)
    expect(ids.length).toBe(6);
    const tierAspd = (k: number) => AUG_SYNERGY.rapid.tiers.slice(0, k).reduce((p, t) => p + t.blocks.filter((b) => b.id === 'aspd').reduce((q, b) => q + b.v, 0), 0);
    const want = [0, 1, 2, 3, 3, 3];
    const ev: SimEvent[] = [];
    ids.forEach((id, i) => {
      augGrant(s, id, ev);
      expect(ag.syn?.rapid ?? 0).toBe(want[i]);
      expect(ag.synN?.rapid).toBe(i + 1);
      expect(ag.st.aspd ?? 0).toBeCloseTo(tierAspd(want[i]), 6);
    });
    expect(ev.filter((e) => e.e === 'augSyn').map((e) => (e as { tier: number }).tier)).toEqual([1, 2, 3]);
  });

  it('a combo fires once when both blocks are held, and is recorded', () => {
    const s = game();
    const ag = s.ag!;
    const ev: SimEvent[] = [];
    augGrant(s, oneBlock('frost'), ev);
    expect(ag.combos ?? []).not.toContain('steam');
    augGrant(s, oneBlock('burn'), ev);
    expect(ag.combos).toContain('steam');
    expect(ag.st.steam).toBeGreaterThan(0);
    const burn2 = AUG_CARDS.filter((c) => c.r === 'silver' && c.b.length === 1 && c.b[0].id === 'burn')[1].id;
    augGrant(s, burn2, ev);
    expect(ev.filter((e) => e.e === 'augCombo' && (e as { id: string }).id === 'steam').length).toBe(1);
    expect(comboList(ag.combos).find((c) => c.id === 'steam')!.found).toBe(true);
  });

  it('a combo amp multiplies its sources only', () => {
    const r = rig();
    const e = r.add(3, 3);
    const hit = (src: string) => A.hit(r.s, e, 100, { src, crit: false, nf: true }, r.ev)!.dealt;
    const plain = hit('beam');
    r.s.ag!.camp = { beam: 1.3 };
    expect(hit('beam') / plain).toBeCloseTo(1.3, 2);
    expect(hit('arrow') / plain).toBeCloseTo(1, 2);
  });

  it('offers lean toward held tags (x1.5), deterministically', () => {
    const draw = (held: Partial<Record<AugTag, number>>) => {
      let n = 0;
      for (let k = 0; k < 3000; k++) {
        const id = augDrawOf({ rng: k * 2654435761 }, 'silver', 1, new Set(), held)[0];
        if (AUG_CARDS.find((c) => c.id === id)!.tags!.includes('rapid')) n++;
      }
      return n / 3000;
    };
    const plain = draw({});
    const lean = draw({ rapid: 2 });
    expect(lean).toBeGreaterThan(plain + 0.05);
    expect(lean).toBeLessThan(plain * 1.6);
    expect(draw({ rapid: 2 })).toBe(lean);
  });

  it('UI helpers: tagCounts, tierOf, wouldRaise', () => {
    const ids = only('fire').slice(0, 3);
    expect(tagCounts(ids).fire).toBe(3);
    expect([0, 1, 2, 3, 4, 5, 6, 9].map((n) => tierOf('fire', n))).toEqual([0, 0, 1, 2, 3, 3, 3, 3]);
    const w = wouldRaise(only('fire')[3], ids);
    expect(w).toEqual([{ tag: 'fire', from: 3, to: 4, tierFrom: 2, tierTo: 3, up: true }]);
  });

  it('same commands -> same state (synergies and combos)', () => {
    const play = () => {
      const s = game(21);
      for (const id of [...only('bolt').slice(0, 4), oneBlock('poison'), oneBlock('chain'), ...only('blast').slice(0, 2)]) augGrant(s, id);
      for (let i = 0; i < 1500; i++) {
        const ag = s.ag!;
        step(s, ag.off && s.tick - ag.off.at === 20 ? [{ t: 'augPick', seat: 1, i: 0 } as never] : []);
      }
      return { h: hashState(s), syn: s.ag!.syn, combos: s.ag!.combos };
    };
    const a = play();
    expect(a.combos).toContain('toxicbolt');
    expect(a.syn?.bolt).toBeGreaterThanOrEqual(2);
    expect(play()).toEqual(a);
  });
});
