// 증강 개인 balance, in parallel: scripts/aug-bal.ts --json in several processes (the 20 generals split up; the card
// impact per rarity on its own), then one report: reached round vs the target, percentiles, the general's damage in
// rounds 20 / 50 / 80 / 110, prism picks per game, each general's spread, and the impact of single cards.
//   [BOT=smart|random] node scripts/aug-bal-par.mjs [games=4] [impactCards=6] [max=70]
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

const [GAMES = '4', IMPACT = '6', MAX = '70'] = process.argv.slice(2);
const src = readFileSync(new URL('../config/augment.ts', import.meta.url), 'utf8');
const GENS = [...src.matchAll(/\{ name: '([^']+)', trait:/g)].map((m) => m[1]);
const TARGET = 25;
const run = (args) =>
  new Promise((res) => {
    const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/aug-bal.ts', '--json', '--max', MAX, ...(process.env.BOT ? ['--bot', process.env.BOT] : []), ...args], { cwd: new URL('..', import.meta.url) });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => process.stderr.write(d));
    p.on('close', () => res(out.split('\n').filter(Boolean).map((l) => JSON.parse(l))));
  });
const parts = [];
for (let i = 0; i < GENS.length; i += 3) parts.push(run(['--gens', GENS.slice(i, i + 3).join(','), '--games', GAMES]));
if (+IMPACT) for (const r of ['silver', 'gold', 'prism']) parts.push(run(['--gens', '황충', '--games', GAMES, '--impact-r', r, '--impact', IMPACT]));
// the 50 gimmick prisms (p051-p100), each on its own, in 5 parts
if (process.env.GIMMICK) for (let k = 0; k < 5; k++) parts.push(run(['--gens', '황충', '--games', '2', '--impact-r', 'gim', '--impact-ids', Array.from({ length: 10 }, (_, i) => `p${String(51 + k * 10 + i).padStart(3, '0')}`).join(',')]));
const t0 = Date.now();
const rows = (await Promise.all(parts)).flat();
const games = rows.filter((x) => x.g);
const mean = (v) => v.reduce((p, c) => p + c, 0) / Math.max(1, v.length);
const pct = (v, p) => [...v].sort((a, b) => a - b)[Math.floor(p * (v.length - 1))];
const main = games.filter((x) => !rows.some((y) => y.card) || true);
const byGen = {};
for (const x of main) (byGen[x.g] ??= []).push(x);
const all = GENS.flatMap((g) => (byGen[g] ?? []).slice(0, +GAMES));
const rounds = all.map((x) => x.round);
const avg = mean(rounds);
console.log(`${all.length} games (${GAMES} per general), ${((Date.now() - t0) / 1000).toFixed(0)} s: reached round ${avg.toFixed(1)} (target ${TARGET}); p10 ${pct(rounds, 0.1)} p50 ${pct(rounds, 0.5)} p90 ${pct(rounds, 0.9)}; prism picks / game ${mean(all.map((x) => x.prisms)).toFixed(1)} (of ${mean(all.map((x) => x.picks)).toFixed(1)} picks)`);
for (const r of [20, 50, 80, 110]) {
  const v = all.filter((x) => x.dmg.length >= r).map((x) => x.dmg[r - 1]);
  console.log(`  general's damage in round ${r}: ${v.length ? mean(v).toExponential(2) : '-'} (${v.length} games got there)`);
}
const spread = GENS.map((g) => [g, mean((byGen[g] ?? []).slice(0, +GAMES).map((x) => x.round)) - avg]).sort((a, b) => b[1] - a[1]);
console.log('trait spread: ' + spread.map(([g, d]) => `${g} ${d >= 0 ? '+' : ''}${d.toFixed(1)}`).join(', '));
if (+IMPACT) {
  const base = mean((byGen['황충'] ?? []).map((x) => x.round));
  for (const r of ['silver', 'gold', 'prism', ...(process.env.GIMMICK ? ['gim'] : [])]) {
    const cards = {};
    for (const x of rows.filter((y) => y.card && y.r === r)) (cards[x.card] ??= []).push(x.round);
    const d = Object.entries(cards).map(([id, v]) => [id, mean(v) - base]);
    const worst = d.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
    console.log(`impact ${r} (vs 황충 ${base.toFixed(1)}): mean ${mean(d.map((x) => x[1])).toFixed(1)}, max ${worst?.[0]} ${worst?.[1].toFixed(1)} (limit ${r === 'prism' || r === 'gim' ? 10 : 5})`);
  }
}
