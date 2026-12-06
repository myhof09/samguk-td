// 증강 개인 synergy UI texts (src/game/aug-syn.ts): every tag name, tier line, combo name and combo line has its
// en / zh / ja catalog entry, and no tier line is missing a number.
import { describe, expect, it } from 'vitest';
import { AUG_COMBOS, AUG_SYNERGY, AUG_TAGS } from '../config/augment';
import en from '../src/i18n/lang/en.json';
import zh from '../src/i18n/lang/zh.json';
import ja from '../src/i18n/lang/ja.json';
import { comboLines, fxLine, synTextKeys, tierBlocks } from '../src/game/aug-syn';

describe('증강 개인 synergy texts', () => {
  it('are all in the catalogs', () => {
    for (const cat of [en, zh, ja] as Record<string, string>[]) expect(synTextKeys().filter((k) => !(k in cat))).toEqual([]);
  });
  it('have every number filled', () => {
    for (const tag of AUG_TAGS) AUG_SYNERGY[tag].tiers.forEach((_, k) => tierBlocks(tag, k).forEach((b) => expect(fxLine(b)).not.toMatch(/undefined|NaN/)));
    for (const c of AUG_COMBOS) for (const l of comboLines(c)) expect(l).not.toMatch(/undefined|NaN/);
  });
});
