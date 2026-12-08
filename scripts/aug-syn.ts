// 증강 개인 synergies: each tag's tier-3 effect in rounds (limit: <= 10).
//   npx tsx scripts/aug-syn.ts --probe [all|fire,bolt]   fast (~2 min): the damage probe below (no survival games;
//       control - frost, siege, knock - and execute's finishers barely show in it). PROBE_HP=60: tankier enemies.
//   [GROWTH=1.26] npx tsx scripts/aug-syn.ts [games=6] [max=80] [tags=all|fire,bolt]   survival games (smart bot, 황충):
//       6 silver cards of the tag at the start (tier 3 at once) vs none, and with that tag's tiers off. Slow: strong runs
//       reach late rounds (minutes a game); one process per tag.
//   ... --sys: each bot (avg / random / smart) with synergies on vs off (the whole system).
import { spawn } from 'node:child_process';
import { AUG, AUG_TAGS, type AugCard, type AugTag } from '../config/augment';
import { AUG_CARDS, augGrant } from '../src/sim/aug';
import { AUG_API } from '../src/sim/aug/registry';
import { pointAt } from '../src/sim/map';
import { createSim, geoOf, step, TPS, type Enemy } from '../src/sim/sim';
import { SYN_DEBUG } from '../src/sim/aug/synergy';
import { playAug, type AugBot } from './aug-bal';

const [GAMES = '6', MAX = '80', TAGS = 'all'] = process.argv.slice(2).filter((x) => !x.startsWith('--'));
const tags = TAGS === 'all' ? AUG_TAGS : (TAGS.split(',') as AugTag[]);

/** 6 silver cards whose main tag is `tag` (spread over the list; single-tag cards first). */
export function sixOf(tag: AugTag): string[] {
  const list = AUG_CARDS.filter((c: AugCard) => c.r === 'silver' && c.tags?.[0] === tag);
  const one = list.filter((c) => c.tags!.length === 1);
  const pool = one.length >= 6 ? one : [...one, ...list.filter((c) => c.tags!.length > 1)];
  return Array.from({ length: 6 }, (_, i) => pool[Math.floor((i * pool.length) / 6)].id);
}

// GROWTH=1.26: a steeper enemy HP curve (a measure, not a balance) so strong runs end before the round cap; the round
// deltas are reported in rounds of the real curve (x log(GROWTH) / log(AUG.hp.growth))
const G0 = AUG.hp.growth;
if (process.env.GROWTH) (AUG.hp as { growth: number }).growth = Number(process.env.GROWTH);
const K = Math.log(AUG.hp.growth) / Math.log(G0);
const mean = (v: number[]) => v.reduce((p, c) => p + c, 0) / Math.max(1, v.length);

// ---------------------------------------------------------------- the damage probe (fast, no survival games)
// A fixed background build (BG cards from a seeded mix: silver / gold / prism ~ 12 / 6 / 2, none of the tested tag) plus
// the tag's 6 cards; a crowd of 16 frozen enemies on the road, each respawned when it dies (HP: PROBE_HP = 30 of the general's
// base hits); the general's dealt damage in 40 s, the tag's tiers on vs off. Rounds = log(ratio) / log(HP growth).
const lcg = (seed: number) => {
  let x = seed >>> 0 || 1;
  return () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296;
};
export function background(seed: number, skip: AugTag): string[] {
  const r = lcg(seed);
  const ok = AUG_CARDS.filter((c) => !c.tags?.includes(skip) && !c.b.some((b) => ['wish', 'gambler', 'samgo', 'cursefewer', 'cursecrit', 'cursespeed', 'cursecastle'].includes(b.id)));
  const out: string[] = [];
  for (const [rar, n] of [['silver', 12], ['gold', 6], ['prism', 2]] as const) {
    const pool = ok.filter((c) => c.r === rar);
    while (out.filter((id) => id[0] === rar[0]).length < n) {
      const id = pool[Math.floor(r() * pool.length)].id;
      if (!out.includes(id)) out.push(id);
    }
  }
  return out;
}
export function probe(cards: string[], skip: string, seed = 7, secs = 40): number {
  SYN_DEBUG.skip = skip;
  const s = createSim(seed, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: '황충' }]);
  let n = 0;
  while ((s.enemies.length < 1 || s.phase !== 'running') && n++ < 5000) step(s);
  const tpl = s.enemies[0];
  const clear = () => ((s.wave = []), (s.waveSpawned = 0), (s.delayed = []), (s.ag!.owed = 0), delete s.ag!.off);
  clear();
  s.enemies = [];
  const hp = AUG_API.baseHit(s) * Number(process.env.PROBE_HP ?? 30);
  for (const id of cards) augGrant(s, id);
  const path = geoOf(s).paths[tpl.side];
  const spot = (i: number): Enemy => {
    const d = 3 + i * 0.9;
    const p = pointAt(path, d);
    return { ...tpl, id: s.nextId++, tier: 'normal', hp, maxHp: hp, x: p.x, y: p.y, area: p.area, dist: d, slowTicks: 0, slow: 0, stunTicks: 1e9 };
  };
  const live: Enemy[] = Array.from({ length: 16 }, (_, i) => spot(i));
  s.enemies = [...live];
  let dealt = 0;
  for (let t = 0; t < secs * TPS; t++) {
    clear();
    for (const e of step(s)) if (e.e === 'dmg') dealt += e.dealt;
    for (let i = 0; i < live.length; i++)
      if (live[i].hp <= 0 || !s.enemies.includes(live[i])) {
        live[i] = spot(i);
        s.enemies.push(live[i]);
      }
  }
  SYN_DEBUG.skip = '';
  return dealt;
}

if (process.argv.includes('--probe')) {
  // npx tsx scripts/aug-syn.ts --probe [tags]: each tag's tier-3 effect in rounds by the damage probe (3 backgrounds)
  const list = (process.argv.slice(2).find((x) => !x.startsWith('--') && isNaN(Number(x))) ?? 'all') === 'all' ? AUG_TAGS : (process.argv.slice(2).find((x) => !x.startsWith('--') && isNaN(Number(x)))!.split(',') as AugTag[]);
  const R = (x: number) => Math.log(x) / Math.log(AUG.hp.growth);
  for (const tag of list) {
    const six = sixOf(tag);
    const d = (process.env.PROBE_SEEDS ?? '11,22,33').split(',').map(Number).map((seed) => {
      const bg = background(seed, tag);
      const none = probe(bg, '', seed);
      const on = probe([...bg, ...six], '', seed);
      const off = probe([...bg, ...six], tag, seed);
      return { all: R(on / none), tiers: R(on / off) };
    });
    console.log(`${tag.padEnd(8)} 6 cards + tiers: ${mean(d.map((x) => x.all)).toFixed(1)} rounds; the tiers alone ${mean(d.map((x) => x.tiers)).toFixed(1)} [${d.map((x) => x.tiers.toFixed(1))}]`);
  }
  process.exit(0);
}

// a child: one JSON line per game ({ k, round, t3 }) as soon as it ends (a killed run keeps what it has)
const out = (k: string, g: { round: number; syn: Record<string, number> }) => console.log(JSON.stringify({ k, round: g.round, t3: Object.values(g.syn).filter((v) => v >= 3).length }));
const each = (k: string, o: { first?: string[]; bot?: AugBot }) => {
  for (let i = 0; i < +GAMES; i++) out(k, playAug(1000 + i, '황충', { bot: 'smart', ...o, max: +MAX }));
};

if (process.argv.includes('--part')) {
  const part = process.argv[process.argv.indexOf('--part') + 1];
  if (part === 'base') each('base', {});
  else if (part.startsWith('sys:')) {
    // the whole system: a bot's games with synergies on / off (combos stay on)
    const [, bot, on] = part.split(':');
    SYN_DEBUG.off = on === 'off';
    each(`${bot} ${on}`, { bot: bot as AugBot });
  } else {
    const tag = part as AugTag;
    const first = sixOf(tag);
    each(`${tag} on`, { first });
    SYN_DEBUG.skip = tag;
    each(`${tag} off`, { first });
  }
} else {
  const t0 = Date.now();
  const rows: { k: string; round: number; t3: number }[] = [];
  const kids: ReturnType<typeof spawn>[] = [];
  const stop = () => kids.forEach((k) => k.kill());
  process.on('exit', stop);
  process.on('SIGINT', () => process.exit(1));
  process.on('SIGTERM', () => process.exit(1));
  const run = (part: string) =>
    new Promise<void>((res) => {
      const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/aug-syn.ts', GAMES, MAX, TAGS, '--part', part], { cwd: new URL('..', import.meta.url) });
      kids.push(p);
      let buf = '';
      p.stdout.on('data', (d) => {
        buf += d;
        const lines = buf.split('\n');
        buf = lines.pop()!;
        for (const l of lines.filter(Boolean)) {
          rows.push(JSON.parse(l));
          process.stderr.write(`${l}\n`);
        }
      });
      p.stderr.on('data', (d) => process.stderr.write(d));
      p.on('close', () => res());
    });
  const by = (k: string) => rows.filter((r) => r.k === k);
  const avg = (k: string) => mean(by(k).map((r) => r.round));
  const sign = (x: number) => (x >= 0 ? '+' : '') + (x * K).toFixed(1);
  if (process.argv.includes('--sys')) {
    // npx tsx scripts/aug-syn.ts 6 50 all --sys: avg / random / smart bots, synergies on vs off
    await Promise.all(['avg', 'random', 'smart'].flatMap((b) => [run(`sys:${b}:on`), run(`sys:${b}:off`)]));
    for (const b of ['avg', 'random', 'smart'])
      console.log(`${b.padEnd(7)} synergies on ${avg(`${b} on`).toFixed(1)} [${by(`${b} on`).map((r) => r.round)}] (tier-3 tags ${mean(by(`${b} on`).map((r) => r.t3)).toFixed(1)}), off ${avg(`${b} off`).toFixed(1)} [${by(`${b} off`).map((r) => r.round)}]`);
  } else {
    await Promise.all(['base', ...tags].map(run));
    console.log(`base (smart bot, 황충, ${GAMES} games, max round ${MAX}, HP growth ${AUG.hp.growth}): reached round ${avg('base').toFixed(1)} [${by('base').map((r) => r.round)}]; ${((Date.now() - t0) / 1000).toFixed(0)} s; deltas in rounds of growth ${G0}`);
    for (const t of tags) console.log(`${t.padEnd(8)} 6 cards + tier 3: ${sign(avg(`${t} on`) - avg('base'))} rounds (its tiers alone ${sign(avg(`${t} on`) - avg(`${t} off`))}; limit 10)`);
  }
}
