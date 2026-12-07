// 증강 개인 card texts.
//   npx tsx scripts/aug-texts.ts job        -> drafts/aug_inputs.json + tools/jobs/aug_cards.json (then:
//                                              py -3.13 tools/deepseek_gen.py tools/jobs/aug_cards.json)
//   npx tsx scripts/aug-texts.ts integrate <draft.json>[@<the cards file its ids belong to>] ...
//                                           -> checks every card (all 500, 4 languages, numbers kept, no gold / skill
//                                              words) and writes src/data/aug-text/{ko,en,zh,ja}.json
// The effect lines are built here from the blocks (exact numbers); DeepSeek writes the names and the wording.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { AUG_BLOCK, type AugCard } from '../config/augment';
import cards from '../src/data/augments.json';

import { cardNums, FX, textKeys } from '../src/game/aug-nums';
const QUESTS = new Set(['hundred', 'seven', 'samgo', 'critquest', 'roundquest']);
const BANNED = /골드|금화|금전|스킬|기술|gold|coin|skill|技能|金币|金幣|スキル|ゴールド|金貨/i;

export function effects(c: AugCard): { ko: string[]; en: string[]; quest: boolean } {
  const ko: string[] = [];
  const en: string[] = [];
  for (const b of c.b) {
    const f = FX[b.id];
    if (!f) throw new Error(`no text for block ${b.id}`);
    const [k, e] = f(b.v, b.n);
    ko.push(k);
    en.push(e);
  }
  return { ko, en, quest: c.b.some((b) => QUESTS.has(b.id)) };
}

const cmd = process.argv[2];
const all = cards as AugCard[];
if (cmd === 'job') {
  mkdirSync('drafts', { recursive: true });
  const inputs = all.map((c) => {
    const fx = effects(c);
    return { id: c.id, rarity: c.r, curse: c.b.some((b) => AUG_BLOCK[b.id].curse), quest: fx.quest, effect_ko: fx.ko, effect_en: fx.en, tags: c.tags ?? [] };
  });
  writeFileSync('drafts/aug_inputs.json', JSON.stringify(inputs, null, 1));
  const job = {
    name: 'aug_cards',
    provider: 'deepseek',
    system:
      'You write augment card text for a Three Kingdoms themed tower-defense game (Korean original; English, Simplified Chinese, Japanese translations). The player has ONE archer general who grows only through these cards. Tone: short, punchy, flavorful, like a card game. Names: 2-8 Korean characters, evocative (Three Kingdoms / East Asian archery / myth flavor), never just restating the number. NEVER mention gold, coins, money, or skills (스킬, 기술, skill, 技能, スキル) anywhere. Keep every number exactly as given in the effect lines; do not invent numbers or effects. Output only JSON.',
    task:
      'For each input card write: name (ko, en, zh, ja), and the card text. If quest is true: "quest" = the condition (the part before you get the reward) and "reward" = what you get. Otherwise only "reward" = the effect lines joined naturally (one or two short sentences). Translate faithfully into en / zh (Simplified) / ja with the same numbers. A curse card: start the reward with the bonus and end with the drawback. Inputs: {inputs}. Return a JSON array of {n} objects in the same order.',
    item: '{"id": str, "ko": {"name": str, "quest"?: str, "reward": str}, "en": {...}, "zh": {...}, "ja": {...}}',
    inputs,
    batch_size: 10,
    temperature: 0.8,
  };
  writeFileSync('tools/jobs/aug_cards.json', JSON.stringify(job, null, 1));
  console.log(`job: ${inputs.length} cards -> tools/jobs/aug_cards.json`);
} else if (cmd === 'integrate') {
  // drafts as <draft.json>[@<cards.json>]: the card list the draft's ids belong to (default: the current one); later
  // files win (a re-written card)
  const curKey = textKeys(all);
  const got = new Map<string, { it: Record<string, { name: string; quest?: string; reward: string }>; card: AugCard }>();
  for (const arg of process.argv.slice(3).filter((f) => f.includes('.json'))) {
    const [f, cf] = arg.split('@');
    const src: AugCard[] = cf ? JSON.parse(readFileSync(cf, 'utf8')) : all;
    const srcKey = textKeys(src);
    const raw = JSON.parse(readFileSync(f, 'utf8'));
    const items = Array.isArray(raw) ? raw : (raw.items ?? raw.outputs ?? []);
    for (const it of items.flat()) if (it?.id && srcKey.has(it.id)) got.set(srcKey.get(it.id)!, { it, card: src.find((x) => x.id === it.id)! });
  }
  const bad: string[] = [];
  const out: Record<string, Record<string, { name: string; quest?: string; reward: string }>> = { ko: {}, en: {}, zh: {}, ja: {} };
  const names = new Map<string, string>();
  for (const c of all) {
    const g = got.get(curKey.get(c.id)!);
    const it = g?.it;
    const srcCard = g?.card ?? c; // (the numbers the draft was written with)
    if (!it) {
      bad.push(`${c.id}: missing`);
      continue;
    }
    const fx = effects(srcCard);
    for (const lang of ['ko', 'en', 'zh', 'ja']) {
      const t = it[lang];
      if (!t?.name || !t.reward) {
        bad.push(`${c.id} ${lang}: empty`);
        continue;
      }
      const all = `${t.name} ${t.quest ?? ''} ${t.reward}`;
      if (BANNED.test(all)) bad.push(`${c.id} ${lang}: banned word`);
      // every number of the effect lines must be in the text
      const nums = (lang === 'ko' ? fx.ko : fx.en).join(' ').match(/\d+(\.\d+)?/g) ?? [];
      for (const n of nums) if (!all.includes(n)) bad.push(`${c.id} ${lang}: number ${n} lost`);
      if (fx.quest && !t.quest) bad.push(`${c.id} ${lang}: quest text missing`);
      // the card's numbers become {0} {1} ... (the game fills them from the card: balance changes never go stale)
      const toks = cardNums(srcCard);
      const ph = (s: string) => {
        const order = [...new Set(toks)].sort((p, q) => q.length - p.length);
        let out = s;
        for (const tk of order) out = out.replace(new RegExp(`(?<![\d.{])${tk.replace('.', '\.')}(?![\d}]|\.\d)`, 'g'), `{${toks.indexOf(tk)}}`);
        return out;
      };
      out[lang][curKey.get(c.id)!] = { name: t.name.trim(), ...(t.quest ? { quest: ph(t.quest.trim()) } : {}), reward: ph(t.reward.trim()) };
    }
    const k = it.ko?.name?.trim();
    if (k) {
      if (names.has(k)) bad.push(`${c.id}: name "${k}" also on ${names.get(k)}`);
      names.set(k, c.id);
    }
  }
  console.log(`cards ${all.length}, texts ${got.size}, problems ${bad.length}`);
  for (const b of bad.slice(0, 60)) console.log('  ' + b);
  if (process.argv.includes('--write') || !bad.length) {
    mkdirSync('src/data/aug-text', { recursive: true });
    for (const lang of Object.keys(out)) writeFileSync(`src/data/aug-text/${lang}.json`, JSON.stringify(out[lang], null, 0).replace(/\},"/g, '},\n"'));
    console.log('written src/data/aug-text/*.json');
  }
}
