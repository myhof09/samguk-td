// Music plan: which playlist plays for the watched game state, and which one to fetch ahead (pure: tested in
// test/music.test.ts). Playlists are in src/assets/music/music.json.

import { isBossRound, type SimState } from '../sim';

/**
 * lobby, block1..6 (rounds 1-10 ... 51-59), boss10..boss50, final (round 60 and the 몽고군 rounds 61-70: the 추악
 * track); '' = silence (game over: stinger).
 */
export function musicFor(s: SimState, inLobby: boolean): string {
  if (inLobby) return 'lobby';
  if (s.phase === 'won' || s.phase === 'lost') return '';
  if (s.round > 60) return 'final';
  if (s.round > 0 && isBossRound(s.round) && s.phase === 'running') return s.round === 60 ? 'final' : `boss${s.round}`;
  if (s.round <= 0) return 'block1';
  // a boss round that is over (waiting for the next round): the next block already
  return `block${Math.min(6, Math.ceil(s.round / 10) + (isBossRound(s.round) ? 1 : 0))}`;
}

/** The playlist to fetch ahead: the coming boss in a block's last two rounds, the next block during a boss round. */
export function upcoming(s: SimState, inLobby: boolean): string {
  if (inLobby || s.phase === 'won' || s.phase === 'lost' || s.round <= 0 || s.round >= 60) return ''; // 60-70: 'final' plays on
  if (isBossRound(s.round)) return s.round < 60 ? `block${s.round / 10 + 1}` : '';
  if (s.round % 10 >= 8) {
    const boss = Math.ceil(s.round / 10) * 10;
    return boss === 60 ? 'final' : `boss${boss}`;
  }
  return '';
}
