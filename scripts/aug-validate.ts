// 증강 개인: check all 500 cards (src/data/augments.json) and, when present, their texts (src/data/aug-text/*.json):
// valid blocks, per-block limits (max, n range, whole numbers), each card's power at its rarity's budget, prism-only
// blocks only on prisms, curses only with a bonus, the rarity counts, no two cards the same, no gold / skill words.
//   npx tsx scripts/aug-validate.ts      (exit 1 on a problem; test/aug-cards.test.ts runs the same check)
import { existsSync, readFileSync } from 'node:fs';
import { AUG, AUG_BLOCK, AUG_BLOCK_TAGS, AUG_BLOCKS, AUG_COMBOS, AUG_SYNERGY, AUG_TAGS, type AugCard } from '../config/augment';
import cards from '../src/data/augments.json';
import { FX, textKeys } from '../src/game/aug-nums';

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

/** Synergies: every block has 1-2 tags; every card 1-2 valid tags; tiers 2 / 4 / 6 with blocks within their limits;
 *  combos of valid blocks that both appear on cards, ids once, every big shape (and most gimmicks) in one. */
export function validateSynergy(list: AugCard[] = cards as AugCard[]): string[] {
  const bad: string[] = [];
  const tags = new Set<string>(AUG_TAGS);
  for (const b of AUG_BLOCKS) {
    const t = AUG_BLOCK_TAGS[b.id];
    if (!t?.length || t.length > 2 || t.some((x) => !tags.has(x))) bad.push(`block ${b.id}: tags ${t}`);
  }
  for (const c of list) if (!c.tags?.length || c.tags.length > 2 || c.tags.some((x) => !tags.has(x))) bad.push(`${c.id}: tags ${c.tags}`);
  const block = (where: string, b: { id: string; v: number; n?: number }) => {
    const d = AUG_BLOCK[b.id];
    if (!d) return void bad.push(`${where}: unknown block ${b.id}`);
    if (!Number.isFinite(b.v) || b.v <= 0 || b.v > d.max + 1e-9) bad.push(`${where}: ${b.id} v ${b.v} outside (0, ${d.max}]`);
    if (d.int && !Number.isInteger(b.v)) bad.push(`${where}: ${b.id} v ${b.v} not whole`);
    if (b.n !== undefined && (!d.n || b.n < d.n[0] || b.n > d.n[1])) bad.push(`${where}: ${b.id} n ${b.n} outside ${d.n}`);
    if (d.curse) bad.push(`${where}: a curse`);
    if (!FX[b.id]) bad.push(`${where}: ${b.id} has no effect line (src/game/aug-nums.ts FX)`);
  };
  const power = (bs: { id: string; v: number }[]) => bs.reduce((p, b) => p + (AUG_BLOCK[b.id] ? b.v / AUG_BLOCK[b.id].unit : 0), 0);
  for (const tag of AUG_TAGS) {
    const S = AUG_SYNERGY[tag];
    if (!S) {
      bad.push(`tag ${tag}: no tiers`);
      continue;
    }
    if (S.tiers.map((t) => t.need).join() !== '2,4,6') bad.push(`tag ${tag}: needs ${S.tiers.map((t) => t.need)}`);
    S.tiers.forEach((t, i) => t.blocks.forEach((b) => block(`${tag} tier ${i + 1}`, b)));
    const p = power(S.tiers.flatMap((t) => t.blocks));
    if (p > AUG.power.prism) bad.push(`tag ${tag}: tiers' power ${p.toFixed(1)} over a prism card's (${AUG.power.prism})`);
    if (list.filter((c) => c.tags?.includes(tag)).length < 12) bad.push(`tag ${tag}: under 12 cards`);
  }
  const onCards = new Set(list.flatMap((c) => c.b.map((b) => b.id)));
  const ids = new Set<string>();
  for (const c of AUG_COMBOS) {
    if (ids.has(c.id)) bad.push(`combo ${c.id}: id twice`);
    ids.add(c.id);
    if (c.needs[0] === c.needs[1]) bad.push(`combo ${c.id}: the same block twice`);
    for (const n of c.needs) if (!AUG_BLOCK[n] || !onCards.has(n)) bad.push(`combo ${c.id}: ${n} on no card`);
    for (const b of c.blocks ?? []) block(`combo ${c.id}`, b);
    if (power(c.blocks ?? []) > AUG.power.silver * 1.35) bad.push(`combo ${c.id}: blocks over a silver card's power`);
    if (!c.blocks?.length && !c.amp) bad.push(`combo ${c.id}: no effect`);
    if (c.amp && (c.amp.v <= 0 || c.amp.v > 1 || !c.amp.src.length)) bad.push(`combo ${c.id}: amp ${c.amp.v}`);
  }
  const inCombo = new Set(AUG_COMBOS.flatMap((c) => c.needs));
  for (const b of AUG_BLOCKS) if (b.kind === 'big' && !inCombo.has(b.id) && b.id !== 'wish' && b.id !== 'gambler') bad.push(`big shape ${b.id}: in no combo`);
  return bad;
}

if (process.argv[1]?.endsWith('aug-validate.ts')) {
  const bad = [...validateCards(), ...validateSynergy()];
  console.log(`${(cards as AugCard[]).length} cards, ${bad.length} problems`);
  for (const b of bad.slice(0, 50)) console.log('  ' + b);
  process.exit(bad.length ? 1 : 0);
}
