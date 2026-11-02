// Headless simulator: greedy bot teams play many games with the real sim module.
//   npm run sim -- --games 2000 [--seed 1] [--workers 10]
// Prints clear rate, average round reached, rounds with the most castle damage,
// average power per tier and generals seen in winning games.

import { BALANCE, TIERS } from '../config/balance';
import { defaultWorkers, runGames, SNAPSHOT_ROUND, type GameResult } from './simlib';
import { assistMerge, printAssist } from './assistlib';

function args() {
  const a = process.argv.slice(2);
  const get = (k: string, d: string) => {
    const i = a.indexOf(`--${k}`);
    return i >= 0 && a[i + 1] ? a[i + 1] : d;
  };
  return {
    games: Number(get('games', '200')),
    seed: Number(get('seed', '1')),
    workers: Number(get('workers', String(defaultWorkers()))),
    assist: a.includes('--assist'), // 기여 피해량 table (direct + contribution per general)
  };
}

const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

function report(results: GameResult[], secs: number) {
  const n = results.length;
  const wins = results.filter((r) => r.won);
  const avgRound = results.reduce((a, r) => a + r.round, 0) / n;
  console.log(`\n=== ${n} games, enemy hp x${BALANCE.enemies.hpMult}, ${secs.toFixed(1)}s ===`);
  console.log(`clear rate: ${pct(wins.length, n)} (${wins.length}/${n})`);
  console.log(`average round reached: ${avgRound.toFixed(1)}   average castle HP left (wins): ${(wins.reduce((a, r) => a + r.castleHp, 0) / Math.max(1, wins.length)).toFixed(1)}`);

  const lostAt = new Map<number, number>();
  for (const r of results) if (!r.won) lostAt.set(r.round, (lostAt.get(r.round) ?? 0) + 1);
  const lost = [...lostAt].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (lost.length) console.log(`most common losing rounds: ${lost.map(([r, c]) => `R${r} (${c})`).join(', ')}`);

  const dmg = new Array(BALANCE.rounds.total + 1).fill(0);
  for (const r of results) r.damageByRound.forEach((d, i) => (dmg[i] += d));
  const top = dmg
    .map((d, i) => [i, d / n] as const)
    .filter(([, d]) => d > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  console.log(`rounds with the most castle damage (avg HP lost per game): ${top.map(([i, d]) => `R${i} ${d.toFixed(2)}`).join(', ') || 'none'}`);

  console.log('tier reach per game (units created per game by draws + merges | share of games that reached the tier):');
  for (let t = 0; t < TIERS.length; t++) {
    const made = results.reduce((a, r) => a + r.tierMade[t], 0) / n;
    const reached = results.filter((r) => r.maxTier >= t).length / n;
    console.log(`  ${TIERS[t].padEnd(8)} ${made.toFixed(2).padStart(7)} per game | ${(reached * 100).toFixed(1).padStart(5)}% of games`);
  }
  console.log(`average power per tier (units owned after R${SNAPSHOT_ROUND} | at game end, field attack/s at game end):`);
  for (let t = 0; t < TIERS.length; t++) {
    const m = results.reduce((a, r) => a + r.midTierCount[t], 0) / n;
    const c = results.reduce((a, r) => a + r.tierCount[t], 0) / n;
    const dps = results.reduce((a, r) => a + r.tierDps[t], 0) / n;
    console.log(`  ${TIERS[t].padEnd(8)} units ${m.toFixed(1).padStart(5)} | ${c.toFixed(1).padStart(5)}   atk/s ${dps.toFixed(0).padStart(7)}`);
  }

  const inWins = new Map<string, number>();
  const inAll = new Map<string, number>();
  for (const r of results) {
    for (const g of r.midGenerals) {
      inAll.set(g, (inAll.get(g) ?? 0) + 1);
      if (r.won) inWins.set(g, (inWins.get(g) ?? 0) + 1);
    }
  }
  const gens = [...inAll.keys()].sort((a, b) => (inWins.get(b) ?? 0) - (inWins.get(a) ?? 0));
  console.log(`generals owned after R${SNAPSHOT_ROUND} (share of winning games | clear rate when owned):`);
  for (const g of gens) {
    const w = inWins.get(g) ?? 0;
    console.log(`  ${g.padEnd(4, '　')} ${pct(w, wins.length).padStart(6)} | ${pct(w, inAll.get(g)!).padStart(6)} (${inAll.get(g)} games)`);
  }
}

const { games, seed, workers, assist } = args();
const t0 = performance.now();
runGames(games, seed, workers, undefined, assist ? { assist: true } : {}).then((results) => {
  report(results, (performance.now() - t0) / 1000);
  if (assist) printAssist(assistMerge(results.map((r) => r.assist)), `기여 피해량: 봇 ${results.length}판`);
});
