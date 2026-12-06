// 증강 개인: check all 500 cards (src/data/augments.json) and, when present, their texts (src/data/aug-text/*.json):
// valid blocks, per-block limits (max, n range, whole numbers), each card's power at its rarity's budget, prism-only
// blocks only on prisms, curses only with a bonus, the rarity counts, no two cards the same, no gold / skill words.
//   npx tsx scripts/aug-validate.ts      (exit 1 on a problem; test/aug-cards.test.ts runs the same check)
import { existsSync, readFileSync } from 'node:fs';
import { AUG, AUG_BLOCK, type AugCard } from '../config/augment';
import cards from '../src/data/augments.json';
import { textKeys } from '../src/game/aug-nums';

const BANNED = /골드|금화|스킬|gold|coin|skill|技能|金币|スキル|ゴールド/i;

/** Power of a card in silver units (a quest block counts as its rarity's budget; a curse costs its v / unit). */
export function cardPower(c: AugCard): number {
  let p = 0;
  for (const b of c.b) {
    const d = AUG_BLOCK[b.id];
    if (!d) continue;
    if (d.unit === 1 && d.max === 1 && !d.curse) p += AUG.power[c.r];
    else p += (d.curse ? -1 : 1) * (Math.abs(b.v) / d.unit);
  }
  return p;
}

export function validateCards(list: AugCard[] = cards as AugCard[]): string[] {
  const bad: string[] = [];
  const ids = new Set<string>();
  const sigs = new Set<string>();
  const count = { silver: 0, gold: 0, prism: 0 };
  for (const c of list) {
    if (ids.has(c.id)) bad.push(`${c.id}: id twice`);
    ids.add(c.id);
    count[c.r]++;
    if (!c.b.length) bad.push(`${c.id}: no blocks`);
    for (const b of c.b) {
      const d = AUG_BLOCK[b.id];
      if (!d) {
        bad.push(`${c.id}: unknown block ${b.id}`);
        continue;
      }
      if (!Number.isFinite(b.v) || Math.abs(b.v) > d.max + 1e-9) bad.push(`${c.id}: ${b.id} v ${b.v} over max ${d.max}`);
      if (d.int && !Number.isInteger(b.v)) bad.push(`${c.id}: ${b.id} v ${b.v} not whole`);
      if (d.n && (b.n === undefined || b.n < d.n[0] || b.n > d.n[1])) bad.push(`${c.id}: ${b.id} n ${b.n} outside ${d.n}`);
      if (!d.n && b.n !== undefined) bad.push(`${c.id}: ${b.id} has an n`);
      if (d.prismOnly && c.r !== 'prism') bad.push(`${c.id}: ${b.id} is prism-only`);
    }
    const curse = c.b.some((b) => AUG_BLOCK[b.id]?.curse);
    if (curse && c.b.length < 2) bad.push(`${c.id}: a curse without a bonus`);
    const p = cardPower(c);
    const want = AUG.power[c.r];
    if (Math.abs(p - want) > want * AUG.powerSlack + (curse ? want : 0)) bad.push(`${c.id}: power ${p.toFixed(2)} for ${c.r} (${want})`);
    const sig = `${c.r}|${c.b.map((b) => `${b.id}:${b.v}:${b.n ?? ''}`).sort().join(',')}`;
    if (sigs.has(sig)) bad.push(`${c.id}: same as another card`);
    sigs.add(sig);
  }
  for (const r of ['silver', 'gold', 'prism'] as const) if (count[r] !== AUG.counts[r]) bad.push(`${r}: ${count[r]} cards (want ${AUG.counts[r]})`);
  // texts
  for (const lang of ['ko', 'en', 'zh', 'ja']) {
    const f = new URL(`../src/data/aug-text/${lang}.json`, import.meta.url);
    if (!existsSync(f)) continue;
    const t = JSON.parse(readFileSync(f, 'utf8')) as Record<string, { name: string; quest?: string; reward: string }>;
    const keys = textKeys(list); // (texts are filed by the card's make-up)
    for (const c of list) {
      const x = t[keys.get(c.id)!];
      if (!x) bad.push(`${c.id} ${lang}: no text`);
      else if (BANNED.test(`${x.name} ${x.quest ?? ''} ${x.reward}`)) bad.push(`${c.id} ${lang}: gold / skill word`);
    }
  }
  return bad;
}

if (process.argv[1]?.endsWith('aug-validate.ts')) {
  const bad = validateCards();
  console.log(`${(cards as AugCard[]).length} cards, ${bad.length} problems`);
  for (const b of bad.slice(0, 50)) console.log('  ' + b);
  process.exit(bad.length ? 1 : 0);
}
