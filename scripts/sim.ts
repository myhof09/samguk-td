// Headless simulator: greedy bot teams play many games with the real sim module.
//   npm run sim -- --games 2000 --difficulty normal [--seed 1] [--workers 10]
// Prints clear rate, average round reached, rounds with the most castle damage,
// average power per tier and generals seen in winning games.

import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { BALANCE, DIFFICULTIES, TIERS, type Difficulty } from '../config/balance';
import { botCommand, createSim, getDef, step, unitAttack, cooldownTicks, TPS, type Command } from '../src/sim';

interface GameResult {
  won: boolean;
  round: number;
  castleHp: number;
  damageByRound: number[]; // index = round
  tierCount: number[]; // units owned at the end, per tier
  tierDps: number[]; // summed attack/s at the end, per tier
  midGenerals: string[]; // distinct generals owned at the snapshot round
  midTierCount: number[];
}

const SNAPSHOT_ROUND = 20; // generals/tiers are also sampled when this round ends

function playGame(seed: number, difficulty: Difficulty): GameResult {
  const s = createSim(seed, difficulty);
  const damageByRound = new Array(BALANCE.rounds.total + 1).fill(0);
  const midGenerals = new Set<string>();
  const midTierCount = new Array(TIERS.length).fill(0);
  let snap = false;
  const maxTicks = (BALANCE.rounds.prepSeconds + BALANCE.rounds.total * BALANCE.rounds.seconds + 600) * TPS;
  while ((s.phase === 'prep' || s.phase === 'running') && s.tick < maxTicks) {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) {
      for (const team of [0, 1] as const) {
        const c = botCommand(s, team);
        if (c) cmds.push(c);
      }
    }
    const ev = step(s, cmds);
    for (const e of ev) if (e.e === 'leak') damageByRound[s.round] += e.damage;
    if (!snap && s.round === SNAPSHOT_ROUND + 1) {
      snap = true;
      for (const u of s.units) {
        const d = getDef(u.def);
        midTierCount[d.tier]++;
        if (d.trait) midGenerals.add(d.name);
      }
    }
  }
  const tierCount = new Array(TIERS.length).fill(0);
  const tierDps = new Array(TIERS.length).fill(0);
  for (const u of s.units) {
    const d = getDef(u.def);
    tierCount[d.tier]++;
    if (u.cell >= 0) tierDps[d.tier] += unitAttack(s, u, d) / (cooldownTicks(d) / TPS);
  }
  return {
    won: s.phase === 'won',
    round: s.round,
    castleHp: s.castleHp,
    damageByRound,
    tierCount,
    tierDps,
    midGenerals: [...midGenerals],
    midTierCount,
  };
}

function args() {
  const a = process.argv.slice(2);
  const get = (k: string, d: string) => {
    const i = a.indexOf(`--${k}`);
    return i >= 0 && a[i + 1] ? a[i + 1] : d;
  };
  const difficulty = get('difficulty', 'normal') as Difficulty;
  if (!DIFFICULTIES.includes(difficulty)) throw new Error(`--difficulty must be one of ${DIFFICULTIES.join(', ')}`);
  return {
    games: Number(get('games', '200')),
    difficulty,
    seed: Number(get('seed', '1')),
    workers: Number(get('workers', String(Math.max(1, availableParallelism() - 2)))),
  };
}

const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;

function report(results: GameResult[], difficulty: Difficulty, secs: number) {
  const n = results.length;
  const wins = results.filter((r) => r.won);
  const avgRound = results.reduce((a, r) => a + r.round, 0) / n;
  console.log(`\n=== ${n} games, difficulty ${difficulty}, ${secs.toFixed(1)}s ===`);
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

if (isMainThread) {
  const { games, difficulty, seed, workers } = args();
  const t0 = performance.now();
  const nw = Math.min(workers, games);
  const results: GameResult[] = [];
  let finished = 0;
  const self = fileURLToPath(import.meta.url);
  for (let w = 0; w < nw; w++) {
    const seeds: number[] = [];
    for (let i = w; i < games; i += nw) seeds.push(seed + i);
    const worker = new Worker(self, { workerData: { seeds, difficulty }, execArgv: process.execArgv });
    worker.on('message', (r: GameResult[]) => {
      results.push(...r);
      if (++finished === nw) report(results, difficulty, (performance.now() - t0) / 1000);
    });
    worker.on('error', (e: Error) => {
      console.error(e);
      process.exit(1);
    });
  }
} else {
  const { seeds, difficulty } = workerData as { seeds: number[]; difficulty: Difficulty };
  parentPort!.postMessage(seeds.map((sd) => playGame(sd, difficulty)));
}
