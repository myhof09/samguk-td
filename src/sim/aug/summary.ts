// 증강 개인: the game summary's aug part (업적 · 칭호 of the 증강 개인 group, src/net/achieve.ts). A pure function of the
// SimState: the client sends it with its end-of-game summary (GameSummary.aug) and a replay of the game's input log
// (scripts/replay-run.ts, scripts/verify.ts) recomputes the same value from the replayed state, so a claim can be
// checked like the round / damage / kills. Plain data only, nothing from the client's view.

import { AUG } from '../../../config/augment';
import type { SimState } from '../sim';
import type { AugState } from './types';

export interface AugSummary {
  gen: string; // the archer general ('' = none picked)
  cards: string[]; // every card picked (offers, wishes, gambles), ids in order
  rr: number; // rerolls used
  hurt: number; // the round the castle first lost HP (0 = never)
  quests: number; // quest cards completed (백발백중 counts each +1 arrow)
  hit: number; // the biggest single hit
  syn3: string[]; // element tags whose synergy reached tier 3 (fire / frost / poison / bolt)
  combos: string[]; // named combos found this game (ids)
  up?: number[]; // 장수 강화 levels at the end: [attack, speed, crit chance, crit damage] (from 2026-12-08; 게임 상세)
}

/** Quest completions: the ag.q flags the quest blocks set (src/sim/aug/basic.ts, quest.ts). */
export const augQuests = (ag: AugState): number => ['hundredDone', 'sevenDone', 'samgoDone', 'critQuestDone', 'roundQuestDone'].reduce((n, k) => n + Math.max(0, Math.floor(ag.q[k] ?? 0)), 0);

/** Synergy tiers / combos (src/sim/aug/synergy.ts keeps them in ag.syn / ag.combos). */
const augSynergy = (ag: AugState): { syn3: string[]; combos: string[] } => {
  // the tags whose tier reached 3 (ag.syn: tag -> active tier) and the named combos found (ag.combos)
  const syn = (ag.syn ?? {}) as Record<string, number>;
  return { syn3: Object.keys(syn).filter((t) => syn[t] >= 3).sort(), combos: [...(ag.combos ?? [])] };
};

/** The aug part of a game's summary (undefined: not a 증강 개인 game). */
export function augSummary(s: SimState): AugSummary | undefined {
  const ag = s.ag;
  if (!ag) return undefined;
  return {
    gen: ag.gen,
    cards: [...ag.cards],
    rr: Math.max(0, AUG.rerolls - ag.rr),
    hurt: ag.q.hurtR ?? 0,
    quests: augQuests(ag),
    hit: Math.round(ag.q.maxHit ?? 0),
    ...augSynergy(ag),
    up: [...(ag.up ?? [0, 0, 0, 0])],
  };
}
