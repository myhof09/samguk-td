// 증강 개인 card texts (src/data/aug-text/{ko,en,zh,ja}.json): every {i} stands for the right number of the card (the
// order of its blocks' FX lines, src/game/aug-nums.ts), the numbers read easily once filled (multipliers as percents,
// no long decimals, a fractional arrow count explained), in all 4 languages.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUG_CARDS } from '../src/sim/aug';
import { DICE_LO, DICE_SPAN } from '../config/augment';
import { blockText } from '../src/game/aug-text';
import { arrowPhrase, cardFx, cardNums, chg, fillNums, fracHint, NUM_RE, rawMultipliers, textKeys } from '../src/game/aug-nums';

type Kind = 'x' | 'p' | 'n';
/** Each number of an FX line: a multiplier (x0.35), a percent (35%) or anything else. */
const kinds = (line: string): Kind[] =>
  [...line.matchAll(NUM_RE)].map((m) => (line[m.index! - 1] === 'x' ? 'x' : /^\s*%/.test(line.slice(m.index! + m[0].length)) ? 'p' : 'n'));
const LANGS = ['ko', 'en', 'zh', 'ja'] as const;
const TEXT = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(readFileSync(`src/data/aug-text/${l}.json`, 'utf8'))])) as Record<string, Record<string, { name: string; quest?: string; reward: string }>>;
const keys = textKeys(AUG_CARDS);
const fields = (e: { quest?: string; reward: string }) => [e.quest, e.reward].filter((s): s is string => !!s);
/** The number index of each arrow-count block of a card (arrows: its value; streak: its 2nd number). */
function arrowIdx(c: (typeof AUG_CARDS)[number]): { i: number; tok: string }[] {
  const out: { i: number; tok: string }[] = [];
  let idx = 0;
  for (const b of c.b) {
    const n = (cardFx({ ...c, b: [b] }).ko[0]?.match(NUM_RE) ?? []).length;
    if (b.id === 'arrows') out.push({ i: idx, tok: `{aa${idx}}` });
    if (b.id === 'streak') out.push({ i: idx + 1, tok: `{as${idx + 1}}` });
    idx += n;
  }
  return out;
}

describe('증강 개인 card texts', () => {
  it('every placeholder stands for a number of the right kind (x{i}: a multiplier, {i}%: a percent, else neither)', () => {
    const bad: string[] = [];
    for (const c of AUG_CARDS) {
      const ks = rawMultipliers(() => cardFx(c).ko).flatMap(kinds);
      const k = keys.get(c.id)!;
      for (const l of LANGS) {
        const e = TEXT[l][k];
        if (!e) continue;
        for (const s of fields(e))
          for (const m of s.matchAll(/\{(\d+)\}/g)) {
            const before = s[m.index! - 1] ?? '';
            const after = s.slice(m.index! + m[0].length).trimStart()[0] ?? '';
            const want: Kind = /[x×]/.test(before) && !/[A-Za-z]/.test(s[m.index! - 2] ?? '') ? 'x' : /[%％]/.test(after) ? 'p' : 'n';
            if (ks[+m[1]] !== want) bad.push(`${l} ${k} {${m[1]}}: want ${want}, the number is ${ks[+m[1]] ?? 'missing'} | ${s.replace(/\n/g, ' / ')}`);
          }
      }
    }
    expect(bad).toEqual([]);
  });

  it('a number used twice in a text is not another, equal number of the card (fixed indices drift with balance)', () => {
    const bad: string[] = [];
    for (const c of AUG_CARDS) {
      const nums = rawMultipliers(() => cardFx(c).ko.join(' ').match(NUM_RE) ?? []);
      const ks = rawMultipliers(() => cardFx(c).ko).flatMap(kinds);
      const k = keys.get(c.id)!;
      for (const l of LANGS) {
        const e = TEXT[l][k];
        if (!e) continue;
        const s = fields(e).join('\n');
        const used = [...s.matchAll(/\{(\d+)\}/g)].map((m) => +m[1]);
        for (const i of new Set(used.filter((i, j) => used.indexOf(i) !== j)))
          if (nums.some((v, j) => j !== i && v === nums[i] && ks[j] === ks[i] && !used.includes(j))) bad.push(`${l} ${k}: {${i}} twice, {${nums.findIndex((v, j) => j !== i && v === nums[i])}} never`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('filled, the texts show no multiplier, no long decimal and no unfilled placeholder; arrow counts are whole phrases (never a decimal)', () => {
    const bad: string[] = [];
    for (const c of AUG_CARDS) {
      const k = keys.get(c.id)!;
      const nums = cardNums(c);
      const arrows = arrowIdx(c);
      for (const l of LANGS) {
        const e = TEXT[l][k];
        if (!e) continue;
        for (const a of arrows) if (!fields(e).some((s) => s.includes(a.tok))) bad.push(`${l} ${k}: no ${a.tok}`);
        for (const s of fields(e)) {
          const f = fillNums(s, nums, l);
          if (/\{|\}/.test(f)) bad.push(`${l} ${k}: unfilled: ${f}`);
          if (/(?<![A-Za-z])[x×]\s?\d/.test(f)) bad.push(`${l} ${k}: a multiplier: ${f}`);
          if (/[A-Za-z]\d+%/.test(f)) bad.push(`${l} ${k}: a word glued to a percent: ${f}`);
          for (const m of f.matchAll(/\d+\.(\d+)/g)) if (m[1].length > 2) bad.push(`${l} ${k}: ${m[0]} in ${f}`);
          for (const a of arrows) if (nums[a.i]?.includes('.') && f.includes(nums[a.i])) bad.push(`${l} ${k}: arrow count as a decimal: ${f}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('the FX lines (the HUD and the built texts) show percents and short decimals', () => {
    const bad: string[] = [];
    for (const c of AUG_CARDS)
      for (const [i, line] of cardFx(c).ko.entries()) {
        if (/x\d/.test(line)) bad.push(line);
        const id = c.b[i]?.id;
        if (id !== 'arrows' && id !== 'streak') for (const m of line.matchAll(/\d+\.(\d+)/g)) if (m[1].length > 2) bad.push(line);
      }
    expect(bad).toEqual([]);
  });

  it('a fractional arrow count says how often the extra arrow comes, in every language', () => {
    expect(fracHint(0.425, 'shot', 'ko')).toBe('(약 2~3번 쏠 때마다 1발 추가)');
    expect(fracHint(0.25, 'shot', 'ko')).toBe('(4번 쏠 때마다 1발 추가)');
    expect(fracHint(1.25, 'shot', 'ko')).toBe('(매번 1발 + 4번마다 1발 더)');
    expect(fracHint(0.18, 'step', 'ko')).toBe('(약 5~6단계마다 1발)');
    expect(fracHint(2, 'shot', 'ko')).toBe('');
    expect(fracHint(0.425, 'shot', 'en')).toBe('(1 more every ~2–3 volleys)');
    expect(fracHint(1.125, 'shot', 'zh')).toBe('（每次1支，每8次再+1）');
    expect(fracHint(0.36, 'step', 'ja')).toBe('（約2~3段で+1本）');
    expect(fillNums('한 번에 쏘는 화살 +{0}발 {ha0}', ['2'], 'ko')).toBe('한 번에 쏘는 화살 +2발');
    expect(fillNums('되돌아옴 (x{0})', ['35'], 'ko')).toBe('되돌아옴 (35%)');
    expect(fillNums('+{0} arrows (max {1} steps, x{2})', ['1', '15', '40'], 'en')).toBe('+1 arrows (max 15 steps, 40%)');
  });
});

describe('fractional arrows as players read them', () => {
  it('arrowPhrase: the whole phrase from the number', () => {
    expect(arrowPhrase(0.25, 'shot', 'ko')).toBe('4번 쏠 때마다 화살 1발 추가');
    expect(arrowPhrase(0.5, 'shot', 'ko')).toBe('2번 쏠 때마다 화살 1발 추가');
    expect(arrowPhrase(1, 'shot', 'ko')).toBe('화살 +1발');
    expect(arrowPhrase(1.25, 'shot', 'ko')).toBe('화살 +1발, 4번마다 1발 더');
    expect(arrowPhrase(1.25, 'total', 'ko')).toBe('1발, 4번마다 1발 더');
    expect(arrowPhrase(0.25, 'shot', 'en')).toBe('1 extra arrow every 4 volleys');
    for (const l of ['ko', 'en', 'zh', 'ja']) for (const v of [0.1, 0.25, 0.425, 1, 1.5, 2.2]) expect(arrowPhrase(v, 'shot', l)).not.toMatch(/\d\.\d/);
  });

  it('주사위: the range is a signed change from normal, from the real roll bounds, in every language (never 증가)', () => {
    let n = 0;
    for (const c of AUG_CARDS) {
      const v = c.b.find((b) => b.id === 'dice')?.v;
      if (v === undefined) continue;
      const lo = `-${Math.round((1 - DICE_LO) * 100)}%`;
      const hi = `+${Math.round((DICE_LO + DICE_SPAN + v - 1) * 1000) / 10}%`;
      for (const l of LANGS) {
        const s = fillNums(TEXT[l][keys.get(c.id)!].reward, cardNums(c), l).replace(/\s/g, '');
        expect(s, `${l} ${c.id}`).toContain(lo);
        expect(s, `${l} ${c.id}`).toContain(hi);
        expect(s).not.toMatch(/증가|增加|増加|x\d/);
        n++;
      }
    }
    expect(n).toBeGreaterThan(30);
    expect(chg(1.4)).toBe('+40%');
    expect(chg(0.7)).toBe('-30%');
    expect(blockText({ id: 'dice', v: 0.25 })).toBe('주사위 -50% ~ +75%');
  });
});
