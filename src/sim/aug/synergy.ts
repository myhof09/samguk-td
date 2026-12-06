// 증강 개인 synergies (2026-12-06): the tags' TFT-style tiers (2 / 4 / 6 picked cards of one tag -> tier 1 / 2 / 3) and the
// named two-block combos (hidden until found). Data: config/augment.ts (AUG_TAGS, AUG_SYNERGY, AUG_COMBOS). The pure
// helpers at the top are for the UI too (no sim state needed); synApply is the engine's part (src/sim/aug.ts calls it
// after every card added). Contract: docs/augment-solo.md.
//
// State (plain data in ag): syn = the tier applied per tag (only tags at tier >= 1), synN = picked cards per tag,
// combos = found combo ids in the order found, camp = the combos' damage factor per hit source.

import { AUG_BLOCK, AUG_COMBOS, AUG_SYN_WEIGHT, AUG_SYNERGY, AUG_TAGS, type AugCard, type AugCombo, type AugTag } from '../../../config/augment';
import cardsJson from '../../data/augments.json';
import type { SimEvent, SimState } from '../sim';
import { augHook } from './registry';
import type { AugState } from './types';

const CARD = Object.fromEntries((cardsJson as AugCard[]).map((c) => [c.id, c])) as Record<string, AugCard>;
const cardOf = (c: string | AugCard): AugCard | undefined => (typeof c === 'string' ? CARD[c] : c);

// ---------------------------------------------------------------- pure helpers (UI)

/** Picked cards per tag (cards: ids or cards). Tags in AUG_TAGS order; tags with no card are left out. */
export function tagCounts(cards: (string | AugCard)[]): Partial<Record<AugTag, number>> {
  const n: Partial<Record<AugTag, number>> = {};
  for (const x of cards) for (const t of cardOf(x)?.tags ?? []) n[t] = (n[t] ?? 0) + 1;
  const out: Partial<Record<AugTag, number>> = {};
  for (const t of AUG_TAGS) if (n[t]) out[t] = n[t];
  return out;
}

/** The tier (0..3) n cards of a tag reach. */
export function tierOf(tag: AugTag, n: number): number {
  let k = 0;
  for (const t of AUG_SYNERGY[tag].tiers) if (n >= t.need) k++;
  return k;
}

/** The next tier's need of a tag at n cards (undefined at the top tier): for "불꽃 3/4". */
export function nextNeed(tag: AugTag, n: number): number | undefined {
  return AUG_SYNERGY[tag].tiers.find((t) => n < t.need)?.need;
}

/** What picking `card` would change: every tag of it with its count before / after and its tier before / after
 *  (the "불꽃 3→4" hint; `up` = the tier rises). */
export function wouldRaise(card: string | AugCard, held: (string | AugCard)[]): { tag: AugTag; from: number; to: number; tierFrom: number; tierTo: number; up: boolean }[] {
  const c = cardOf(card);
  if (!c) return [];
  const n = tagCounts(held);
  return (c.tags ?? []).map((tag) => {
    const from = n[tag] ?? 0;
    const tierFrom = tierOf(tag, from);
    const tierTo = tierOf(tag, from + 1);
    return { tag, from, to: from + 1, tierFrom, tierTo, up: tierTo > tierFrom };
  });
}

/** Every combo (for a "found combos" list: show `found` ones by name, the rest as ???). */
export function comboList(found: string[] = []): (AugCombo & { found: boolean })[] {
  return AUG_COMBOS.map((c) => ({ ...c, found: found.includes(c.id) }));
}

/** The blocks on picked cards (combos need both of theirs). */
export function heldBlocks(cards: (string | AugCard)[]): Set<string> {
  const out = new Set<string>();
  for (const x of cards) for (const b of cardOf(x)?.b ?? []) out.add(b.id);
  return out;
}

/** Combos active with these cards (the ones a pick of `card` would complete: comboList minus active, with it added). */
export function activeCombos(cards: (string | AugCard)[]): AugCombo[] {
  const h = heldBlocks(cards);
  return AUG_COMBOS.filter((c) => h.has(c.needs[0]) && h.has(c.needs[1]));
}

/** An offer's weight of a card: x AUG_SYN_WEIGHT when it shares a tag the player holds. */
export const offerWeight = (c: AugCard, held: Partial<Record<AugTag, number>>): number => ((c.tags ?? []).some((t) => (held[t] ?? 0) > 0) ? AUG_SYN_WEIGHT : 1);

// ---------------------------------------------------------------- engine

/** Add a synergy / combo block to the state (summed like a card's; reroll: given at once). */
function grant(ag: AugState, b: { id: string; v: number; n?: number }) {
  if (!AUG_BLOCK[b.id]) return;
  if (b.id === 'reroll') ag.rr += b.v;
  ag.st[b.id] = (ag.st[b.id] ?? 0) + b.v;
  if (b.n !== undefined) ag.sn[b.id] = ag.sn[b.id] === undefined ? b.n : Math.min(ag.sn[b.id], b.n);
}

/** Balance scripts only: skip one tag's tiers (its effect alone) or all synergies. */
export const SYN_DEBUG = { skip: '' as string, off: false };

/** After a card was added: raise tag tiers (their blocks, once each), activate new combos (blocks, amps, one event). */
export function synApply(s: SimState, ev: SimEvent[]) {
  const ag = s.ag!;
  const n = tagCounts(ag.cards);
  const syn = (ag.syn ??= {});
  ag.synN = n as Record<string, number>;
  for (const tag of AUG_TAGS) {
    if (SYN_DEBUG.off || tag === SYN_DEBUG.skip) continue;
    const want = tierOf(tag, n[tag] ?? 0);
    const had = syn[tag] ?? 0;
    if (want <= had) continue;
    for (let k = had; k < want; k++) for (const b of AUG_SYNERGY[tag].tiers[k].blocks) grant(ag, b);
    syn[tag] = want;
    ev.push({ e: 'augSyn', tag, tier: want });
  }
  const h = heldBlocks(ag.cards);
  const found = (ag.combos ??= []);
  for (const c of AUG_COMBOS) {
    if (found.includes(c.id) || !h.has(c.needs[0]) || !h.has(c.needs[1])) continue;
    found.push(c.id);
    for (const b of c.blocks ?? []) grant(ag, b);
    if (c.amp) {
      const m = (ag.camp ??= {});
      for (const src of c.amp.src) m[src] = (m[src] ?? 1) * (1 + c.amp.v);
    }
    ev.push({ e: 'augCombo', id: c.id });
  }
}

// the combos' damage factors by hit source
augHook('mult', (_s, ag, h) => ag.camp?.[h.src] ?? 1);
