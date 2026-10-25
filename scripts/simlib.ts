// Shared by `npm run sim` and `npm run tune`: plays bot games on worker threads.
// This file is also the worker entry point.

import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { BALANCE, TIERS } from '../config/balance';
import { botCommand, createSim, getDef, step, unitAttack, cooldownTicks, TPS, type Command } from '../src/sim';

export interface GameResult {
  won: boolean;
  round: number;
  castleHp: number;
  damageByRound: number[]; // index = round
  tierCount: number[]; // units owned at the end, per tier
  tierDps: number[]; // summed attack/s at the end, per tier
  midGenerals: string[]; // distinct generals owned at the snapshot round
  midTierCount: number[];
}

export const SNAPSHOT_ROUND = 20; // generals/tiers are also sampled when this round ends

export function playGame(seed: number): GameResult {
  const s = createSim(seed);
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

export const defaultWorkers = () => Math.max(1, availableParallelism() - 2);

/** Play `games` games (seeds seed..seed+games-1). hpMult overrides BALANCE.enemies.hpMult. */
export function runGames(games: number, seed = 1, workers = defaultWorkers(), hpMult?: number): Promise<GameResult[]> {
  const nw = Math.min(workers, games);
  const self = fileURLToPath(import.meta.url);
  return Promise.all(
    Array.from({ length: nw }, (_, w) => {
      const seeds: number[] = [];
      for (let i = w; i < games; i += nw) seeds.push(seed + i);
      return new Promise<GameResult[]>((resolve, reject) => {
        const worker = new Worker(self, { workerData: { simlib: true, seeds, hpMult }, execArgv: process.execArgv });
        worker.once('message', resolve);
        worker.once('error', reject);
      });
    }),
  ).then((parts) => parts.flat());
}

if (!isMainThread && (workerData as { simlib?: boolean })?.simlib) {
  const { seeds, hpMult } = workerData as { seeds: number[]; hpMult?: number };
  if (hpMult !== undefined) BALANCE.enemies.hpMult = hpMult;
  parentPort!.postMessage(seeds.map((sd) => playGame(sd)));
}
