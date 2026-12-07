// 업적 · 칭호 (from 2026-11-02): permanent achievements per player (one storage key `ach:<pub>` on each build's own
// server, not per season), the titles they give, and the seasonal titles held while ranked (they go with the season).
// Only games recorded after this update count (nothing is read from older records); 난이도 쉬움 games never count.
// Pure: the Lobby DO folds each recorded game in (achGame), the client shows the list (ACHS, achProgress).

import { AUG_COMBOS } from '../../config/augment';
import { BALANCE, GENERALS } from '../../config/balance';
import { getDef } from '../sim';
import { AUG_GENERALS, type AugCard } from '../../config/augment';
import cardsJson from '../data/augments.json';
import type { AugSummary } from '../sim/aug/summary';
import type { CoopMode, PlayerGame } from './records';

export type AchTier = 0 | 1 | 2 | 3; // 동 / 은 / 금 / 전설
export const TIER_NAME = ['동', '은', '금', '전설'] as const;
export type AchGroup = '진행' | '정복' | '수집' | '도전' | '협동' | '증강 개인' | '숨은 업적';
export const GROUPS: AchGroup[] = ['진행', '정복', '수집', '도전', '협동', '증강 개인', '숨은 업적'];

export interface AchDef {
  id: string;
  group: AchGroup;
  tier: AchTier;
  name: string;
  cond: string; // the condition as shown (a hidden one: shown once unlocked)
  title?: string; // the title it gives
  goal?: number; // a counted one: the target (progress shown; -1 every general / 조합, -2 every general of its kingdom)
  hidden?: true;
  red?: true; // a first place (랭킹 / 오늘의 도전 1위): its title is red, apart from all the others
}

/** One recorded game as the achievements see it (co-op modes; 2인 경쟁 and 관전 come in apart). */
export interface AchGame {
  mode: CoopMode;
  at: number;
  round: number;
  won: boolean;
  conquered: boolean;
  ms: number; // 정복 시간 (room clear, server clock; 0 = not timed)
  bosses: number[]; // boss rounds passed
  mates: string[]; // the other players' pubs
  line: Record<string, number>; // generals on the field at the end: name (def key without 'g:') -> copies
  used: string[]; // generals that played this game (dealt damage or stood on the field): names
  awk: number; // weapon awakenings
  combos: string[]; // 조합 (BALANCE.combos ids and the named sets) that turned on
  realms: string[]; // 진영 통일 kingdoms that turned on
  merge: number; // the round of the first 합성 (0 = none)
  duelW?: number; // 1인 일기토 won (2026-11-17)
  duel1v1?: boolean; // ...a 1v1 among them
  items?: string[]; // 일기토 items got (ids)
  itemSeen?: string[]; // ...and shown as a prize
  myth?: string[]; // 신화 made (general ids, 2026-11-19)
  mythN?: number; // ...how many
  aug?: AugSummary; // 증강 개인 (mode 5) games only (2026-12-06)
}

/** A player's permanent state (`ach:<pub>`). */
export interface AchState {
  v: 1;
  since: number; // first counted game
  got: Record<string, number>; // achievement id -> when
  games: number;
  rounds: number;
  conq: number;
  awk: number;
  vsWins: number;
  spec: number; // games watched (5+ minutes)
  streak: number; // 정복 in a row
  easy?: 1; // played 쉬움 since the update (고행 is out)
  gens: string[]; // 도감: generals played (names)
  combos: string[];
  realms: string[];
  mates: Record<string, number>; // pub -> games together (ACH.mates kept)
  duelW?: number; // 일기토 won
  items?: string[]; // 일기토 도감: items ever got (ids)
  itemSeen?: string[]; // ...ever shown as a prize
  myth?: string[]; // 신화 도감: mythic generals ever made (ids)
  mythN?: number; // mythics made in all
  aug?: AugAch; // 증강 개인 progress (from 2026-12-06; absent until the first 증강 개인 game)
  title?: string; // the title shown next to the nickname ('' / absent = none)
}

export const ACH = { mates: 40, specMs: 5 * 60_000 };

// ---------------------------------------------------------------- 증강 개인 (2026-12-06)

/**
 * 증강 개인 progress inside AchState (compact: a player's whole history in ~150 bytes). Only games recorded after this
 * update count. Bitsets: the cards as base64 of little-endian bytes (bit i = card i of src/data/augments.json; new cards
 * are appended, so old bits keep their meaning), the generals as a number (bit i = AUG_GENERALS[i]).
 */
export interface AugAch {
  c: string; // cards ever picked
  g30: number; // generals that reached round 30
  g50: number; // ...round 50
  pr: number; // prism cards picked in all
  qd: number; // quest cards completed in all
  syn: string[]; // element tags whose synergy reached tier 3 (any game)
  k?: string[]; // (old records: named combos found, as ids; read and folded into kb)
  kb?: string; // named combos ever found: a bitset over AUG_COMBOS (base64)
}
/** Every named combo of 증강 개인 (a placeholder until branch aug/synergy's config gives the real count). */
export const AUG_COMBO_COUNT = AUG_COMBOS.length; // (config/augment.ts: the named two-card combos)
export const AUG_ELEMS = ['fire', 'frost', 'poison', 'bolt'] as const;
const AUG_CARD_LIST = cardsJson as AugCard[];
const AUG_CARD_IDX = new Map(AUG_CARD_LIST.map((c, i) => [c.id, i]));
const AUG_PRISM = new Set(AUG_CARD_LIST.filter((c) => c.r === 'prism').map((c) => c.id));
export const AUG_CARD_COUNT = AUG_CARD_LIST.length;
/** The biggest single hit of one game for 강궁 / 관통일시 / 일격필살 (from bot games: scripts/aug-hits.ts). */
export const AUG_HIT = [1e8, 1e9, 1e11]; // (re-checked 2026-12-07, smart bot: 1e8 ~ round 28-32 (half the games), 1e9 ~ round 36-40, 1e11 ~ round 53+; enemy HP at r30 / 60 / 90: normal ~7e8 / 2e12 / 2e14, boss 5e10 / 2e14 / 2e16)

export const emptyAugAch = (): AugAch => ({ c: '', g30: 0, g50: 0, pr: 0, qd: 0, syn: [], kb: '' });

/** The named combos a player has found (the bitset, plus an old record's id list). */
export function augCombosFound(a: Pick<AugAch, 'k' | 'kb'> | undefined): string[] {
  if (!a) return [];
  const bytes = bitsDecode(a.kb ?? '');
  const out = AUG_COMBOS.filter((_, i) => (bytes[i >> 3] ?? 0) & (1 << (i & 7))).map((c) => c.id);
  for (const k of a.k ?? []) if (!out.includes(k) && AUG_COMBOS.some((c) => c.id === k)) out.push(k);
  return out;
}

/** Write the found combos as the bitset (the old id list goes). */
function setCombosFound(a: AugAch, ids: string[]) {
  const bytes = new Uint8Array(Math.ceil(AUG_COMBOS.length / 8));
  AUG_COMBOS.forEach((c, i) => {
    if (ids.includes(c.id)) bytes[i >> 3] |= 1 << (i & 7);
  });
  a.kb = bitsEncode(bytes);
  delete a.k;
}
export const bitsDecode = (b64: string): Uint8Array => (b64 ? Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)) : new Uint8Array(0));
export function bitsEncode(bytes: Uint8Array): string {
  let end = bytes.length;
  while (end > 0 && !bytes[end - 1]) end--; // (trailing zero bytes dropped)
  let bin = '';
  for (let i = 0; i < end; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
function bitCount(x: number): number {
  let n = 0;
  for (x >>>= 0; x; x = (x & (x - 1)) >>> 0) n++;
  return n;
}
/** Different cards ever picked. */
export const augCardsSeen = (a: AugAch | undefined): number => (a ? bitsDecode(a.c).reduce((n, x) => n + bitCount(x), 0) : 0);
/** The generals (names) of a bitset. */
export const augGensOf = (bits: number): string[] => AUG_GENERALS.filter((_, i) => bits & (1 << i)).map((g) => g.name);
const augGenBit = (name: string) => {
  const i = AUG_GENERALS.findIndex((g) => g.name === name);
  return i < 0 ? 0 : 1 << i;
};

/** One 증강 개인 game folded into the progress; returns its one-game conditions. `round`: the round the records accept
 *  (backedGame). "Clear N" = round N survived (round N + 1 reached); "reach N" = round N began. */
function augFold(st: AchState, x: AugSummary, round: number): Record<string, boolean> {
  const a = (st.aug ??= emptyAugAch());
  const bytes = new Uint8Array(Math.ceil(AUG_CARD_COUNT / 8));
  const old = bitsDecode(a.c);
  bytes.set(old.subarray(0, bytes.length));
  let prisms = 0;
  for (const id of new Set(x.cards)) {
    const i = AUG_CARD_IDX.get(id);
    if (i === undefined) continue;
    bytes[i >> 3] |= 1 << (i & 7);
    if (AUG_PRISM.has(id)) prisms++;
  }
  a.c = bitsEncode(bytes);
  a.pr += prisms;
  a.qd += Math.max(0, Math.min(99, x.quests | 0));
  if (round >= 30) a.g30 |= augGenBit(x.gen);
  if (round >= 50) a.g50 |= augGenBit(x.gen);
  for (const t of x.syn3) if ((AUG_ELEMS as readonly string[]).includes(t) && !a.syn.includes(t)) a.syn.push(t);
  const found = augCombosFound(a);
  for (const k of x.combos) if (!found.includes(k)) found.push(k);
  setCombosFound(a, found);
  const cleared = (r: number) => round > r;
  return {
    augR30: cleared(30),
    augR50: cleared(50),
    augR80: cleared(80),
    augR110: cleared(110),
    augPrism5: prisms >= 5,
    augFire: a.syn.includes('fire'),
    augFrost: a.syn.includes('frost'),
    augPoison: a.syn.includes('poison'),
    augBolt: a.syn.includes('bolt'),
    augNoReroll: round >= 50 && x.rr === 0,
    augWall: cleared(30) && (!x.hurt || x.hurt > 30),
    augHit1: x.hit >= AUG_HIT[0],
    augHit2: x.hit >= AUG_HIT[1],
    augHit3: x.hit >= AUG_HIT[2],
  };
}
export const achKey = (pub: string) => `ach:${pub}`;
/** The nickname -> title map of every player who picked one (pub -> title id; one key). */
export const TITLES_KEY = 'titles';

export const emptyAch = (at: number): AchState => ({ v: 1, since: at, got: {}, games: 0, rounds: 0, conq: 0, awk: 0, vsWins: 0, spec: 0, streak: 0, gens: [], combos: [], realms: [], mates: {} });

const ALL_GENERALS = () => Object.values(GENERALS).flat().length;
/** Every 조합: the 19 of BALANCE.combos and the 4 named sets (도원결의, 악래와 호치, 강동의 호랑이, 오호대장군). */
export const SETS = ['oath', 'guard', 'tiger', 'five'] as const;
export const ALL_COMBOS = () => Object.keys(BALANCE.combos).length + SETS.length;
const KINGDOMS = BALANCE.realm.kingdoms;
const REALM_ID: Record<string, string> = { 위: 'wei', 촉: 'shu', 오: 'wu', 군웅: 'qun', 조선: 'joseon', 일본: 'japan' };

const D = (id: string, group: AchGroup, tier: AchTier, name: string, cond: string, more: Partial<AchDef> = {}): AchDef => ({ id, group, tier, name, cond, ...more });
/** 명장록 (2026-11-15): every general of a kingdom played at least once (any games), and the title it gives. */
const COL_TITLE: Record<string, string> = { 위: '위왕의 신하', 촉: '한실의 충신', 오: '강동의 호걸', 군웅: '난세의 효웅', 조선: '해동의 명장', 일본: '전국의 무장' };
const kingdomOfCol = (id: string) => KINGDOMS.find((k) => `col_${REALM_ID[k]}` === id);
const kingdomSize = (k: string) => Object.values(GENERALS).flat().filter((g) => g.faction === k).length;

/** Every achievement (the order shown). */
export const ACHS: AchDef[] = [
  D('games1', '진행', 0, '첫 출진', '1판 완료', { goal: 1 }),
  D('games50', '진행', 1, '노련한 장수', '50판 완료', { goal: 50 }),
  D('games300', '진행', 2, '백전노장', '300판 완료', { goal: 300, title: '백전노장' }),
  D('games1000', '진행', 3, '천년 노장', '1,000판 완료', { goal: 1000, title: '불멸의 장수' }),
  D('round30', '진행', 0, '황건 토벌', '30라운드 도달'),
  D('round60', '진행', 1, '남만 평정', '60라운드 도달'),
  D('clear', '진행', 2, '천하 클리어', '90라운드 생존 (클리어)'),
  D('rounds5000', '진행', 1, '만 리 행군', '누적 5,000라운드', { goal: 5000 }),
  D('round101', '진행', 1, '백귀야행', '101라운드 도달'),

  D('boss70', '정복', 0, '초원의 패자', '70라운드 징기스칸 격파'),
  D('boss80', '정복', 1, '시황 토벌', '80라운드 진시황 격파'),
  D('boss90', '정복', 1, '제천대성 격파', '90라운드 손오공 격파'),
  D('boss100', '정복', 1, '치우 토벌', '100라운드 치우천왕 격파'),
  D('conq', '정복', 2, '완전 정복', '110라운드 염라대왕 격파', { title: '정복자' }),
  D('conq10', '정복', 3, '정복 10회', '완전 정복 10회', { goal: 10, title: '천하인' }),
  D('conq50', '정복', 3, '정복 50회', '완전 정복 50회', { goal: 50, title: '천하의 주인' }),
  D('conqSolo', '정복', 2, '일기당천', '개인 플레이로 완전 정복', { title: '일기당천' }),
  D('time30', '정복', 0, '신속 정복', '정복 시간 33분 이내'),
  D('time25', '정복', 2, '질풍 정복', '정복 시간 28분 이내', { title: '질풍' }),
  D('time24', '정복', 3, '전광석화', '정복 시간 26분 이내', { title: '전광석화' }),

  D('gens20', '수집', 0, '장수 모으기', '장수 20명 써 보기', { goal: 20 }),
  D('gens50', '수집', 1, '명장록', '장수 50명 써 보기', { goal: 50 }),
  D('gensAll', '수집', 3, '천하 명장록', '모든 장수 써 보기', { goal: -1, title: '명장 수집가' }),
  ...KINGDOMS.map((k) => D(`col_${REALM_ID[k]}`, '수집', 2, `${k} 명장록`, `${k} 장수를 모두 한 번씩 써 보기`, { goal: -2, title: COL_TITLE[k] })),
  ...KINGDOMS.map((k) => D(`realm_${REALM_ID[k]}`, '수집', 0, `${k} 통일`, `${k} 진영 통일 발동`)),
  D('realmAll', '수집', 2, '육국 통일', '6진영 모두 진영 통일 발동', { goal: KINGDOMS.length, title: '천하통일' }),
  D('combo5', '수집', 0, '조합 발견', '조합 5가지 발동', { goal: 5 }),
  D('comboAll', '수집', 2, '조합 전서', '모든 조합 발동', { goal: -1, title: '책사' }),
  D('awk1', '수집', 0, '첫 각성', '무기 각성 1회', { goal: 1 }),
  D('items10', '수집', 0, '마구간지기', '일기토 장비 10종 모으기', { goal: 10 }),
  D('items25', '수집', 1, '명마 수집가', '일기토 장비 25종 모으기', { goal: 25 }),
  D('items50', '수집', 3, '백락', '일기토 장비 50종 모두 모으기', { goal: 50, title: '백락' }),
  D('awk50', '수집', 1, '각성의 대가', '무기 각성 누적 50회', { goal: 50 }),
  D('awk6', '수집', 2, '신병 강림', '한 판에 무기 각성 6회', { title: '신병의 주인' }),
  D('awk300', '수집', 3, '병기의 신', '무기 각성 누적 300회', { goal: 300, title: '병기의 신' }),

  D('oneKingdom', '도전', 3, '외길', '최종 배치 장수가 모두 한 진영인 채로 완전 정복', { title: '외길' }),
  D('noMerge30', '도전', 1, '맨손', '합성 없이 30라운드'),
  D('noMerge50', '도전', 2, '맨손 장인', '합성 없이 50라운드', { title: '고집쟁이' }),
  D('hardOnly', '도전', 2, '고행', '쉬움을 한 번도 하지 않고 완전 정복 3회', { goal: 3, title: '고행자' }),
  D('few5', '도전', 2, '소수 정예', '최종 배치 장수 5명 이하로 50라운드'),
  D('melee', '도전', 2, '칼만으로', '최종 배치가 근접 장수뿐인 채로 완전 정복'),
  D('ranged', '도전', 2, '활만으로', '최종 배치가 원거리 장수뿐인 채로 완전 정복'),
  D('noAwk', '도전', 2, '맨몸의 영웅', '무기 각성 없이 완전 정복', { title: '범인의 영웅' }),
  D('streak3', '도전', 3, '연승', '완전 정복 3판 연속', { goal: 3 }),

  D('duelWin1', '도전', 0, '첫 일기토', '일기토 첫 승리', { goal: 1 }),
  D('myth1', '수집', 1, '신화 강림', '첫 신화 장수 만들기', { goal: 1 }),
  D('myth3', '수집', 2, '신화의 시대', '신화 장수 누적 3명 만들기', { goal: 3 }),
  D('mythAll', '수집', 3, '신화 도감', '신화 장수 12명 모두 만들기', { goal: 12, title: '신화의 주인' }),
  D('duel1v1', '도전', 1, '일기토의 달인', '1:1 일기토 승리'),
  D('daily1', '도전', 0, '오늘의 도전', '오늘의 도전 첫 참여'),
  D('dailyWin', '도전', 3, '오늘의 1위', '오늘의 도전 1위 (그날이 끝났을 때)', { title: '오늘의 패자', red: true }),

  D('duoClear', '협동', 0, '형제의 의', '2인 협동 클리어 (90라운드)'),
  D('fourConq', '협동', 2, '도원결의', '4인 협동 완전 정복', { title: '의형제' }),
  D('mate10', '협동', 1, '오랜 전우', '같은 사람과 10판', { goal: 10 }),
  D('mate50', '협동', 2, '평생의 전우', '같은 사람과 50판', { goal: 50, title: '평생의 전우' }),
  D('spec10', '협동', 0, '구경꾼', '5분 이상 관전 10판', { goal: 10 }),
  D('vs50', '협동', 2, '패왕', '2인 경쟁 50승', { goal: 50, title: '패왕' }),
  D('vs200', '협동', 3, '천하무적', '2인 경쟁 200승', { goal: 200, title: '천하무적' }),

  D('augR30', '증강 개인', 0, '견습 궁수', '증강 개인 30라운드 클리어', { title: '견습 궁수' }),
  D('augR50', '증강 개인', 1, '명궁', '증강 개인 50라운드 클리어', { title: '명궁' }),
  D('augR80', '증강 개인', 2, '신궁', '증강 개인 80라운드 클리어', { title: '신궁' }),
  D('augR110', '증강 개인', 3, '천하무쌍 신궁', '증강 개인 110라운드 클리어', { title: '천하무쌍 신궁' }),
  D('augGen5', '증강 개인', 1, '궁술 교관', '서로 다른 궁수 장수 5명으로 30라운드 도달', { goal: 5, title: '궁술 교관' }),
  D('augGenAll', '증강 개인', 2, '궁신의 제자', '궁수 장수 20명 모두로 30라운드 도달', { goal: AUG_GENERALS.length, title: '궁신의 제자' }),
  D('augGen50All', '증강 개인', 3, '만궁지주', '궁수 장수 20명 모두로 50라운드 도달', { goal: AUG_GENERALS.length, title: '만궁지주' }),
  D('augPrism5', '증강 개인', 1, '무지개 사냥꾼', '한 판에 프리즘 카드 5장 고르기', { title: '무지개 사냥꾼' }),
  D('augPrism100', '증강 개인', 2, '천변만화', '프리즘 카드 누적 100장 고르기', { goal: 100, title: '천변만화' }),
  D('augFire', '증강 개인', 1, '화룡', '화염 시너지 3단계 달성', { title: '화룡' }),
  D('augFrost', '증강 개인', 1, '빙제', '냉기 시너지 3단계 달성', { title: '빙제' }),
  D('augPoison', '증강 개인', 1, '독왕', '독 시너지 3단계 달성', { title: '독왕' }),
  D('augBolt', '증강 개인', 1, '뇌신', '번개 시너지 3단계 달성', { title: '뇌신' }),
  D('augSynAll', '증강 개인', 2, '사령통달', '네 가지 시너지를 모두 3단계 달성 (여러 판에 걸쳐도 돼요)', { goal: 4, title: '사령통달' }),
  D('augCombos', '증강 개인', 3, '조합의 달인', '숨은 증강 조합 모두 찾기', { goal: AUG_COMBO_COUNT, title: '조합의 달인' }),
  D('augCards100', '증강 개인', 0, '수집가', '서로 다른 증강 카드 100장 고르기', { goal: 100, title: '수집가' }),
  D('augCards300', '증강 개인', 1, '박학다식', '서로 다른 증강 카드 300장 고르기', { goal: 300, title: '박학다식' }),
  D('augCardsAll', '증강 개인', 3, '증강 도감 완성', '증강 카드를 모두 한 번씩 고르기', { goal: AUG_CARD_COUNT, title: '증강 도감 완성' }),
  D('augQuest50', '증강 개인', 2, '칠종칠금', '퀘스트 카드 누적 50회 완료', { goal: 50, title: '칠종칠금' }),
  D('augNoReroll', '증강 개인', 2, '운명을 받아들인 자', '리롤 없이 증강 개인 50라운드 도달', { title: '운명을 받아들인 자' }),
  D('augWall', '증강 개인', 1, '철벽 궁수', '성 체력을 잃지 않고 증강 개인 30라운드 클리어', { title: '철벽 궁수' }),
  D('augHit1', '증강 개인', 0, '강궁', '한 방에 피해 1억 이상'),
  D('augHit2', '증강 개인', 1, '관통일시', '한 방에 피해 10억 이상'),
  D('augHit3', '증강 개인', 2, '일격필살', '한 방에 피해 1,000억 이상', { title: '일격필살' }),

  D('lost99', '숨은 업적', 0, '통한', '99라운드에서 패배', { hidden: true, title: '통한의 장수' }),
  D('midnight', '숨은 업적', 1, '올빼미', '한국 시간 0시~1시에 완전 정복', { hidden: true }),
  D('chibi', '숨은 업적', 2, '적벽대전', '주유와 제갈량이 최종 배치에 있는 채로 완전 정복', { hidden: true, title: '동남풍' }),
  D('threeK', '숨은 업적', 3, '삼국 통일', '위·촉·오 장수가 3명 이상씩 최종 배치에 있는 채로 완전 정복', { hidden: true, title: '삼분천하' }),
];
export const ACH_BY_ID: Record<string, AchDef> = Object.fromEntries(ACHS.map((a) => [a.id, a]));

/** A counted achievement's goal (-1 in the table: every general / every 조합). */
export function goalOf(a: AchDef): number {
  if (a.goal === -1) return a.id === 'gensAll' ? ALL_GENERALS() : ALL_COMBOS();
  if (a.goal === -2) return kingdomSize(kingdomOfCol(a.id) ?? '');
  return a.goal ?? 1;
}

/** Progress of a counted achievement: [now, goal] (null: a one-game condition). */
export function achProgress(a: AchDef, st: AchState | null | undefined): [number, number] | null {
  if (a.goal === undefined) return null;
  const g = goalOf(a);
  const s = st ?? emptyAch(0);
  const n: Record<string, number> = {
    games1: s.games, games50: s.games, games300: s.games, games1000: s.games, rounds5000: s.rounds,
    conq10: s.conq, gens20: s.gens.length, gens50: s.gens.length, gensAll: s.gens.length, realmAll: s.realms.length,
    combo5: s.combos.length, comboAll: s.combos.length, awk1: s.awk, awk50: s.awk, hardOnly: s.easy ? 0 : s.conq,
    streak3: s.streak, mate10: Math.max(0, ...Object.values(s.mates)), spec10: s.spec, vs50: s.vsWins,
    conq50: s.conq, awk300: s.awk, mate50: Math.max(0, ...Object.values(s.mates)), vs200: s.vsWins,
    duelWin1: s.duelW ?? 0, items10: s.items?.length ?? 0, items25: s.items?.length ?? 0, items50: s.items?.length ?? 0,
    myth1: s.mythN ?? 0, myth3: s.mythN ?? 0, mythAll: s.myth?.length ?? 0,
    augGen5: bitCount(s.aug?.g30 ?? 0), augGenAll: bitCount(s.aug?.g30 ?? 0), augGen50All: bitCount(s.aug?.g50 ?? 0),
    augPrism100: s.aug?.pr ?? 0, augSynAll: s.aug?.syn.length ?? 0, augCombos: augCombosFound(s.aug).length, augQuest50: s.aug?.qd ?? 0,
    augCards100: augCardsSeen(s.aug), augCards300: augCardsSeen(s.aug), augCardsAll: augCardsSeen(s.aug),
  };
  const ck = kingdomOfCol(a.id);
  if (ck) n[a.id] = s.gens.filter((name) => def(name)?.faction === ck).length;
  return [Math.min(g, n[a.id] ?? 0), g];
}

const def = (id: string) => {
  try {
    return getDef(`g:${id}`);
  } catch {
    return undefined;
  }
};
const KST = 9 * 3_600_000;

/** One co-op game folded in (난이도 어려움 only): the ids newly unlocked. */
export function achGame(st: AchState, g: AchGame): string[] {
  st.games++;
  st.rounds += Math.max(0, g.round);
  st.awk += g.awk;
  if (g.conquered) st.conq++;
  st.streak = g.conquered ? st.streak + 1 : 0;
  const add = (list: string[], xs: string[]) => {
    for (const x of xs) if (!list.includes(x)) list.push(x);
  };
  add(st.gens, g.used.filter((id) => def(id)));
  add(st.combos, g.combos);
  add(st.realms, g.realms.filter((k) => (KINGDOMS as readonly string[]).includes(k)));
  for (const m of g.mates) st.mates[m] = (st.mates[m] ?? 0) + 1;
  if (g.duelW) st.duelW = (st.duelW ?? 0) + g.duelW;
  if (g.items?.length) add((st.items ??= []), g.items);
  if (g.itemSeen?.length) add((st.itemSeen ??= []), g.itemSeen);
  if (g.myth?.length) add((st.myth ??= []), g.myth);
  if (g.mythN) st.mythN = (st.mythN ?? 0) + g.mythN;
  const mates = Object.entries(st.mates);
  if (mates.length > ACH.mates) st.mates = Object.fromEntries(mates.sort((a, b) => b[1] - a[1]).slice(0, ACH.mates));

  const lineDefs = Object.entries(g.line).flatMap(([id, n]) => {
    const d = def(id);
    return d ? [{ d, n }] : [];
  });
  const lineN = lineDefs.reduce((a, x) => a + x.n, 0);
  const byKingdom = (k: string) => lineDefs.filter((x) => x.d.faction === k).reduce((a, x) => a + x.n, 0);
  const melee = (x: { d: { category: keyof typeof BALANCE.units.byCategory } }) => !!BALANCE.units.byCategory[x.d.category].melee;
  const C = g.conquered;
  const min = (m: number) => g.ms > 0 && g.ms <= m * 60_000;
  const hit: Record<string, boolean> = {
    round30: g.round >= 30,
    round60: g.round >= 60,
    round101: g.round >= 101,
    clear: g.won,
    boss70: g.bosses.includes(70),
    boss80: g.bosses.includes(80),
    boss90: g.bosses.includes(90),
    boss100: g.bosses.includes(100),
    conq: C,
    conqSolo: C && g.mode === 1,
    time30: C && min(33), // (30 / 25 / 24 min until 2026-11-14: x110/100 for the 110 rounds; the ids stay)
    time25: C && min(28),
    time24: C && min(26),
    awk6: g.awk >= 6,
    oneKingdom: C && lineN > 0 && new Set(lineDefs.map((x) => x.d.faction)).size === 1,
    // 합성 없이 N라운드: round N reached before the first 합성 (a later one does not take it away)
    noMerge30: g.round >= 30 && (!g.merge || g.merge > 30),
    noMerge50: g.round >= 50 && (!g.merge || g.merge > 50),
    few5: lineN > 0 && lineN <= 5 && g.round >= 50,
    melee: C && lineN > 0 && lineDefs.every(melee),
    ranged: C && lineN > 0 && !lineDefs.some(melee),
    noAwk: C && g.awk === 0,
    duoClear: g.mode === 2 && g.won,
    fourConq: g.mode === 4 && C,
    lost99: !g.won && !C && g.round === 99,
    midnight: C && new Date(g.at + KST).getUTCHours() === 0,
    chibi: C && !!g.line['주유'] && !!g.line['제갈량'],
    threeK: C && ['위', '촉', '오'].every((k) => byKingdom(k) >= 3),
    duel1v1: !!g.duel1v1,
  };
  for (const k of KINGDOMS) hit[`realm_${REALM_ID[k]}`] = st.realms.includes(k);
  if (g.mode === 5 && g.aug) Object.assign(hit, augFold(st, g.aug, g.round)); // (증강 개인 games only)
  return unlock(st, g.at, hit);
}

/** A 2인 경쟁 win (어려움). */
export function achVsWin(st: AchState, at: number): string[] {
  st.vsWins++;
  return unlock(st, at, {});
}

/** A game watched 5+ minutes. */
export function achSpectate(st: AchState, at: number): string[] {
  st.spec++;
  return unlock(st, at, {});
}

/** 오늘의 도전: a run started (the attempt counts). */
export function achDaily(st: AchState, at: number): string[] {
  return unlock(st, at, { daily1: true });
}

/** 오늘의 도전: first of the day when it ended. */
export function achDailyWin(st: AchState, at: number): string[] {
  return unlock(st, at, { dailyWin: true });
}

/** A 쉬움 game played (it counts for nothing, and 고행 is out from now on). */
export function achEasy(st: AchState): void {
  st.easy = 1;
}

function unlock(st: AchState, at: number, hit: Record<string, boolean>): string[] {
  const out: string[] = [];
  for (const a of ACHS) {
    if (st.got[a.id]) continue;
    const p = achProgress(a, st);
    if (hit[a.id] || (p && p[0] >= p[1])) {
      st.got[a.id] = at;
      out.push(a.id);
    }
  }
  return out;
}

/** The achievements' view of a recorded co-op game. */
export function achGameOf(g: PlayerGame, mode: CoopMode): AchGame {
  return {
    mode,
    at: g.row.at,
    round: g.row.round,
    won: g.row.won,
    conquered: !!g.row.conquered,
    ms: g.row.ms ?? 0,
    bosses: g.bosses.filter(([, passed]) => passed).map(([r]) => r),
    mates: g.mates.map((m) => m.pub).filter(Boolean),
    line: g.row.line ?? {},
    used: g.used ?? [],
    awk: g.awk.length,
    combos: g.ev?.c ?? [],
    realms: g.ev?.r ?? [],
    merge: g.ev?.m ?? 0,
    ...(g.duel ? { duelW: g.duel.w, duel1v1: g.duel.o > 0, items: g.duel.g, itemSeen: g.duel.s } : {}),
    ...(g.ev?.y?.length ? { myth: g.ev.y, mythN: g.ev.yn ?? g.ev.y.length } : {}),
    ...(mode === 5 && g.aug ? { aug: g.aug } : {}),
  };
}

// ---------------------------------------------------------------- 칭호

/** Seasonal titles: held while ranked in the current season (they go when it ends). `s:<kind>:<mode>`. A first place
 *  (`red`) shows in red, apart from every other title. */
export type SeasonTitle = 'time1' | 'time10' | 'round1' | 'vs1' | 'avg1' | 'clear1';
export const SEASON_TITLES: { id: string; kind: SeasonTitle; mode?: CoopMode; name: string; red?: true }[] = [
  ...([1, 2, 4] as const).flatMap((m) => [
    { id: `s:time1:${m}`, kind: 'time1' as const, mode: m, name: '정복왕', red: true as const },
    { id: `s:time10:${m}`, kind: 'time10' as const, mode: m, name: '정복 TOP 10' },
    { id: `s:round1:${m}`, kind: 'round1' as const, mode: m, name: '최고 라운드 1위', red: true as const },
    { id: `s:avg1:${m}`, kind: 'avg1' as const, mode: m, name: '평균 피해량 1위', red: true as const },
    { id: `s:clear1:${m}`, kind: 'clear1' as const, mode: m, name: '클리어 횟수 1위', red: true as const },
  ]),
  { id: 's:vs1', kind: 'vs1', name: '경쟁왕', red: true },
];
/** A first-place title (red): a seasonal 1위 or 오늘의 패자. */
export const isRedTitle = (id: string | undefined): boolean =>
  !!id && (id.startsWith('a:') ? !!ACH_BY_ID[id.slice(2)]?.red : !!SEASON_TITLES.find((x) => x.id === id)?.red);
export const isSeasonTitle = (id: string) => id.startsWith('s:');

/** Who holds each seasonal title now (title id -> pubs), from the current season's rankings (rows already in order,
 *  hidden players left out). */
export function seasonHolders(
  time: Partial<Record<CoopMode, { pub: string }[]>>,
  round: Partial<Record<CoopMode, { pub: string }[]>>,
  vsWins: { pub: string; v: number }[],
  avg: Partial<Record<CoopMode, { pub: string }[]>> = {},
  clears: Partial<Record<CoopMode, { pub: string }[]>> = {},
): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const m of [1, 2, 4] as const) {
    const t = time[m] ?? [];
    out.set(`s:time1:${m}`, new Set(t.slice(0, 1).map((r) => r.pub)));
    out.set(`s:time10:${m}`, new Set(t.slice(0, 10).map((r) => r.pub)));
    out.set(`s:round1:${m}`, new Set((round[m] ?? []).slice(0, 1).map((r) => r.pub)));
    out.set(`s:avg1:${m}`, new Set((avg[m] ?? []).slice(0, 1).map((r) => r.pub)));
    out.set(`s:clear1:${m}`, new Set((clears[m] ?? []).slice(0, 1).map((r) => r.pub)));
  }
  out.set('s:vs1', new Set(vsWins.filter((r) => r.v > 0).slice(0, 1).map((r) => r.pub)));
  return out;
}

/** The titles a player may show: from their achievements, and the seasonal ones they hold now. */
export function titlesOf(st: AchState | null | undefined, pub: string, holders: Map<string, Set<string>>): string[] {
  const out = ACHS.filter((a) => a.title && st?.got[a.id]).map((a) => `a:${a.id}`);
  for (const [id, set] of holders) if (set.has(pub)) out.push(id);
  return out;
}

/** May this title be shown by this player now? */
export const titleValid = (id: string, st: AchState | null | undefined, pub: string, holders: Map<string, Set<string>>) => !!id && titlesOf(st, pub, holders).includes(id);
