// 증강 개인 synergies in the UI: the 12 tags' names / icons / tier texts, the named combos' names and effect lines
// (src/sim/aug/synergy.ts is the engine; config/augment.ts AUG_SYNERGY / AUG_COMBOS the data). Effect lines are the
// blocks' FX lines (aug-nums.ts) as catalog templates: the Korean line with its numbers as {0} {1} ... is the key
// (src/i18n/lang/*.json), the numbers are filled in - so a balance change never needs a new translation.
import { AUG_COMBOS, AUG_SYNERGY, AUG_TAGS, type AugCombo, type AugTag } from '../../config/augment';
import { lang, t, tt } from '../i18n';
import { FX, fracHint, NUM_RE } from './aug-nums';
import { name as blockName } from './aug-text';

/** Each tag's icon: the block icon (art/ui/aug/icons) that stands for it. */
export const TAG_ICON: Record<AugTag, string> = {
  fire: 'burn', frost: 'frost', poison: 'poison', bolt: 'chain', rapid: 'aspd', pierce: 'pierce',
  blast: 'corpse', bounce: 'bounce', growth: 'atk', gamble: 'dice', execute: 'execute', summon: 'shadow',
};
export const tagName = (tag: AugTag): string => t(AUG_SYNERGY[tag].ko);
export const comboName = (c: AugCombo): string => t(c.ko);

type Blk = { id: string; v: number; n?: number };

/** A block's FX line as a catalog template: [key with {i}, the numbers]. */
export function fxTemplate(b: Blk): [string, string[]] | null {
  const f = FX[b.id];
  if (!f) return null;
  const ko = f(b.v, b.n)[0];
  const vals = ko.match(NUM_RE) ?? [];
  let i = 0;
  return [ko.replace(NUM_RE, () => `{${i++}}`), vals];
}

/** A block's effect line in the page's language. */
export function fxLine(b: Blk): string {
  const tp = fxTemplate(b);
  if (!tp) return blockName(b.id);
  const parts = tp[0].split(/\{\d+\}/);
  const line = tt(Object.assign([...parts], { raw: parts }) as unknown as TemplateStringsArray, ...tp[1]);
  // (a fractional arrow count: what it means in play - "about 1 extra arrow every 2-3 volleys")
  const h = b.id === 'arrows' || b.id === 'streak' ? fracHint(b.v, b.id === 'arrows' ? 'shot' : 'step', lang) : '';
  return h ? `${line}${lang === 'zh' || lang === 'ja' ? '' : ' '}${h}` : line;
}

/** A tier's blocks, a block without its own n taking the last tier's (rain, orbs: the tiers add on top). */
export function tierBlocks(tag: AugTag, k: number): Blk[] {
  const tiers = AUG_SYNERGY[tag].tiers;
  return tiers[k].blocks.map((b) => {
    if (b.n !== undefined) return b;
    for (let j = k - 1; j >= 0; j--) {
      const n = tiers[j].blocks.find((x) => x.id === b.id && x.n !== undefined)?.n;
      if (n !== undefined) return { ...b, n };
    }
    return b;
  });
}

/** The hit sources a combo amplifies that are not block names. */
const SRC_NAME: Record<string, string> = { shatter: '산산조각', bolt: '번개' };
/** A combo's effect lines: its blocks, then its damage boost. */
export function comboLines(c: AugCombo): string[] {
  const out = (c.blocks ?? []).map(fxLine);
  if (c.amp) {
    const names = c.amp.src.map((s) => (SRC_NAME[s] ? t(SRC_NAME[s]) : blockName(s))).join(' · ');
    out.push(tt`${names} 피해 +${Math.round(c.amp.v * 100)}%`);
  }
  return out;
}

/** Every template the synergy texts use (test/aug-syn-ui.test.ts checks that each is in the catalogs). */
export function synTextKeys(): string[] {
  const keys = new Set<string>(['{0} 피해 +{1}%', ...Object.values(SRC_NAME)]);
  for (const tag of AUG_TAGS) {
    keys.add(AUG_SYNERGY[tag].ko);
    AUG_SYNERGY[tag].tiers.forEach((_, k) => tierBlocks(tag, k).forEach((b) => keys.add(fxTemplate(b)?.[0] ?? b.id)));
  }
  for (const c of AUG_COMBOS) {
    keys.add(c.ko);
    for (const b of c.blocks ?? []) keys.add(fxTemplate(b)?.[0] ?? b.id);
  }
  return [...keys];
}
