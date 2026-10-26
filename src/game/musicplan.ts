// Music plan: which track plays for the watched game state (pure: tested in test/music.test.ts).

import { isBossRound, type SimState } from '../sim';

/** Music track for a round: lobby, 6 blocks (1-10 ... 51-59), boss (10, 20 ... 50), final boss (60). */
export function musicFor(s: SimState, inLobby: boolean): string {
  if (inLobby) return 'lobby';
  if (s.phase === 'won') return 'victory';
  if (s.phase === 'lost') return 'defeat';
  if (s.round === 60) return 'final';
  if (s.round > 0 && isBossRound(s.round) && s.phase === 'running') return 'boss';
  if (s.round <= 0) return 'block1';
  // a boss round that is over (prep / waiting): the next block already
  return `block${Math.min(6, Math.ceil(s.round / 10) + (isBossRound(s.round) ? 1 : 0))}`;
}
