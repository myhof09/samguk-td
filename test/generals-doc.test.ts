// docs/generals.md and the tooltips must show the balance numbers (both are generated from the config).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALANCE, GENERALS } from '../config/balance';
import { generalsDoc } from '../config/generalsDoc';
import { GENERAL_TEXT } from '../config/generalText';

describe('general skill text', () => {
  it('docs/generals.md is up to date (npx tsx scripts/gen-generals-doc.ts)', () => {
    const doc = readFileSync('docs/generals.md', 'utf8').replace(/\r\n/g, '\n');
    expect(generalsDoc(doc)).toBe(doc);
  });

  it('every general has text, and the text carries the config numbers', () => {
    for (const g of Object.values(GENERALS).flat()) expect(GENERAL_TEXT[g.id]?.ko).toBeTruthy();
    expect(GENERAL_TEXT.xiahoudun.ko).toContain(`${Math.round(BALANCE.skills.xiahoudun.below * 100)}%`);
    expect(GENERAL_TEXT.sunce.ko).toContain(`${BALANCE.skills.sunce.mult}배`);
  });
});
