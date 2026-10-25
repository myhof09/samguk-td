// Auto-tune: adjust ONLY BALANCE.enemies.hpMult until the greedy-bot clear rate is within
// ±TOL of TARGET, then write it into config/balance.ts.
//   npm run tune [-- --games 2000]
// Clear rate falls as enemy HP rises, so this is a 1-D search on log(hp): secant steps inside
// a shrinking bracket (bisection fallback). The same seeds are used for every check.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BALANCE } from '../config/balance';
import { runGames } from './simlib';

const TARGET = 0.05; // single difficulty = old "hell" level
const TOL = 0.02; // user band is 0-10%; stop only near 5%
const MAX_CHECKS = 12;

const a = process.argv.slice(2);
const games = a.indexOf('--games') >= 0 ? Number(a[a.indexOf('--games') + 1]) : 2000;

async function clearRate(hp: number): Promise<number> {
  const t0 = performance.now();
  const r = await runGames(games, 1, undefined, hp);
  const rate = r.filter((x) => x.won).length / r.length;
  console.log(`  hp x${hp.toFixed(3)} -> clear ${(rate * 100).toFixed(1)}%  (${((performance.now() - t0) / 1000).toFixed(0)}s)`);
  return rate;
}

async function tune(): Promise<[number, number]> {
  let lo: [number, number] | null = null; // [log hp, rate] with rate > target (too easy)
  let hi: [number, number] | null = null; // rate < target (too hard)
  let x = Math.log(BALANCE.enemies.hpMult);
  let best: [number, number] = [x, -1];
  for (let i = 0; i < MAX_CHECKS; i++) {
    const rate = await clearRate(Math.exp(x));
    if (best[1] < 0 || Math.abs(rate - TARGET) < Math.abs(best[1] - TARGET)) best = [x, rate];
    if (Math.abs(rate - TARGET) <= TOL) return [Math.exp(x), rate];
    if (rate > TARGET) lo = [x, rate];
    else hi = [x, rate];
    if (lo && hi) {
      let nx = lo[0] + ((lo[1] - TARGET) * (hi[0] - lo[0])) / (lo[1] - hi[1]);
      const span = hi[0] - lo[0];
      if (!(nx > lo[0] + span * 0.1 && nx < hi[0] - span * 0.1)) nx = (lo[0] + hi[0]) / 2;
      x = nx;
    } else {
      x += rate > TARGET ? 0.25 : -0.25; // expand: ±28% hp
    }
  }
  console.log(`  no point within ±${TOL * 100}% after ${MAX_CHECKS} checks, keeping the closest`);
  return [Math.exp(best[0]), best[1]];
}

console.log(`tuning enemy hp (target clear ${TARGET * 100}% ±${TOL * 100}%, ${games} games per check)`);
const [hp, rate] = await tune();
const cfg = fileURLToPath(new URL('../config/balance.ts', import.meta.url));
const src = readFileSync(cfg, 'utf8');
const re = /(\n\s+hpMult: )[0-9.]+(,)/;
if (!re.test(src)) throw new Error('could not find enemies.hpMult in config/balance.ts');
writeFileSync(cfg, src.replace(re, `$1${hp.toFixed(3)}$2`));
console.log(`final: enemy hpMult x${hp.toFixed(3)}, clear ${(rate * 100).toFixed(1)}% (written to config/balance.ts)`);
