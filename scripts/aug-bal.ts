// 증강 개인 balance on the real sim: bot games (an "average player": the best rarity offered most of the time, else a
// random card; a reroll when nothing gold-or-better shows; target 맨 앞), every general --games seeds, to the castle's
// fall. Reports the reached round (target: normal 개인's average, AUG_TARGET), each general's spread around the mean
// (fairness: within ±1), the general's damage in rounds 20 / 50 / 80 / 110, prism picks per game, and with --impact N
// the reached-round change of N cards of each rarity put in at the start (limit: silver / gold <= 5, prism <= 10).
// --bot smart|random|avg: the bot (smart: builds around its top tags, src smartChoice; random: any card; avg: the
// average player above).
//   npx tsx scripts/aug-bal.ts [--games 6] [--gens all|황충,하후연] [--impact 10] [--max 160] [--bot avg]
import { AUG, AUG_BLOCK, AUG_GENERALS, AUG_TAGS, type AugTag } from '../config/augment';
import { AUG_CARD, AUG_CARDS, augBuyCost, augGrant, augUpCost } from '../src/sim/aug';
import { tagCounts, wouldRaise } from '../src/sim/aug/synergy';
import { createSim, step, type Command, type SimState } from '../src/sim';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const GAMES = Number(arg('--games', '6'));
const MAX = Number(arg('--max', '160'));
const BOT = arg('--bot', 'avg') as AugBot;
const GENS = arg('--gens', 'all') === 'all' ? AUG_GENERALS.map((g) => g.name) : arg('--gens', '').split(',');
export const AUG_TARGET = 25; // normal 개인: web 28.5 / global 21.6 rounds a game (season 3 / 0 records, 2026-12-03)

/** A deterministic chooser of the bot (its own LCG: the sim's RNG is never touched). */
const lcg = (seed: number) => {
  let x = seed >>> 0 || 1;
  return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296);
};
const RANK = { silver: 0, gold: 1, prism: 2 } as const;

export interface Game { round: number; prisms: number; dmg: number[]; picks: number; syn: Record<string, number>; combos: number; rush: number; held: number; seen?: number; picked?: number; t2?: number; t3?: number }
export type AugBot = 'avg' | 'smart' | 'random';

/** The smart bot's choice of an offer: builds around its top 1-2 tags (a card's tags in them, a tier it would raise),
 *  prism > gold > silver when equal; i = -1 with a reroll index when nothing fits (and a reroll is left). Cheap. */
export function smartChoice(ag: { cards: string[]; rr: number; off?: { c: string[] } }): { pick: number } | { reroll: number } {
  const n = tagCounts(ag.cards);
  const top = (Object.keys(n) as AugTag[]).sort((a, b) => n[b]! - n[a]! || AUG_TAGS.indexOf(a) - AUG_TAGS.indexOf(b)).slice(0, 2);
  const c = ag.off!.c.map((id) => AUG_CARD[id]);
  const fit = c.map((x) => {
    let f = 0;
    for (const t of x.tags ?? []) f += t === top[0] ? 3 : t === top[1] ? 2 : 0;
    if (f && wouldRaise(x, ag.cards).some((w) => w.up)) f += 1;
    return f;
  });
  const score = c.map((x, i) => fit[i] * 10 + RANK[x.r] * 2 + (x.tags?.length ?? 0) * 0.1 - (x.b.some((b) => AUG_BLOCK[b.id].curse || b.id === 'wish') ? 5 : 0));
  if (top.length && Math.max(...fit) === 0 && ag.rr > 0) return { reroll: score.indexOf(Math.min(...score)) };
  return { pick: score.indexOf(Math.max(...score)) };
}

/** The bot's gold spending this second (augUp / augBuy commands). smart / avg: a prism offer when it can pay one, a gold offer when it
 *  holds twice its price, else the track with the best gain per gold (attack / speed / crit chance / crit damage); random: any
 *  affordable buy, now and then. The sim is never read beyond ag; costs are tracked locally so several buys fit one second. */
/** The bots' gold: 강화 (4 tracks) and 증강 구매 (silver / gold / prism offers).
 *  smart / avg: every option by its value per gold, in one unit (the general's damage gained): a 강화 level by its real
 *  relative gain (the cards' own atk / aspd / crit counted), an offer by its rarity's card power (AUG.power) over the
 *  build's power so far (BOT_BASE + the cards held). The best option overall is bought when affordable; when it is not,
 *  the bot saves for it unless an affordable one is nearly as good (ECON_SAVE) - no rule like "always prism".
 *  random: now and then any affordable option. */
const BOT_BASE = 8; // (a fresh general counts as this many silver cards of power)
const ECON_SAVE = 0.8;
export function botBuys(ag: { gold?: number; up?: number[]; buyC?: number[]; gen?: string; cards?: string[]; st?: Record<string, number> }, bot: AugBot, r: () => number): Command[] {
  const out: Command[] = [];
  if (!ag.gen) return out;
  let gold = ag.gold ?? 0;
  const up = [...(ag.up ?? [0, 0, 0, 0])];
  const bc = [...(ag.buyC ?? [0, 0, 0])];
  const st = ag.st ?? {};
  const RAR = ['silver', 'gold', 'prism'] as const;
  let power = BOT_BASE + (ag.cards ?? []).reduce((p, id) => p + (AUG.power[AUG_CARD[id]?.r ?? 'silver'] ?? 1), 0);
  for (let n = 0; n < 6; n++) {
    const opts: { cmd: Command; cost: number; gain: number; apply: () => void }[] = [];
    for (let k = 0; k < 4; k++) {
      const c = augUpCost(up[k], k);
      if (c === null) continue;
      const u = AUG.up[k];
      const crit = Math.min(1, 0.05 + (st.crit ?? 0) + up[2] * AUG.up[2].v);
      const cm = 2 + (st.critdmg ?? 0) + up[3] * AUG.up[3].v;
      const rel =
        k === 0 ? u.v / (1 + (st.atk ?? 0) + up[0] * u.v)
        : k === 1 ? u.v / (1 + (st.aspd ?? 0) + up[1] * u.v)
        : k === 2 ? (crit >= 1 ? 0 : (u.v * (cm - 1)) / (1 + crit * (cm - 1)))
        : (u.v * crit) / (1 + crit * (cm - 1));
      opts.push({ cmd: { t: 'augUp', seat: 1, k: k as 0 | 1 | 2 | 3 }, cost: c, gain: rel / c, apply: () => up[k]++ });
    }
    for (let i = 0; i < 3; i++) {
      const c = augBuyCost(bc[i], RAR[i]);
      const p = AUG.power[RAR[i]];
      opts.push({ cmd: { t: 'augBuy', seat: 1, r: RAR[i] }, cost: c, gain: p / power / c, apply: () => ((bc[i]++), (power += p)) });
    }
    const can = opts.filter((o) => o.cost <= gold);
    if (!can.length) break;
    let pick: (typeof opts)[number];
    if (bot === 'random') {
      if (r() < 0.6) break; // (a random player spends now and then)
      pick = can[Math.floor(r() * can.length)];
    } else {
      const best = opts.reduce((x, y) => (y.gain > x.gain ? y : x));
      const bestCan = can.reduce((x, y) => (y.gain > x.gain ? y : x));
      if (best !== bestCan && bestCan.gain < best.gain * ECON_SAVE) break; // (saving for the better one)
      pick = bestCan;
    }
    out.push(pick.cmd);
    gold -= pick.cost;
    pick.apply();
  }
  return out;
}

/** One bot game. bot: avg (the old "average player"), smart (smartChoice), random (any card); first: cards given at
 *  the start (as picked: synergies count them). */
/** focus: the smart bot committed to one tag (picks its cards first, rerolls an offer without one while it can);
 *  seen / picked count that tag's cards offered (rerolls included) and taken, t2 / t3 the round its tier 2 / 3 came. */
export function playAug(seed: number, gen: string, opts: { first?: string[]; max?: number; bot?: AugBot; focus?: AugTag } = {}): Game {
  const s: SimState = createSim(seed, 'solo', false, false, true);
  const r = lcg(seed * 7919 + gen.length);
  const bot = opts.bot ?? 'avg';
  step(s, [{ t: 'augGen', seat: 1, gen }]);
  if (opts.first) for (const id of opts.first) augGrant(s, id);
  const max = opts.max ?? MAX;
  let rush = 0; // (the round-60 safety net firing)
  let was = false;
  const near0 = new Map<number, number>(); // (enemies at the spawn: id -> first tick; held = more than 30 s there)
  let held = 0;
  let seen = 0;
  let seenN = -1;
  let seenIds = new Set<string>();
  let t2 = -1;
  let t3 = -1;
  while (s.phase !== 'lost' && s.phase !== 'won' && s.round < max) {
    const cmds: Command[] = [];
    const ag = s.ag!;
    if (ag.off && s.tick - ag.off.at === 40) {
      const c = ag.off.c.map((id) => AUG_CARD[id]);
      if (opts.focus) {
        const f = opts.focus;
        const i = c.map((x, k) => [x, k] as const).filter(([x]) => x.tags?.includes(f)).sort((p, q) => RANK[q[0].r] - RANK[p[0].r])[0]?.[1];
        if (i === undefined && ag.rr > 0) cmds.push({ t: 'augReroll', seat: 1, i: 0 });
        else if (i !== undefined) cmds.push({ t: 'augPick', seat: 1, i });
        else {
          const ch = smartChoice(ag);
          cmds.push('pick' in ch ? { t: 'augPick', seat: 1, i: ch.pick } : { t: 'augPick', seat: 1, i: 0 });
        }
      } else if (bot === 'random') cmds.push({ t: 'augPick', seat: 1, i: Math.floor(r() * c.length) });
      else if (bot === 'smart') {
        const ch = smartChoice(ag);
        cmds.push('pick' in ch ? { t: 'augPick', seat: 1, i: ch.pick } : { t: 'augReroll', seat: 1, i: ch.reroll });
      } else {
        const best = Math.max(...c.map((x) => RANK[x.r]));
        if (best === 0 && ag.rr > 0 && r() < 0.7) cmds.push({ t: 'augReroll', seat: 1, i: Math.floor(r() * c.length) });
        else {
          const top = c.map((x, i) => [x, i] as const).filter(([x]) => RANK[x.r] === best);
          const i = r() < 0.65 ? top[Math.floor(r() * top.length)][1] : Math.floor(r() * c.length);
          cmds.push({ t: 'augPick', seat: 1, i });
        }
      }
    }
    if (s.tick % 20 === 5) cmds.push(...botBuys(ag, bot, r));
    if (opts.focus && ag.off && s.tick - ag.off.at === 39 && ag.off.n !== seenN) ((seenN = ag.off.n), (seenIds = new Set()));
    if (opts.focus && ag.off) for (const id of ag.off.c) if (!seenIds.has(id) && AUG_CARD[id].tags?.includes(opts.focus)) (seenIds.add(id), seen++);
    step(s, cmds);
    if (opts.focus) {
      const tier = (s.ag!.syn as Record<string, number> | undefined)?.[opts.focus] ?? 0;
      if (tier >= 2 && t2 < 0) t2 = s.round;
      if (tier >= 3 && t3 < 0) t3 = s.round;
    }
    if (!!s.rush !== was) (was = !!s.rush), was && rush++;
    if (s.tick % 20 === 0) {
      for (const e of s.enemies) {
        if (e.dist >= 1) near0.delete(e.id);
        else if (!near0.has(e.id)) near0.set(e.id, s.tick);
        else if (near0.get(e.id)! >= 0 && s.tick - near0.get(e.id)! > 600) (held++, near0.set(e.id, -1));
      }
    }
  }
  const hist = s.dmg.hist?.[0] ?? [];
  const ag = s.ag!;
  return { round: s.round, prisms: ag.cards.filter((id) => AUG_CARD[id].r === 'prism').length, dmg: hist, picks: ag.cards.length, syn: { ...(ag.syn ?? {}) }, combos: ag.combos?.length ?? 0, rush, held, ...(opts.focus ? { seen, picked: ag.cards.filter((id) => AUG_CARD[id].tags?.includes(opts.focus!)).length, t2, t3 } : {}) };
}

const mean = (v: number[]) => v.reduce((p, c) => p + c, 0) / Math.max(1, v.length);
if (process.argv[1]?.endsWith('aug-bal.ts')) {
  const t0 = Date.now();
  const per: Record<string, Game[]> = {};
  if (a.includes('--json')) {
    // one part of a parallel run (scripts/aug-bal-par.mjs): the games as JSON lines, nothing else
    for (const g of GENS) for (let i = 0; i < GAMES; i++) console.log(JSON.stringify({ g, ...playAug(1000 + i, g, { bot: BOT }) }));
    const ir = arg('--impact-r', '');
    if (ir) {
      const ids = arg('--impact-ids', '');
      const list = ids ? AUG_CARDS.filter((c) => ids.split(',').includes(c.id)) : AUG_CARDS.filter((c) => c.r === ir);
      const n = ids ? list.length : Number(arg('--impact', '6'));
      for (let k = 0; k < n; k++) {
        const c = list[Math.floor((k * list.length) / n)];
        for (let i = 0; i < GAMES; i++) console.log(JSON.stringify({ card: c.id, r: ir, round: playAug(1000 + i, '황충', { first: [c.id], bot: BOT }).round }));
      }
    }
    process.exit(0);
  }
  for (const g of GENS) per[g] = Array.from({ length: GAMES }, (_, i) => playAug(1000 + i, g, { bot: BOT }));
  const all = Object.values(per).flat();
  const avg = mean(all.map((x) => x.round));
  console.log(`baseMult ${AUG.baseMult}: ${all.length} games, reached round ${avg.toFixed(1)} (target ${AUG_TARGET}); prism picks / game ${mean(all.map((x) => x.prisms)).toFixed(1)}; picks / game ${mean(all.map((x) => x.picks)).toFixed(1)}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const r of [20, 50, 80, 110]) {
    const v = all.filter((x) => x.dmg.length >= r).map((x) => x.dmg[r - 1]);
    console.log(`  general's damage in round ${r}: ${v.length ? mean(v).toExponential(2) : '-'} (${v.length} games got there)`);
  }
  const spread = GENS.map((g) => [g, mean(per[g].map((x) => x.round)) - avg] as const).sort((x, y) => y[1] - x[1]);
  console.log('trait spread (reached round - mean): ' + spread.map(([g, d]) => `${g} ${d >= 0 ? '+' : ''}${d.toFixed(1)}`).join(', '));
  const impact = Number(arg('--impact', '0'));
  if (impact) {
    const base = mean(Array.from({ length: GAMES }, (_, i) => playAug(1000 + i, '황충', { bot: BOT }).round));
    for (const r of ['silver', 'gold', 'prism'] as const) {
      const list = AUG_CARDS.filter((c) => c.r === r);
      const pick = Array.from({ length: impact }, (_, i) => list[Math.floor((i * list.length) / impact)]);
      const d = pick.map((c) => [c.id, mean(Array.from({ length: GAMES }, (_, i) => playAug(1000 + i, '황충', { first: [c.id], bot: BOT }).round)) - base] as const);
      const worst = d.slice().sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
      console.log(`impact ${r}: mean ${mean(d.map((x) => x[1])).toFixed(1)} rounds, max ${worst[0]} ${worst[1].toFixed(1)} (limit ${r === 'prism' ? 10 : 5})`);
    }
  }
}
