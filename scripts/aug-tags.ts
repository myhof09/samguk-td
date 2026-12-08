// 증강 개인 synergy tags (2026-12-09): reachability and runaway, a smart bot committed to one tag (playAug focus).
//   npx tsx scripts/aug-tags.ts reach [games=8] [tags=all] [by=30]   by round `by`: that tag's cards seen / picked, % runs at tier 2 / 3
//   npx tsx scripts/aug-tags.ts run [games=10] [tags=fire,poison,frost,bolt] [max=160]   real games: round reached, best,
//       enemies held at the spawn (> 30 s), the safety rush
// One child process per tag (in parallel); a child prints one JSON line per game.
import { spawn } from 'node:child_process';
import { AUG_TAGS, type AugTag } from '../config/augment';
import { playAug } from './aug-bal';

const a = process.argv.slice(2);
if (a[0] === '--child') {
  const [, mode, tag, n, max] = a;
  for (let i = 0; i < +n; i++) {
    const g = playAug(1000 + i, '황충', { bot: 'smart', focus: tag as AugTag, max: mode === 'reach' ? +max + 1 : +max });
    console.log(JSON.stringify({ tag, round: g.round, seen: g.seen, picked: g.picked, t2: g.t2, t3: g.t3, held: g.held, rush: g.rush }));
  }
  process.exit(0);
}
const mode = a[0] ?? 'reach';
const games = Number(a[1] ?? (mode === 'reach' ? 8 : 10));
const tags = (a[2] && a[2] !== 'all' ? a[2].split(',') : mode === 'reach' ? AUG_TAGS : AUG_TAGS) as AugTag[];
const max = a[3] ?? (mode === 'reach' ? '30' : '160');
const mean = (v: number[]) => v.reduce((p, c) => p + c, 0) / Math.max(1, v.length);
const rows = await Promise.all(
  tags.map(
    (tag) =>
      new Promise<{ tag: string; g: Record<string, number>[] }>((res) => {
        const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/aug-tags.ts', '--child', mode, tag, String(games), max], { stdio: ['ignore', 'pipe', 'inherit'] });
        let out = '';
        p.stdout.on('data', (d) => (out += d));
        p.on('close', () => res({ tag, g: out.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)) }));
      }),
  ),
);
for (const { tag, g } of rows) {
  if (mode === 'reach') {
    const pct = (k: 't2' | 't3') => Math.round((100 * g.filter((x) => x[k] >= 0 && x[k] <= +max).length) / Math.max(1, g.length));
    console.log(`${tag.padEnd(8)} seen ${mean(g.map((x) => x.seen)).toFixed(1)}  picked ${mean(g.map((x) => x.picked)).toFixed(1)}  tier2 ${pct('t2')}%  tier3 ${pct('t3')}%  (${g.length} runs)`);
  } else {
    console.log(`${tag.padEnd(8)} round ${mean(g.map((x) => x.round)).toFixed(1)}  best ${Math.max(...g.map((x) => x.round))}  held ${g.reduce((p, x) => p + x.held, 0)}  rush ${g.reduce((p, x) => p + x.rush, 0)}  (${g.length} games)`);
  }
}
