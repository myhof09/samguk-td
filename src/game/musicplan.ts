// Music plan: which playlist plays for the watched game state, and which one to fetch ahead (pure: tested in
// test/music.test.ts). Playlists are in src/assets/music/music.json.

import { BALANCE } from '../../config/balance';
import { isBossRound, type SimState } from '../sim';
import { t, tt } from '../i18n';

/** The start-screen player's categories (every playlist of the game, in game order). */
export const MUSIC_CATEGORIES: { key: string; label: string; lists: string[] }[] = [
  { key: 'lobby', label: t('로비'), lists: ['lobby'] },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ key: `block${n}`, label: tt`블록 ${n} (${n * 10 - 9}~${n === 6 ? 59 : n * 10 - 1}라운드)`, lists: [`block${n}`] })),
  { key: 'boss', label: t('보스 (10~50라운드)'), lists: ['boss10', 'boss20', 'boss30', 'boss40', 'boss50'] },
  { key: 'final', label: t('추악 (60라운드)'), lists: ['final'] },
  { key: 'mongol', label: t('몽고군 (61~69라운드)'), lists: ['mongol'] },
  { key: 'genghis', label: t('징기스칸 (70라운드)'), lists: ['genghis'] },
  { key: 'terracotta', label: t('병마용 (71~79라운드)'), lists: ['terracotta'] },
  { key: 'qinshihuang', label: t('진시황 (80라운드)'), lists: ['qinshihuang'] },
  { key: 'wukong', label: t('제천대성 (81~89라운드)'), lists: ['wukong'] },
  { key: 'wukong_boss', label: t('손오공 (90라운드)'), lists: ['wukong_boss'] },
  { key: 'shanhai', label: t('산해경 · 백귀야행 (91~109라운드)'), lists: ['shanhai'] },
  { key: 'chiyou', label: t('치우천왕 · 염라대왕 (100 · 110라운드)'), lists: ['chiyou'] },
  { key: 'jingle', label: t('승리 · 패배'), lists: ['victory', 'defeat', 'final_win'] },
];

/** The playlist of a boss round: boss10..boss50, final (60, 추악), genghis (70), qinshihuang (80), wukong_boss (90, 손오공),
 *  chiyou (100, 치우천왕; 110, 염라대왕, until he has his own music). */
const bossList = (round: number) =>
  round === 60 ? 'final' : round === 70 ? 'genghis' : round === 80 ? 'qinshihuang' : round >= BALANCE.shanhai.from ? 'chiyou' : round >= BALANCE.wukong.from ? 'wukong_boss' : `boss${round}`;

/** The playlist of a normal round: block1..6 (1-10 ... 51-59), mongol (61-69), terracotta (71-79), wukong (81-89),
 *  shanhai (91-99, and 101-109 until 백귀야행 has its own music). */
function roundList(round: number): string {
  if (round >= BALANCE.shanhai.from) return 'shanhai';
  if (round >= BALANCE.wukong.from) return 'wukong';
  if (round >= BALANCE.terracotta.from) return 'terracotta';
  if (round >= BALANCE.mongol.from) return 'mongol';
  return `block${Math.min(6, Math.max(1, Math.ceil(round / 10)))}`;
}

/**
 * lobby, block1..6, boss10..boss50, final (round 60, 추악), mongol (61-69), genghis (70), terracotta (71-79),
 * qinshihuang (80), wukong (81-89), wukong_boss (90, 손오공), shanhai (91-99), chiyou (100, 치우천왕); '' = silence
 * (game over: stinger).
 */
export function musicFor(s: SimState, inLobby: boolean): string {
  if (inLobby) return 'lobby';
  if (s.phase === 'won' || s.phase === 'lost') return '';
  if (s.round <= 0) return 'block1';
  if (isBossRound(s.round)) {
    if (s.phase === 'running') return bossList(s.round);
    return roundList(s.round + 1); // a boss round that is over (waiting for the next round): the next list already
  }
  return roundList(s.round);
}

/** The playlist to fetch ahead: the coming boss in a block's last two rounds, the next list during a boss round (so
 *  the 81-89 music is first fetched during round 80, 손오공's in 88-89: only by players who get that far). */
export function upcoming(s: SimState, inLobby: boolean): string {
  if (inLobby || s.phase === 'won' || s.phase === 'lost' || s.round <= 0) return '';
  if (isBossRound(s.round)) return s.round < BALANCE.rounds.total ? roundList(s.round + 1) : 'final_win'; // (the last round: the clear music, ~60 s)
  if (s.round % 10 >= 8) return bossList(Math.ceil(s.round / 10) * 10);
  return '';
}

/** A late pool fetched whole (bytes only, decoded when played) in the rounds before it: shanhai (91-99) during 85-89,
 *  chiyou (100) during 95-99, so players who never get that far never download it. */
export function poolAhead(s: SimState, inLobby: boolean): string {
  if (inLobby || s.phase === 'won' || s.phase === 'lost') return '';
  const r = s.round, from = BALANCE.shanhai.from;
  if (r >= from - 6 && r < from - 1) return 'shanhai';
  if (r >= from + 4 && r < from + 9) return 'chiyou';
  return '';
}
