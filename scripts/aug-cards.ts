// 증강 개인: build the 500 cards (src/data/augments.json) from the building blocks (config/augment.ts): ~300 silver /
// ~150 gold / ~50 prism, each card's power (sum of v / unit) at its rarity's budget (silver 1, gold 2.5, prism 6).
// Deterministic (no RNG): the same blocks give the same cards. Texts are made apart (scripts/aug-texts.ts).
//   npx tsx scripts/aug-cards.ts [--out <file>] [--fresh]   (the existing cards are locked: see the end)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { AUG, AUG_BLOCK, AUG_BLOCK_BOTH, AUG_BLOCK_TAGS, AUG_BLOCKS, AUG_TAGS, type AugBlockDef, type AugCard, type AugRarity, type AugTag } from '../config/augment';
import { cardPower } from './aug-validate';

const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
const cards: AugCard[] = [];
const seen = new Set<string>();
const sig = (c: AugCard) => `${c.r}|${c.b.map((b) => `${b.id}:${b.v}:${b.n ?? ''}`).sort().join(',')}`;

/** A block at `power` silver-units: its v (capped at max) and n (stronger: a smaller "every n" / a lower need). */
function at(b: AugBlockDef, power: number): { id: string; v: number; n?: number } {
  if (b.unit === 1 && b.max === 1) return { id: b.id, v: 1, ...(b.n ? { n: b.n[1] - Math.round((b.n[1] - b.n[0]) * Math.min(1, power / 6)) } : {}) };
  const v = b.int ? Math.max(1, Math.min(b.max, Math.round(b.unit * power))) : round(Math.min(b.max, b.unit * power), b.unit < 0.05 ? 4 : 3);
  const out: { id: string; v: number; n?: number } = { id: b.id, v };
  if (b.n) out.n = Math.round(b.n[1] - (b.n[1] - b.n[0]) * Math.min(1, power / 6));
  return out;
}

/** A card's synergy tags (1-2, AUG_BLOCK_TAGS): its blocks' main tags; a card of one block (or two of one main tag)
 *  takes the second tag only when it has no other (every card counts once or twice: tiers stay earned). */
const tagsOf = (bs: { id: string }[]): AugTag[] => {
  const main = [...new Set(bs.map((b) => AUG_BLOCK_TAGS[b.id]?.[0]).filter((t): t is AugTag => !!t))];
  return (main.length ? main : bs.flatMap((b) => AUG_BLOCK_TAGS[b.id] ?? [])).slice(0, 2);
};

function add(r: AugRarity, b: { id: string; v: number; n?: number }[], max: number): boolean {
  if (cards.filter((c) => c.r === r).length >= max) return false;
  const c: AugCard = { id: '', r, b };
  const t = tagsOf(b);
  if (t.length) c.tags = t;
  const k = sig(c);
  if (seen.has(k)) return false;
  const curse = b.some((x) => AUG_BLOCK[x.id].curse);
  if (!curse && Math.abs(cardPower(c) - AUG.power[r]) > AUG.power[r] * AUG.powerSlack) return false; // (a whole-number block rounded too far)
  seen.add(k);
  cards.push(c);
  return true;
}

// blocks added after the 550 (2026-12-09): kept out of the loops below (the old cards stay as they were), their cards appended
const LATE = ['skystrike', 'storm', 'swift', 'lubu']; // (swift: a general's trait only, on no card)
const normal = AUG_BLOCKS.filter((b) => !LATE.includes(b.id) && !b.prismOnly && !b.curse && !(b.unit === 1 && b.max === 1));
const quests = AUG_BLOCKS.filter((b) => b.unit === 1 && b.max === 1 && !b.curse);
const curses = AUG_BLOCKS.filter((b) => b.curse);
// the 20 gimmick blocks (2026-12-06): their 50 cards come after the first 50 prisms (the old cards and texts stay)
const GIMMICK = ['rift', 'convert', 'kongming', 'rewind', 'warp', 'gravity', 'musou', 'titan', 'turret', 'tame', 'constellation', 'drum', 'swap', 'chaos', 'mirror', 'wish', 'gambler', 'moon', 'streak', 'inverse'];
const prismOnly = AUG_BLOCKS.filter((b) => b.prismOnly && !GIMMICK.includes(b.id) && !LATE.includes(b.id));
const big = AUG_BLOCKS.filter((b) => b.kind === 'big' && !b.prismOnly && !LATE.includes(b.id));

// pairs that read well together (shape + on-hit, stat + stat, ...): every pair of two kinds, in block order
const pairs: [AugBlockDef, AugBlockDef][] = [];
for (let i = 0; i < normal.length; i++)
  for (let j = i + 1; j < normal.length; j++) if (normal[i].kind !== normal[j].kind || normal[i].kind === 'stat') pairs.push([normal[i], normal[j]]);
// spread the pairs over the list (a stride), so every block takes part
const spread = <T>(list: T[], n: number): T[] => {
  const out: T[] = [];
  const step = Math.max(1, Math.floor(list.length / Math.max(1, n)));
  for (let k = 0; k < step && out.length < n; k++) for (let i = k; i < list.length && out.length < n; i += step) out.push(list[i]);
  return out;
};

const N = { ...AUG.counts, gold: AUG.counts.gold - 1, prism: AUG.counts.prism - 2 }; // (the late cards' slots: appended at the end)
// ---- silver: every normal block at 0.85 / 1 / 1.15, then pairs at 0.5 + 0.5; 삼고초려 as a silver quest
for (const f of [1, 0.85, 1.15]) for (const b of normal) add('silver', [at(b, AUG.power.silver * f)], N.silver);
add('silver', [at(AUG_BLOCK.samgo, 1)], N.silver);
for (const [a, b] of spread(pairs, 400)) add('silver', [at(a, 0.5), at(b, 0.5)], N.silver);
// ---- gold: every normal block at 2.5 (x0.9 / x1.1 where room), the quests, pairs at 1.25 + 1.25, curse cards
for (const f of [1, 0.9]) for (const b of normal) add('gold', [at(b, AUG.power.gold * f)], N.gold);
for (const b of quests.filter((q) => q.id !== 'samgo')) add('gold', [at(b, 2.5)], N.gold);
for (const c of curses) for (const b of normal.filter((x) => x.kind === 'stat')) add('gold', [at(b, 2.5 + 1.5), at(c, -0)].map((x) => (x.id === c.id ? { ...x, v: round(c.unit) } : x)), N.gold);
for (const [a, b] of spread(pairs.slice().reverse(), 300)) add('gold', [at(a, 1.25), at(b, 1.25)], N.gold);
const OLD_PRISMS = 50; // (the first 50 prisms: as before 2026-12-06)
// ---- prism: the build-defining shapes (x2: plain and with a shape), the big ones at 6, shape combos
for (const b of prismOnly) add('prism', [at(b, 6)], OLD_PRISMS);
for (const b of big) add('prism', [at(b, 6)], OLD_PRISMS);
const shapes = normal.filter((b) => b.kind === 'shape');
for (const b of prismOnly) add('prism', [at(b, 4), at(shapes[(prismOnly.indexOf(b) * 3) % shapes.length], 2)], OLD_PRISMS);
for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) add('prism', [at(shapes[i], 3), at(shapes[j], 3)], OLD_PRISMS);
for (const c of curses) add('prism', [at(AUG_BLOCK.final, 6 + 2), { id: c.id, v: round(c.unit * 1.5 > c.max ? c.max : c.unit * 1.5) }], OLD_PRISMS);
// ---- the 50 gimmick prisms: each alone (20), each with a shape / on-hit partner (20), ten gimmick pairs (10)
const gim = GIMMICK.map((id) => AUG_BLOCK[id]);
const partners = normal.filter((b) => b.kind === 'shape' || b.kind === 'hit');
for (const b of gim) add('prism', [at(b, 6)], N.prism);
gim.forEach((b, i) => {
  if (b.int && b.max === 1) return; // (wish / gambler: one-off, no partner)
  add('prism', [at(b, 4), at(partners[(i * 7) % partners.length], 2)], N.prism);
});
for (let i = 0; cards.filter((c) => c.r === 'prism').length < N.prism && i < 200; i++) {
  const a = gim[(i * 3) % gim.length];
  const b = gim[(i * 7 + 5) % gim.length];
  if (a === b || (a.int && a.max === 1) || (b.int && b.max === 1)) continue;
  add('prism', [at(a, 3), at(b, 3)], N.prism);
}
for (let i = 0; cards.filter((c) => c.r === 'prism').length < N.prism && i < 200; i++) add('prism', [at(gim[i % gim.length], 3), at(partners[(i * 5 + 3) % partners.length], 3)], N.prism);

// ids by rarity, in order
const order: AugRarity[] = ['silver', 'gold', 'prism'];
cards.sort((a, b) => order.indexOf(a.r) - order.indexOf(b.r));
const per: Record<string, number> = {};
for (const c of cards) c.id = `${c.r[0]}${String((per[c.r] = (per[c.r] ?? 0) + 1)).padStart(3, '0')}`;
// ---- tag balance (2026-12-09, the user): every synergy tag reachable to tier 3. The cards above stay where they are
// (ids, rarity totals); cards of the over-full tags (from the end of each rarity, never a quest / curse / gimmick card)
// are rebuilt, at their rarity's power, as cards of the short tags from those tags' own blocks. Deterministic.
const BASIC: AugTag[] = ['rapid', 'growth', 'execute']; // (the plain stat tags may stay fuller)
const WANT: Record<AugRarity, number> = { silver: 33, gold: 16, prism: 11 };
const WANT_BASIC: Record<AugRarity, number> = { silver: 44, gold: 16, prism: 10 };
const want = (t: AugTag, r: AugRarity) => (BASIC.includes(t) ? WANT_BASIC[r] : WANT[r]);
const count = (t: AugTag, r: AugRarity) => cards.filter((c) => c.r === r && c.tags?.includes(t)).length;
const locked = (c: AugCard) => c.b.some((x) => { const d = AUG_BLOCK[x.id]; return !d || d.curse || (d.unit === 1 && d.max === 1) || GIMMICK.includes(x.id) || LATE.includes(x.id); });
const blocksOf = (t: AugTag, r: AugRarity) => AUG_BLOCKS.filter((b) => AUG_BLOCK_TAGS[b.id]?.[0] === t && !b.curse && !(b.unit === 1 && b.max === 1) && !GIMMICK.includes(b.id) && !LATE.includes(b.id) && (r === 'prism' || !b.prismOnly));
/** Candidate cards of tag t at rarity r: one block at the rarity's power (a few strengths), then pairs at half each. */
function* candidates(t: AugTag, r: AugRarity, partner: AugTag | undefined): Generator<{ id: string; v: number; n?: number }[]> {
  const P = AUG.power[r];
  const own = blocksOf(t, r);
  if (partner) for (const a of own) for (const b of blocksOf(partner, r)) yield [at(a, P / 2), at(b, P / 2)];
  for (const f of [1, 0.9, 1.1, 0.95, 1.05, 0.85, 1.15]) for (const a of own) yield [at(a, P * f)];
  for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) if (own[i].kind !== own[j].kind) yield [at(own[i], P / 2), at(own[j], P / 2)];
}
function fits(r: AugRarity, b: { id: string; v: number; n?: number }[]): AugCard | null {
  const c: AugCard = { id: '', r, b };
  const t = tagsOf(b);
  if (t.length) c.tags = t;
  if (seen.has(sig(c)) || b.some((x) => x.v > AUG_BLOCK[x.id].max)) return null;
  if (Math.abs(cardPower(c) - AUG.power[r]) > AUG.power[r] * AUG.powerSlack) return null;
  return c;
}
for (const r of order) {
  for (let guard = 0; guard < 400; guard++) {
    const short = AUG_TAGS.filter((t) => count(t, r) < want(t, r)).sort((x, y) => count(x, r) - want(x, r) - (count(y, r) - want(y, r)));
    if (!short.length) break;
    const full = new Set(AUG_TAGS.filter((t) => count(t, r) > want(t, r)));
    // the victim: the last card of this rarity whose every tag is over-full (single-tag cards first)
    const pool = cards.filter((c) => c.r === r && !locked(c) && c.tags?.length && c.tags.every((t) => full.has(t)));
    const victim = [...pool.filter((c) => c.tags!.length === 1), ...pool].pop();
    if (!victim) break;
    let made: AugCard | null = null;
    for (const b of candidates(short[0], r, short[1])) if ((made = fits(r, b))) break;
    if (!made) for (const b of candidates(short[0], r, undefined)) if ((made = fits(r, b))) break;
    if (!made) break;
    seen.delete(sig(victim));
    seen.add(sig(made));
    victim.b = made.b;
    if (made.tags) victim.tags = made.tags;
    else delete victim.tags;
  }
}
// ---- curses (2026-12-09, the user): a curse card is gamble's only (other builds never pay for it); each execute slot
// lost goes to a gamble card (gamble-only first, from the end), rebuilt as an execute card from execute's own blocks
for (const r of order) {
  let lost = 0;
  for (const c of cards) if (c.r === r && c.b.some((x) => AUG_BLOCK[x.id].curse) && c.tags?.join() !== 'gamble') ((lost += c.tags?.includes('execute') ? 1 : 0), (c.tags = ['gamble']));
  // (gamble-only cards first, then gamble pairs whose other tag is over-full)
  const pair = cards.filter((c) => c.r === r && !locked(c) && c.tags?.length === 2 && c.tags.includes('gamble') && c.tags.every((t) => t === 'gamble' || count(t, r) > want(t, r)));
  const pool = [...pair, ...cards.filter((c) => c.r === r && !locked(c) && c.tags?.join() === 'gamble')];
  for (; lost > 0; lost--) {
    const victim = pool.pop();
    if (!victim) break;
    let made: AugCard | null = null;
    for (const b of candidates('execute', r, undefined)) if ((made = fits(r, b))) break;
    if (!made) break;
    seen.delete(sig(victim));
    seen.add(sig(made));
    victim.b = made.b;
    victim.tags = made.tags;
  }
}
// ---- clean cards (2026-12-09, the user): curse cards of a stat the other builds used become clean gold cards of that
// build (no drawback, the curse card's power kept), paired with a gamble block (rapid: every other one):
// critdmg -> execute x2,
// atk / final -> growth x8, aspd / arrows -> rapid x8 (from the end)
const CLEAN_P = AUG.power.gold * (1 + AUG.powerSlack - 0.01); // (as near a curse card's power as a clean card may be)
const GROWTH_P = AUG.power.gold * (1 - AUG.powerSlack + 0.01); // (2026-12-09, the user: growth's 8 at plain gold power - the growth bot ran far ahead)
for (const [t, ids, n] of [['execute', ['critdmg'], 2], ['growth', ['atk', 'final'], 8], ['rapid', ['aspd', 'arrows'], 8]] as const) {
  const pool = cards.filter((c) => c.r === 'gold' && c.b.some((x) => AUG_BLOCK[x.id].curse) && (ids as readonly string[]).includes(c.b[0].id));
  for (let k = 0; k < n; k++) {
    const victim = pool.pop();
    if (!victim) break;
    let made: AugCard | null = null;
    for (const b of candidates(t, 'gold', t !== 'rapid' || k % 2 === 0 ? 'gamble' : undefined)) {
      const up = b.map((x) => at(AUG_BLOCK[x.id], ((t === 'growth' ? GROWTH_P : CLEAN_P) / AUG.power.gold) * (x.v / AUG_BLOCK[x.id].unit))); // (the curse card's power, kept)
      const c: AugCard = { id: '', r: 'gold', b: up, tags: tagsOf(up) };
      if (!seen.has(sig(c)) && up.every((x) => x.v <= AUG_BLOCK[x.id].max)) { made = c; break; }
    }
    if (!made) break;
    seen.delete(sig(victim));
    seen.add(sig(made));
    victim.b = made.b;
    victim.tags = made.tags;
  }
}
// ---- after the 550, in this order (the 업적 keep a bit per card by its place in the file): 천뢰 (gold), 뇌우 (prism)
const late: AugCard[] = [
  { id: '', r: 'gold', b: [at(AUG_BLOCK.skystrike, AUG.power.gold)], tags: ['bolt'] },
  { id: '', r: 'prism', b: [at(AUG_BLOCK.storm, AUG.power.prism)], tags: ['bolt'] },
  { id: '', r: 'prism', b: [at(AUG_BLOCK.lubu, AUG.power.prism)], tags: ['summon'] }, // (2026-12-11: 인중여포)
];
for (const c of late) {
  c.id = `${c.r[0]}${String((per[c.r] = (per[c.r] ?? 0) + 1)).padStart(3, '0')}`;
  cards.push(c);
}
// ---- the lock (2026-12-11, the user): the cards already in src/data/augments.json never change - id, rarity and blocks
// stay, in their place (the 업적 keep a bit per card by its place in the file). Only their tags follow config
// (AUG_BLOCK_TAGS, by the same rule as above; a curse card stays 도박's). A generated card that uses a block no existing
// card has (a new block, e.g. a new general's prism) is appended with the next id of its rarity. Everything else this
// run made is dropped. `--fresh`: no lock (a whole new set).
const FILE = new URL('../src/data/augments.json', import.meta.url);
const prev: AugCard[] = process.argv.includes('--fresh') || !existsSync(FILE) ? [] : JSON.parse(readFileSync(FILE, 'utf8'));
const lockedTags = (c: AugCard): AugTag[] => {
  if (c.b.some((x) => AUG_BLOCK[x.id]?.curse)) return ['gamble'];
  const t = tagsOf(c.b);
  for (const b of c.b) if (AUG_BLOCK_BOTH.includes(b.id)) for (const x of AUG_BLOCK_TAGS[b.id]) if (t.length < 2 && !t.includes(x)) t.push(x);
  return t;
};
let out: AugCard[] = cards;
if (prev.length) {
  const used = new Set(prev.flatMap((c) => c.b.map((b) => b.id)));
  const next: Record<string, number> = {};
  for (const c of prev) next[c.r] = Math.max(next[c.r] ?? 0, Number(c.id.slice(1)));
  out = prev.map((c) => {
    const t = lockedTags(c);
    const { tags: _old, ...rest } = c;
    return t.length ? { ...rest, tags: t } : rest;
  });
  for (const c of cards) {
    if (!c.b.some((b) => !used.has(b.id))) continue;
    out.push({ ...c, id: `${c.r[0]}${String((next[c.r] = (next[c.r] ?? 0) + 1)).padStart(3, '0')}` });
  }
}
const OUT = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : FILE; // (tests: a temp file)
writeFileSync(OUT, `${JSON.stringify(out, null, 0).replace(/\},\{"id"/g, '},\n{"id"')}\n`);
const cnt = (r: AugRarity) => out.filter((c) => c.r === r).length;
console.log(`cards: ${out.length} (silver ${cnt('silver')}, gold ${cnt('gold')}, prism ${cnt('prism')})${prev.length ? `, ${out.length - prev.length} new (locked: ${prev.length})` : ''}`);
