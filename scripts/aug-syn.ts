// 증강 개인 synergies: each tag's tier-3 effect on the reached round (smart bot, 황충). Per tag: 6 silver cards of the tag
// given at the start (tier 3 at once) vs none (base), and the same 6 cards with that tag's tiers switched off (its
// synergy alone = with - without). Limit: tier 3 moves the reached round by <= 10. Parallel: one process per tag.
//   npx tsx scripts/aug-syn.ts [games=6] [max=80] [tags=all|fire,bolt] [--sys]   (--sys: each bot with synergies on / off)
import { spawn } from 'node:child_process';
import { AUG_TAGS, type AugCard, type AugTag } from '../config/augment';
import { AUG_CARDS } from '../src/sim/aug';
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

const mean = (v: number[]) => v.reduce((p, c) => p + c, 0) / Math.max(1, v.length);
const games = (o: { first?: string[] }) => Array.from({ length: +GAMES }, (_, i) => playAug(1000 + i, '황충', { ...o, bot: 'smart', max: +MAX }).round);

if (process.argv.includes('--part')) {
  const part = process.argv[process.argv.indexOf('--part') + 1];
  if (part === 'base') console.log(JSON.stringify({ base: games({}) }));
  else if (part.startsWith('sys:')) {
    // the whole system: a bot's games with synergies on / off (combos stay on)
    const [, bot, on] = part.split(':');
    SYN_DEBUG.off = on === 'off';
    const r = Array.from({ length: +GAMES }, (_, i) => playAug(1000 + i, '황충', { bot: bot as AugBot, max: +MAX }));
    console.log(JSON.stringify({ sys: `${bot} ${on}`, rounds: r.map((x) => x.round), t3: r.map((x) => Object.values(x.syn).filter((v) => v >= 3).length) }));
  }
  else {
    const tag = part as AugTag;
    const first = sixOf(tag);
    const on = games({ first });
    SYN_DEBUG.skip = tag;
    const off = games({ first });
    console.log(JSON.stringify({ tag, on, off }));
  }
} else {
  const t0 = Date.now();
  const run = (part: string) =>
    new Promise<Record<string, unknown>>((res) => {
      const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/aug-syn.ts', GAMES, MAX, TAGS, '--part', part], { cwd: new URL('..', import.meta.url) });
      let out = '';
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => process.stderr.write(d));
      p.on('close', () => res(JSON.parse(out.trim().split('\n').pop() || '{}')));
    });
  if (process.argv.includes('--sys')) {
    // npx tsx scripts/aug-syn.ts 6 70 all --sys: avg / random / smart bots, synergies on vs off
    const rows = await Promise.all(['avg', 'random', 'smart'].flatMap((b) => [run(`sys:${b}:on`), run(`sys:${b}:off`)]));
    for (const r of rows) console.log(`${String(r.sys).padEnd(11)} reached round ${mean(r.rounds as number[]).toFixed(1)} [${r.rounds}]  tier-3 tags ${mean(r.t3 as number[]).toFixed(1)}`);
    process.exit(0);
  }
  const rows = await Promise.all(['base', ...tags].map(run));
  const base = mean(rows[0].base as number[]);
  console.log(`base (smart bot, 황충, ${GAMES} games): reached round ${base.toFixed(1)}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const r of rows.slice(1)) {
    const on = mean(r.on as number[]);
    const off = mean(r.off as number[]);
    console.log(`${String(r.tag).padEnd(8)} 6 cards + tier 3: ${(on - base >= 0 ? '+' : '') + (on - base).toFixed(1)} rounds (its tiers alone ${(on - off >= 0 ? '+' : '') + (on - off).toFixed(1)}; limit 10)`);
  }
}
