import { describe, expect, it } from 'vitest';
import en from '../src/i18n/lang/en.json';
import zh from '../src/i18n/lang/zh.json';
import ja from '../src/i18n/lang/ja.json';
import notes from '../src/data/patchnotes.json';
import notesEn from '../src/data/patchnotes.en.json';
import { AWAKEN } from '../config/weapons';
import { GENERALS } from '../config/balance';
import { BOSS_NAME } from '../config/bosses';
import { GENERAL_QUOTES } from '../config/generalQuotes';
import { GENERAL_TEXT } from '../config/generalText';
import { RENDERED } from '../config/k';
import { BALANCE } from '../config/balance';
import { CHAMPIONS } from '../config/duel';
import { ITEMS } from '../config/items';
import { htmlTexts, isFlow, isHtml } from '../src/i18n/segment';

const LANGS = { en, zh, ja } as Record<string, Record<string, string>>;
const ph = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join(',');

describe('i18n catalogs (global edition)', () => {
  it('all three languages have the same keys', () => {
    const keys = Object.keys(en).sort();
    expect(Object.keys(zh).sort()).toEqual(keys);
    expect(Object.keys(ja).sort()).toEqual(keys);
  });

  it('every entry keeps its {n} placeholders (the object particles 을 / 를 are empty on purpose)', () => {
    for (const [lang, cat] of Object.entries(LANGS))
      for (const [k, v] of Object.entries(cat)) {
        if (k === '을' || k === '를' || k === '{0}{1} 팔고 {2}원을 받을까요?') continue;
        expect(ph(v), `${lang}: ${k.slice(0, 40)}`).toBe(ph(k));
        expect(v, `${lang}: ${k.slice(0, 40)}`).not.toBe('');
      }
  });

  it('data text the screens show through td() is translated (names, skills, quotes, boss names, combos)', () => {
    const need = new Set<string>();
    for (const list of Object.values(GENERALS)) for (const g of list) need.add(g.name);
    for (const n of Object.values(BOSS_NAME)) need.add(n);
    for (const c of Object.values(BALANCE.combos)) need.add(c.name);
    for (const c of CHAMPIONS) need.add(c.name); // 일기토 champions
    for (const i of ITEMS) need.add(i.name); // ...and items
    for (const a of Object.values(AWAKEN)) for (const s of [a.weapon, a.type, a.skill]) need.add(s);
    for (const q of Object.values(GENERAL_QUOTES)) need.add(q.ko);
    for (const g of Object.values(GENERAL_TEXT)) {
      const r = RENDERED.get(g.ko);
      need.add(r ? r.key : g.ko);
    }
    const missing = [...need].filter((k) => !(k in en));
    expect(missing).toEqual([]);
  });

  it('HTML keys without their own entry can be translated text node by text node', () => {
    for (const k of Object.keys(en).filter((x) => isHtml(x) && !isFlow(x))) for (const t of htmlTexts(k)) expect(en, t).toHaveProperty([t]);
  });

  it('English patch notes line up with the Korean ones', () => {
    for (const day of notes) expect((notesEn as Record<string, string[]>)[day.date]?.length, day.date).toBe(day.items.length);
  });
});
