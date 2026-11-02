import { describe, expect, it } from 'vitest';
import { GENERALS } from '../config/balance';
import en from '../src/i18n/lang/en.json';
import zh from '../src/i18n/lang/zh.json';
import ja from '../src/i18n/lang/ja.json';
import { SHORT_NAMES } from '../src/game/names';

const CAT: Record<string, Record<string, string>> = { en, zh, ja };
const NAMES = Object.values(GENERALS).flat().map((g) => g.name);

// The map's name labels (src/game/names.ts): a short form only for real generals, and no two generals look alike.
describe('general name labels', () => {
  for (const [lang, short] of Object.entries(SHORT_NAMES))
    it(`${lang}: short forms are generals' names and every label is unique`, () => {
      for (const k of Object.keys(short)) expect(NAMES).toContain(k);
      const labels = NAMES.map((n) => short[n] ?? CAT[lang]?.[n] ?? n);
      const seen = new Map<string, string>();
      for (const [i, l] of labels.entries()) {
        expect(seen.get(l), `${lang}: "${l}" for ${NAMES[i]} and ${seen.get(l)}`).toBeUndefined();
        seen.set(l, NAMES[i]);
      }
    });
});
