// Shared by `npm run sim` and `npm run tune`: plays bot games on worker threads.
// This file is also the worker entry point.

import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { BALANCE, CATEGORIES, TIERS, type Category } from '../config/balance';
import { botCommand, createSim, getDef, step, unitAttack, cooldownTicks, TPS, type Command } from '../src/sim';
import { assistStart, assistTake, type AssistSnap } from './assistlib';

export interface GameResult {
  won: boolean;
  round: number;
  castleHp: number;
  damageByRound: number[]; // index = round
  tierCount: number[]; // units owned at the end, per tier
  tierDps: number[]; // summed attack/s at the end, per tier
  midGenerals: string[]; // distinct generals owned at the snapshot round
  midTierCount: number[];
  tierMade: number[]; // units created per tier (draws + merge results)
  maxTier: number; // highest tier the game reached
  dmgByCat: number[]; // damage actually dealt (no overkill), index = CATEGORIES
  fieldByCat: number[]; // placed units per category at game end
  assist?: AssistSnap; // opt.assist: 기여 피해량 of this game (scripts/assistlib.ts)
}

export interface GameOptions {
  only?: Category; // mono test: both bots keep only this category
  assist?: boolean; // count 기여 피해량 (analysis only: src/sim ASSIST)
}

/** Overrides applied inside the workers (tuning). */
export interface Overrides {
  hpMult?: number;
  categoryMult?: Partial<Record<Category, number>>;
}

export const SNAPSHOT_ROUND = 20; // generals/tiers are also sampled when this round ends

export function playGame(seed: number, opt: GameOptions = {}): GameResult {
  const s = createSim(seed);
  const damageByRound = new Array(BALANCE.rounds.total + 1).fill(0);
  const midGenerals = new Set<string>();
  const midTierCount = new Array(TIERS.length).fill(0);
  const dmgByCat = new Array(CATEGORIES.length).fill(0);
  const tierMade = new Array(TIERS.length).fill(0);
  let snap = false;
  const maxTicks = (BALANCE.rounds.prepSeconds + BALANCE.rounds.total * BALANCE.rounds.seconds + 600) * TPS;
  while ((s.phase === 'prep' || s.phase === 'running') && s.tick < maxTicks) {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) {
      for (const team of [0, 1] as const) {
        const c = botCommand(s, team, team === 0 ? 1 : 2, opt.only);
        if (c) cmds.push(c);
      }
    }
    const ev = step(s, cmds);
    for (const e of ev) {
      if (e.e === 'leak') damageByRound[s.round] += e.damage;
      else if (e.e === 'dmg') dmgByCat[CATEGORIES.indexOf(e.category)] += e.dealt;
      else if (e.e === 'draw') tierMade[getDef(e.def).tier]++;
      else if (e.e === 'merge') tierMade[getDef(e.to).tier]++;
    }
    if (!snap && s.round === SNAPSHOT_ROUND + 1) {
      snap = true;
      for (const u of s.units) {
        const d = getDef(u.def);
        midTierCount[d.tier]++;
        if (d.skill) midGenerals.add(d.name);
      }
    }
  }
  const tierCount = new Array(TIERS.length).fill(0);
  const tierDps = new Array(TIERS.length).fill(0);
  const fieldByCat = new Array(CATEGORIES.length).fill(0);
  for (const u of s.units) {
    const d = getDef(u.def);
    tierCount[d.tier]++;
    if (u.cell >= 0) fieldByCat[CATEGORIES.indexOf(d.category)]++;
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
    tierMade,
    maxTier: tierMade.reduce((m, n, t) => (n > 0 ? t : m), 0),
    dmgByCat,
    fieldByCat,
  };
}

export const defaultWorkers = () => Math.max(1, availableParallelism() - 2);

/** Play `games` games (seeds seed..seed+games-1) on worker threads. */
export function runGames(games: number, seed = 1, workers = defaultWorkers(), hpMult?: number, opt: GameOptions = {}, over: Overrides = {}): Promise<GameResult[]> {
  const nw = Math.min(workers, games);
  const self = fileURLToPath(import.meta.url);
  return Promise.all(
    Array.from({ length: nw }, (_, w) => {
      const seeds: number[] = [];
      for (let i = w; i < games; i += nw) seeds.push(seed + i);
      return new Promise<GameResult[]>((resolve, reject) => {
        const worker = new Worker(self, { workerData: { simlib: true, seeds, opt, over: { ...over, hpMult: hpMult ?? over.hpMult } }, execArgv: process.execArgv });
        worker.once('message', resolve);
        worker.once('error', reject);
      });
    }),
  ).then((parts) => parts.flat());
}

if (!isMainThread && (workerData as { simlib?: boolean })?.simlib) {
  const { seeds, opt, over } = workerData as { seeds: number[]; opt: GameOptions; over: Overrides };
  if (over.hpMult !== undefined) BALANCE.enemies.hpMult = over.hpMult;
  Object.assign(BALANCE.units.categoryMult, over.categoryMult ?? {});
  if (opt.assist) assistStart();
  parentPort!.postMessage(seeds.map((sd) => ({ ...playGame(sd, opt), ...(opt.assist ? { assist: assistTake() } : {}) })));
}
