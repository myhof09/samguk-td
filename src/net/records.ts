// Personal records without sign-up (pure; used by the room / lobby Durable Objects, tested in Node).
// At a game's end the host's client sends a summary of the deterministic state (team damage, kills, draws,
// first ancient). Every player seated from round 1 who reached RECORDS.minRounds+ rounds gets one row; the
// Lobby DO folds it into that player's profile (one storage key per player, one write per game) and into the
// small hall-of-fame key. Nothing is written during a game.

import { BALANCE } from '../../config/balance';
import { BOSS_ROUNDS } from '../../config/bosses';
import { CHAMPIONS, DUEL } from '../../config/duel';
import { MYTH_IDS } from '../../config/mythic';
import { INF } from '../../config/infinite';
import { ITEM_BY_ID, ITEMS } from '../../config/items';
import { NET } from './protocol';
import { getDef, TPS, type TeamDamage, type TeamStats } from '../sim';
import { dailyPlausibleRound } from './daily';
import type { AugSummary } from '../sim/aug/summary';

export const RECORDS = {
  minRounds: 1, // rounds played (seated) for a game to count: every game counts from round 1 (a quit game records the round reached)
  rankMinGames: 10, // recorded games before a player shows in the 평균 피해량 ranking (최고 라운드 / 클리어: from the first game)
  duelMin: 10, // duels fought (declined ones not) before a player shows in the 1인 일기토 승률 ranking
  joinBy: 1, // seated by this round (the game's start): later joiners play, but the game is not recorded for them
  last: 10, // games kept in a profile
  mates: 10, // other players kept in a profile (the opponents: one player per team)
  hof: 10, // rows per ranking (shown)
  hofKeep: 20, // rows kept per ranking: a hidden player's row leaves no gap in the 10 shown
  candidateRank: 100, // 1인: a game of a player ranked this high (any tab) keeps its input log for the offline check
  mains: 60, // generals kept in a profile's 궁합 map (`mains`)
  matchMin: 3, // games with a general before it can be the 궁합 장수
  rankAll: 3000, // values kept per ranking for "my rank" outside the top 10
};

/** What the host's client reports at the end (deterministic state, same on every client). */
export interface GameSummary {
  round: number;
  won: boolean; // CLEAR: round 90 survived (BALANCE.rounds.recordClearRound; before 2026-11-01: round 60)
  cq?: number; // 무한도전: the input clock when round 110 was cleared (the room's 정복 시간 check)
  conquered?: boolean; // 완전 정복: round 110 (염라대왕) won (무한도전 from 2026-11-19: the game goes on) (before 2026-11-14: round 100; before 2026-11-01: 90; before 2026-10-30: 80)
  chiyou?: boolean; // 치우천왕 격파: 치우천왕 (round 100) killed (from 2026-11-14)
  wukong?: boolean; // 손오공 격파: 손오공 (round 90) killed
  qin?: boolean; // 진시황 격파: 진시황 (round 80) killed
  mongol?: boolean; // 몽고 격퇴: 징기스칸 (round 70) killed
  easy?: boolean; // 난이도 쉬움 (1인: the client's own game; a room records by its own setting)
  kills: number[];
  dmg: TeamDamage;
  stats: TeamStats;
  field?: string[][]; // per team: the generals (def keys) on the field at the end
  vs?: { winner: number }; // 2인 경쟁: the winning team (-1 = 무승부), sent when the first castle fell
  awk?: string[][]; // 무기 각성: per team, the generals (names) awakened this game (from 2026-10-30)
  line?: Record<string, number>[]; // per team: the generals on the field at the end, def key -> how many (from 2026-11-02)
  rt?: number; // the last round's ticks so far (dmg.hist / dmg.len hold the finished rounds)
  up?: number[][]; // per team: the three upgrade lines' levels at the end
  ev?: GameEvents[]; // per team: what turned on in the game (업적; from 2026-11-02)
  aug?: AugSummary; // 증강 개인 (2026-12-06): the 업적 facts, a pure function of the state (src/sim/aug/summary.ts)
  duel?: { n: number; w: number; d: number; f: number; m?: string[]; b?: string[]; o?: number; s?: string[]; g?: string[] }; // 1인 일기토 (2026-11-17): fought, won, declined, frames spent in duels (not in 정복 시간), champions met / beaten (ids), 1v1 duels won, items seen / got (ids)
}

/** 일기토 time left out of a 정복 시간 (ms): its frames at x1 (a duel always runs at x1 = NET.speedBase real time), at most
 *  a whole duel each. */
export function duelMs(sum: Pick<GameSummary, 'duel'> | undefined): number {
  const d = sum?.duel;
  if (!d || !(d.f > 0)) return 0;
  const most = (d.n + d.d) * DUEL_MAX_FRAMES;
  return Math.round((Math.min(d.f, most) * 1000) / (BALANCE.ticksPerSecond * NET.speedBase));
}
/** A duel's frames at most: the placement, the walks there and back and the fight (config/duel.ts), with room to spare. */
export const DUEL_MAX_FRAMES = Math.ceil((DUEL.placeSeconds + 2 * (DUEL.walkMax + 1) + DUEL.fightSeconds + 2) * BALANCE.ticksPerSecond);

/** What turned on for a team in a game (업적): 조합 ids (BALANCE.combos and the named sets), 진영 통일 kingdoms, the round of
 *  the first 합성 (0 = none). */
export interface GameEvents {
  c: string[];
  r: string[];
  m: number;
  y?: string[]; // 신화 made this game (general ids, each once; 2026-11-19): 업적 / the 신화 도감
  yn?: number; // ...how many mythics in all
}

/** A player seated at the end, as the room knows them. */
export interface EndPlayer {
  pub: string; // public profile id (hash of the browser's secret id)
  nick: string;
  seat: number;
  joinRound: number; // round when they sat down (0 = from the start)
  playMs: number; // time seated in this game
}

export interface GameRow {
  at: number; // ms
  round: number; // round reached
  won: boolean;
  conquered?: true; // 완전 정복 (round 110 won; before 2026-11-14: round 100; before 2026-11-01: 90; before 2026-10-30: 80)
  mongol?: true; // 몽고 격퇴 (징기스칸 killed)
  dmg: number; // team damage
  team: number; // 0 = 홍군 (A), 1 = 청군 (B)
  top: string; // team's top general (def key, '' = none)
  awk?: number; // 무기 각성: generals this player awakened in the game (from 2026-10-30)
  ms?: number; // 정복 시간: a room's final-round clear (110; before 2026-11-14: 100), ms from round 1's start to the win (server clock; from 2026-11-02)
  line?: Record<string, number>; // the team's generals on the field at the end: name (no 'g:') -> how many (from 2026-11-02)
}

/** 게임 상세 (one per recorded game of a player, stored apart from the profile under detKey, written in the same
 *  storage call; immutable): the end-of-game screen again, compact (~1-2 KB). From 2026-11-02. */
export interface GameDetail {
  v: 1;
  nick: string;
  mode: CoopMode;
  easy?: 1;
  at: number; // = the game row's `at`
  round: number;
  res: 'conq' | 'clear' | 'lose'; // 완전 정복 / 클리어 / 패배 (a quit game: 패배 at the round reached)
  ms: number; // time seated
  ti?: string; // the player's title when it was recorded (업적)
  team: number;
  tot: number; // team damage
  sol: number; // the soldiers' damage together
  g: string; // generals, the most damage first: "name,copies at the end,damage (base 36),field seconds (base 36)" joined by ';'
  rd: string; // each round's team damage in thousands (base 36), joined by ','
  rl: string; // each round's length in seconds (base 36), joined by ','
  up?: number[]; // the upgrade lines' levels at the end
  awk?: number; // generals awakened
  dly?: string; // 오늘의 도전 game: its day (until that day ends only its player sees this detail)
  kl?: number; // the team's kills (from 2026-12-11; 증강 개인's MVP card)
  ag?: { gen: string; c: string[]; up?: number[] }; // 증강 개인 (from 2026-12-08): the archer general, the cards picked (ids, in order), 장수 강화 levels
}
export const DETAIL = { keep: 100, gens: 30, augCards: 150 }; // details kept per player (+ the games a ranking points at); generals per detail; cards per 증강 개인 detail
export const detKey = (season: number, pub: string, at: number) => `gd${season}:${pub}:${at}`;

export interface Profile {
  pub: string;
  nick: string;
  games: number;
  clears: number;
  conquests?: number; // 완전 정복 (round 80 won; before 2026-10-29: round 70); not a ranking
  mongols?: number; // 몽고 격퇴 (징기스칸 killed); not a ranking
  bestRound: number;
  bestRoundAt: number; // ms when the best round was first reached (ranking ties: earlier first)
  bestDmg: number;
  dmgSum: number;
  roundSum: number;
  playMs: number;
  kills: number; // team kills while seated
  draws: number; // team draws while seated
  ancSum: number; // first-ancient rounds (games that had one)
  ancN: number;
  side: number[]; // games as 홍군 / 청군 (4인용 record: also 황군 / 녹군)
  cat: Record<string, number>; // team damage by category
  gens: Record<string, [number, number]>; // team's top-3 generals: games, clears
  lossAt: Record<string, number>; // losses by round reached
  boss: Record<string, [number, number]>; // boss round: reached, passed
  mates: Record<string, [string, number, number]>; // other player's pub: nick, games together, clears in them
  mains?: Record<string, [number, number]>; // general on the field at the end: games, sum of those games' team damage (all modes, top-level profile only; from 2026-10-29)
  last: GameRow[];
  four?: Profile; // 4인용 games: the same record, kept apart (its own rankings)
  one?: Profile; // 1인 games (played on the player's own device, one record sent at the end): kept apart too (its own rankings)
  aug?: Profile; // 증강 개인 games (CoopMode 5): kept apart (its own rankings), never mixed with 개인
  hex?: Profile; // 축성 games (1인 on the hex field, a room game recorded at its end): kept apart too (its own rankings)
  vs?: [number, number, number]; // 2인 경쟁: wins, losses, draws (never in the co-op numbers above; top-level profile only)
  easy?: Profile; // 난이도 쉬움 games of this mode (2인 / 4인 / 1인 part each): the same record, kept apart, never ranked
  vsEasy?: [number, number, number]; // 2인 경쟁 on 쉬움: wins, losses, draws (never ranked; top-level profile only)
  awk?: Record<string, number>; // 무기 각성: general name -> games it awakened in (the 장수 도감 unlocks its weapon art)
  bestClearMs?: number; // 정복 시간 (100R, 2026-11-02 .. 11-13): the fastest timed round-100 clear (ms, server clock); kept as it was, no longer ranked
  bestClearAt?: number; // when that clear was (ties: earlier first)
  best110Ms?: number; // 정복 시간 (110R, from 2026-11-14): the fastest timed round-110 clear (ms, server clock)
  best110At?: number; // when that clear was (ties: earlier first)
  hide?: { why: string; at: number }; // 기록 검증: left out of every ranking of this mode (the data stays; admin / a failed check)
  tokT?: number; // 1인: the issue time of the last game token used (a token is good for one game: only newer ones count)
  dets?: number[]; // 게임 상세 kept (the games' `at`, newest first; top-level profile only)
  duel?: [number, number]; // 1인 일기토 (its part): duels fought (declined ones not), won; the 일기토 승률 ranking from RECORDS.duelMin
  champ?: Record<string, number>; // 일기토 도감 (1인 part): champion id -> 1 met, 2 beaten
}

export interface HofRow {
  pub: string;
  nick: string;
  v: number; // average team damage / best round / clears
  n: number; // games played (avg, clears) / when the round was reached (round)
  ti?: string; // the player's title (업적; added when sent, never stored)
}

/** 명예의 전당: three top-10 rankings in one key. */
export interface Hof {
  avg: HofRow[]; // 평균 피해량 (1+ recorded game)
  round: HofRow[]; // 최고 도달 라운드 (ties: reached first)
  clears: HofRow[]; // 클리어 횟수 (ties: higher clear rate)
  duel?: HofRow[]; // 일기토 승률 (1인; v = wins per mille, n = duels; RECORDS.duelMin duels; ties: more duels)
  all?: RankAll; // every player's ranking value, for "my rank" (server side; not sent with /hof)
  rule?: number; // RANK_RULE the rows and lists were built under (another: rebuilt from the profiles)
}
/** 2: 평균 피해량 needs RECORDS.rankMinGames games, 최고 라운드 / 클리어 count from the first (2026-11-01); 1 (absent): all three needed them. */
export const RANK_RULE = 3; // 3: 20 rows kept, hidden players (Profile.hide) left out (2026-11-02)

/** The rankings of a mode rebuilt from every profile of a season (a new rule). */
export function rebuildHof(profiles: Iterable<Profile>, mode: CoopMode): Hof {
  const h: Hof = { ...emptyHof(), rule: RANK_RULE };
  const list = [...profiles];
  for (const p of list) {
    const pr = subProfile(p, mode);
    if (pr?.games) updateHof(h, { ...pr, pub: p.pub, nick: p.nick });
  }
  h.all = buildRankAll(list, mode);
  return h;
}

/** Every player's value per ranking, highest first (RECORDS.rankAll at most): a rank is 1 + the values above it. */
export interface RankAll {
  avg: number[];
  round: number[];
  clears: number[];
}
export type RankName = keyof RankAll;
const RANKS: RankName[] = ['avg', 'round', 'clears'];

/** A profile's sort value in each ranking (clears: the clear rate breaks ties; 0 clears = not in that ranking). */
export function rankValues(pr: Profile | undefined): RankAll | null {
  if (!pr?.games) return null;
  // 평균 피해량: from RECORDS.rankMinGames games; 최고 라운드 and 클리어 from the first game
  return { avg: pr.games >= RECORDS.rankMinGames ? [Math.round(pr.dmgSum / pr.games)] : [], round: [pr.bestRound], clears: pr.clears ? [pr.clears * 1000 + Math.floor((pr.clears / pr.games) * 999)] : [] };
}

/** Replace one player's values (old -> new) in the sorted lists. */
export function moveRank(all: RankAll, from: RankAll | null, to: RankAll | null): RankAll {
  for (const k of RANKS) {
    const list = all[k];
    for (const v of from?.[k] ?? []) {
      const i = list.indexOf(v);
      if (i >= 0) list.splice(i, 1);
    }
    for (const v of to?.[k] ?? []) {
      let i = list.findIndex((x) => x < v);
      if (i < 0) i = list.length;
      list.splice(i, 0, v);
    }
    if (list.length > RECORDS.rankAll) list.length = RECORDS.rankAll;
  }
  return all;
}

/** The co-op record kinds, each with its own profile part and rankings: 1인, 2인 (the profile itself), 3 = 축성, 4인. */
export type CoopMode = 1 | 2 | 3 | 4 | 5; // 5: 증강 개인
/** The part of a profile that holds a mode's record. */
export const subProfile = (pr: Profile | undefined, mode: CoopMode): Profile | undefined => (mode === 4 ? pr?.four : mode === 1 ? pr?.one : mode === 3 ? pr?.hex : mode === 5 ? pr?.aug : pr);
/** A mode's own part of a profile, made when missing (4인 / 1인 / 축성; 2인 = the profile itself). */
function partOf(pr: Profile, mode: CoopMode, pub: string, nick: string): Profile {
  if (mode === 4) return (pr.four ??= emptyProfile(pub, nick));
  if (mode === 1) return (pr.one ??= emptyProfile(pub, nick));
  if (mode === 3) return (pr.hex ??= emptyProfile(pub, nick));
  if (mode === 5) return (pr.aug ??= emptyProfile(pub, nick));
  return pr;
}

/** The lists built from every profile (once, for a ranking key that has none yet). */
export function buildRankAll(profiles: Iterable<Profile>, mode: CoopMode | boolean): RankAll {
  const m: CoopMode = mode === true ? 4 : mode === false ? 2 : mode;
  const all: RankAll = { avg: [], round: [], clears: [] };
  for (const p of profiles) {
    const sub = subProfile(p, m);
    const v = sub?.hide ? null : rankValues(sub);
    if (v) for (const k of RANKS) all[k].push(...v[k]);
  }
  for (const k of RANKS) all[k] = all[k].sort((a, b) => b - a).slice(0, RECORDS.rankAll);
  return all;
}

export interface MyRank {
  v: number; // the value shown (average damage / best round / clears)
  n: number; // games (avg, clears) / when the round was reached (round)
  rank: number; // 0 = not ranked (no clear yet)
}
export type MyRanks = Record<RankName, MyRank>;

/** A player's own row in each ranking (the line under each column). */
export function myRanks(all: RankAll | undefined, pr: Profile | undefined): MyRanks | null {
  if (!pr?.games) return null;
  const v = rankValues(pr)!; // (a profile with games has values)
  const rank = (k: RankName) => (v[k].length ? 1 + (all?.[k] ?? []).filter((x) => x > v[k][0]).length : 0);
  return {
    avg: { v: Math.round(pr.dmgSum / pr.games), n: pr.games, rank: rank('avg') }, // (rank 0 under RECORDS.rankMinGames games)
    round: { v: pr.bestRound, n: pr.bestRoundAt, rank: rank('round') },
    clears: { v: pr.clears, n: pr.games, rank: rank('clears') },
  };
}

export const emptyHof = (): Hof => ({ avg: [], round: [], clears: [] });

export const teamOfSeat = (seat: number): number => seat - 1; // one player per team (2인용 2, 4인용 4)

/** What must match between clients for a record to count: the deterministic part of the summary. */
export function summaryKey(s: GameSummary): string {
  return JSON.stringify({ kills: s.kills, dmg: s.dmg, stats: s.stats, field: s.field, vs: s.vs, awk: s.awk, line: s.line, ev: s.ev, aug: s.aug });
}

/**
 * A summary from a client: plausible numbers only (it decides nothing in the game, it only feeds the records).
 * One value per team: `teams` = 2 (2인용) or 4 (4인용); `round` < 0 skips the round check.
 */
/** 1인 left mid-game (나가기, a dropped connection): the player's last summary is the record, and what they had reached
 *  stays theirs - a CLEAR (round 90 survived) and, once the room saw round 111 begin, the 완전 정복 (무한도전: leaving is
 *  how most games past 110 end; before 2026-12-04 both were dropped, so those clears never reached the rankings). The
 *  정복 시간 check (Room.endGame) still decides whether the conquest counts. */
export function leftSoloSummary(last: GameSummary, conqSeen: boolean): GameSummary {
  const { conquered: _c, ...rest } = last;
  return { ...rest, won: last.round > BALANCE.rounds.recordClearRound, ...(conqSeen && last.conquered ? { conquered: true } : {}) };
}

export function validSummary(x: unknown, round: number, teams: number): GameSummary | null {
  const s = x as GameSummary | undefined;
  const perTeam = (v: unknown) => Array.isArray(v) && v.length === teams && v.every((n) => Number.isFinite(n) && n >= 0);
  if (!s || typeof s !== 'object' || !perTeam(s.kills) || !s.dmg || !perTeam(s.dmg.total) || !s.stats || !perTeam(s.stats.draws)) return null;
  const keys = (v: unknown) => Array.isArray(v) && v.length <= 40 && v.every((k) => typeof k === 'string' && k.length <= 40);
  if (s.field !== undefined && !(Array.isArray(s.field) && s.field.length === teams && s.field.every(keys))) return null;
  if (s.vs !== undefined && !(s.vs && typeof s.vs === 'object' && [-1, 0, 1].includes(s.vs.winner))) return null;
  if (s.awk !== undefined && !(Array.isArray(s.awk) && s.awk.length === teams && s.awk.every(keys))) return null;
  const counts = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 60 && Object.entries(v).every(([k, n]) => k.length <= 40 && Number.isInteger(n) && n >= 1 && n <= 99);
  if (s.dmg.field !== undefined && !(Array.isArray(s.dmg.field) && s.dmg.field.length === teams && s.dmg.field.every((v) => !!v && typeof v === 'object' && Object.keys(v).length <= 120 && Object.values(v).every((n) => Number.isInteger(n) && n >= 0)))) return null;
  const nums = (v: unknown, max: number) => Array.isArray(v) && v.length <= max && v.every((n) => Number.isFinite(n) && n >= 0);
  if (s.dmg.hist !== undefined && !(Array.isArray(s.dmg.hist) && s.dmg.hist.length === teams && s.dmg.hist.every((h) => nums(h, INF.max)))) return null;
  if (s.dmg.len !== undefined && !nums(s.dmg.len, INF.max)) return null;
  if (s.cq !== undefined && !(Number.isInteger(s.cq) && s.cq >= 0)) return null;
  if (s.rt !== undefined && !(Number.isInteger(s.rt) && s.rt >= 0)) return null;
  if (s.up !== undefined && !(Array.isArray(s.up) && s.up.length === teams && s.up.every((u) => nums(u, 3)))) return null;
  if (s.line !== undefined && !(Array.isArray(s.line) && s.line.length === teams && s.line.every(counts))) return null;
  const evOk = (e: unknown) => {
    const x = e as GameEvents | undefined;
    const myth = !!x && (x.y === undefined || (keys(x.y) && x.y.length <= MYTH_IDS.length && x.y.every((k) => (MYTH_IDS as readonly string[]).includes(k)))) && (x.yn === undefined || (Number.isInteger(x.yn) && x.yn >= 0 && x.yn <= 40));
    return !!x && typeof x === 'object' && keys(x.c) && keys(x.r) && Number.isInteger(x.m) && x.m >= 0 && x.m <= INF.max && myth;
  };
  if (s.ev !== undefined && !(Array.isArray(s.ev) && s.ev.length === teams && s.ev.every(evOk))) return null;
  // 일기토: counts that fit a game (a duel at most every other round), champions by id
  const champIds = (v: unknown) => v === undefined || (Array.isArray(v) && v.length <= CHAMPIONS.length && v.every((k) => typeof k === 'string' && CHAMPIONS.some((c) => c.id === k)));
  const int = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  const itemIds = (v: unknown) => v === undefined || (Array.isArray(v) && v.length <= ITEMS.length && v.every((k) => typeof k === 'string' && !!ITEM_BY_ID[k]));
  if (s.duel !== undefined && !(s.duel && typeof s.duel === 'object' && int(s.duel.n, 60) && int(s.duel.w, s.duel.n) && int(s.duel.d, 60) && int(s.duel.f, 10_000_000) && champIds(s.duel.m) && champIds(s.duel.b) && (s.duel.o === undefined || int(s.duel.o, s.duel.w)) && itemIds(s.duel.s) && itemIds(s.duel.g))) return null;
  if (s.aug !== undefined && !validAug(s.aug)) return null;
  if (round >= 0 && Math.abs((s.round | 0) - round) > 1) return null;
  if (JSON.stringify(s).length > 40_000) return null;
  return s;
}

/** 증강 개인's summary part: plausible shape and sizes only (src/sim/aug/summary.ts). */
function validAug(a: AugSummary): boolean {
  const int = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  const ids = (v: unknown, n: number, len: number) => Array.isArray(v) && v.length <= n && v.every((k) => typeof k === 'string' && k.length <= len);
  return !!a && typeof a === 'object' && typeof a.gen === 'string' && a.gen.length <= 12 && ids(a.cards, 600, 8) && int(a.rr, 99) && int(a.hurt, INF.max) && int(a.quests, 99) && Number.isFinite(a.hit) && a.hit >= 0 && ids(a.syn3, 4, 8) && ids(a.combos, 60, 24) && (a.up === undefined || (Array.isArray(a.up) && a.up.length <= 4 && a.up.every((v) => int(v, 99))));
}

/**
 * Anti-cheat: the summary to record, or null. With 2+ seated clients at the end, at least 2 of them must report
 * the same summary; a lone seated client (solo) counts by itself.
 */
export function agreedSummary(reports: GameSummary[], seatedOnline: number): GameSummary | null {
  if (seatedOnline <= 1) return reports[0] ?? null;
  const count = new Map<string, number>();
  for (const r of reports) {
    const k = summaryKey(r);
    const n = (count.get(k) ?? 0) + 1;
    count.set(k, n);
    if (n >= 2) return r;
  }
  return null;
}

/** Rounds a player was seated: from the round they sat down to the round reached. */
export function roundsPlayed(p: EndPlayer, round: number): number {
  return round - p.joinRound;
}

/** Recorded: seated from the start (round 1 at the latest) and still seated at the end, and round 1 reached. */
export function eligible(p: EndPlayer, round: number): boolean {
  return p.joinRound <= RECORDS.joinBy && roundsPlayed(p, round) >= RECORDS.minRounds;
}

/** A unit def, or undefined for a key this build does not know (a summary from another version). */
function knownDef(k: string) {
  try {
    return getDef(k);
  } catch {
    return undefined;
  }
}

/** Generals of a team by damage, highest first. */
export function topGenerals(byDef: Record<string, number>, n: number): string[] {
  return Object.entries(byDef)
    .filter(([k]) => k.startsWith('g:'))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([k]) => k);
}

/** A game row's end lineup: known generals only, keyed by name ({} / none: nothing). */
function lineOf(v: Record<string, number> | undefined): { line?: Record<string, number> } {
  const line: Record<string, number> = {};
  for (const [k, n] of Object.entries(v ?? {})) if (k.startsWith('g:') && knownDef(k)) line[k.slice(2)] = n;
  return Object.keys(line).length ? { line } : {};
}

/** A team's game details (mode / easy / nick / at are set when it is recorded). Generals: the ones that dealt damage
 *  or stood on the field (DETAIL.gens at most, the end lineup always kept). */
export function detailOf(sum: GameSummary, t: number, p: EndPlayer): GameDetail {
  const byDef = sum.dmg.byDef[t] ?? {};
  const field = sum.dmg.field?.[t] ?? {};
  const line = sum.line?.[t] ?? {};
  const b36 = (n: number) => Math.max(0, Math.round(n)).toString(36);
  const keys = [...new Set([...Object.keys(byDef), ...Object.keys(field), ...Object.keys(line)])].filter((k) => k.startsWith('g:') && knownDef(k));
  keys.sort((a, b) => (byDef[b] ?? 0) - (byDef[a] ?? 0) || a.localeCompare(b));
  const kept = [...keys.slice(0, DETAIL.gens), ...keys.slice(DETAIL.gens).filter((k) => line[k])];
  let sol = 0;
  for (const [k, v] of Object.entries(byDef)) if (!k.startsWith('g:')) sol += v;
  const rounds = [...(sum.dmg.hist?.[t] ?? []), sum.dmg.round[t] ?? 0];
  const lens = [...(sum.dmg.len ?? []), sum.rt ?? 0];
  return {
    v: 1,
    nick: p.nick,
    mode: 2,
    at: 0,
    round: sum.round,
    res: sum.conquered ? 'conq' : sum.won ? 'clear' : 'lose',
    ms: Math.round(p.playMs),
    team: t,
    tot: Math.round(sum.dmg.total[t] ?? 0),
    sol: Math.round(sol),
    g: kept.map((k) => `${k.slice(2)},${line[k] ?? 0},${b36(byDef[k] ?? 0)},${b36((field[k] ?? 0) / TPS)}`).join(';'),
    rd: rounds.map((d) => b36(d / 1000)).join(','),
    rl: lens.map((n) => b36(n / TPS)).join(','),
    ...(sum.up?.[t] ? { up: sum.up[t].slice(0, 3) } : {}),
    ...(sum.awk?.[t]?.length ? { awk: sum.awk[t].length } : {}),
    ...(sum.kills?.[t] ? { kl: Math.round(sum.kills[t]) } : {}),
    ...(sum.aug && t === 0 && sum.kills.length === 1 ? { ag: { gen: sum.aug.gen, c: sum.aug.cards.slice(0, DETAIL.augCards), ...(sum.aug.up ? { up: sum.aug.up } : {}) } } : {}),
  };
}

/** A detail's generals back: name, copies at the end, damage, field seconds. */
export function detailGens(d: GameDetail): { name: string; n: number; dmg: number; sec: number }[] {
  return d.g
    ? d.g.split(';').map((x) => {
        const [name, n, dmg, sec] = x.split(',');
        return { name, n: Number(n) || 0, dmg: parseInt(dmg, 36) || 0, sec: parseInt(sec, 36) || 0 };
      })
    : [];
}

/** One recorded game of one player: the row plus what folds into the profile. */
export interface PlayerGame {
  p: EndPlayer;
  row: GameRow;
  cat: Record<string, number>;
  top3: string[];
  field: string[]; // the team's generals on the field at the end (궁합)
  kills: number;
  game?: { kills: number; dmg: number }; // the whole game's, every team's (backedGame)
  draws: number;
  firstAncient: number; // 0 = none
  bosses: [number, boolean][]; // boss rounds seated through: round, passed
  mates: { pub: string; nick: string }[];
  awk: string[]; // 무기 각성: this player's generals awakened in the game (names)
  tok?: number; // 1인: the issue time of the game token it was played with (kept as Profile.tokT)
  det?: GameDetail; // 게임 상세 (a client from 2026-11-02 on)
  used?: string[]; // 업적 (도감): the generals that played (dealt damage or stood on the field), names (def keys without 'g:')
  ev?: GameEvents; // 업적: what turned on for this team
  aug?: AugSummary; // 증강 개인: the summary's aug part (업적)
  duel?: { n: number; w: number; m: string[]; b: string[]; o: number; s: string[]; g: string[] }; // 1인 일기토: fought, won, champions met / beaten, 1v1 won, items seen / got
}

/** The rows to record for a finished game (eligible players only). */
export function gameRecords(sum: GameSummary, players: EndPlayer[], at: number): PlayerGame[] {
  const out: PlayerGame[] = [];
  for (const p of players) {
    if (!eligible(p, sum.round)) continue;
    const t = Math.min(teamOfSeat(p.seat), sum.dmg.total.length - 1); // (a 2-player game has teams 0-1 only)
    const byDef = sum.dmg.byDef[t];
    const cat: Record<string, number> = {};
    for (const [k, v] of Object.entries(byDef)) {
      const c = getDef(k)?.category;
      if (c) cat[c] = (cat[c] ?? 0) + v;
    }
    const at0 = (arr: number[]) => arr[p.joinRound] ?? 0;
    out.push({
      p,
      row: { at, round: sum.round, won: sum.won, ...(sum.conquered ? { conquered: true as const } : {}), ...(sum.mongol ? { mongol: true as const } : {}), dmg: sum.dmg.total[t], team: t, top: topGenerals(byDef, 1)[0] ?? '', ...(sum.awk?.[t]?.length ? { awk: sum.awk[t].length } : {}), ...lineOf(sum.line?.[t]) },
      cat,
      top3: topGenerals(byDef, 3),
      field: [...new Set(sum.field?.[t] ?? [])].filter((k) => k.startsWith('g:') && knownDef(k)).slice(0, 40),
      kills: Math.max(0, sum.kills[t] - at0(sum.stats.killsAt[t])),
      game: { kills: sum.kills.reduce((a, b) => a + b, 0), dmg: sum.dmg.total.reduce((a, b) => a + b, 0) },
      draws: Math.max(0, sum.stats.draws[t] - at0(sum.stats.drawsAt[t])),
      firstAncient: sum.stats.firstAncient[t],
      // passed: a later round was reached, or the game was won at it (60: the CLEAR, 70: 완전 정복)
      // the boss of the last round reached: 110 (염라대왕) = 완전 정복, 100 (치우천왕) = 치우천왕 격파, 90 (손오공) = 손오공 격파, 80 (진시황) = 진시황 격파, 70 (징기스칸) = 몽고
      // 격퇴, 60 = the CLEAR
      bosses: BOSS_ROUNDS.filter((r) => r > p.joinRound && r <= sum.round).map((r) => [r, r < sum.round || (r === BALANCE.rounds.total ? !!sum.conquered : r === BALANCE.yokai.from - 1 ? !!sum.chiyou : r === BALANCE.shanhai.from - 1 ? !!sum.wukong : r === BALANCE.wukong.from - 1 ? !!sum.qin : r === BALANCE.terracotta.from - 1 ? !!sum.mongol : false)] as [number, boolean]), // (lost at that boss)
      mates: players.filter((o) => o !== p).map((o) => ({ pub: o.pub, nick: o.nick })), // one player per team: the other side
      awk: (sum.awk?.[t] ?? []).filter((n) => knownDef(`g:${n}`)).slice(0, 60),
      ...(sum.dmg.hist ? { det: detailOf(sum, t, p) } : {}),
      used: [...new Set([...Object.keys(byDef), ...Object.keys(sum.dmg.field?.[t] ?? {}), ...Object.keys(sum.line?.[t] ?? {})])].filter((k) => k.startsWith('g:') && knownDef(k)).map((k) => k.slice(2)).slice(0, 120),
      ...(sum.ev?.[t] ? { ev: { c: sum.ev[t].c.slice(0, 40), r: sum.ev[t].r.slice(0, 10), m: sum.ev[t].m, ...(sum.ev[t].y?.length ? { y: sum.ev[t].y, yn: sum.ev[t].yn ?? sum.ev[t].y!.length } : {}) } } : {}),
      ...(sum.aug && t === 0 && sum.kills.length === 1 ? { aug: sum.aug } : {}),
      ...(sum.duel && t === 0 && sum.kills.length === 1 && (sum.duel.n || sum.duel.m?.length || sum.duel.s?.length) ? { duel: { n: sum.duel.n, w: sum.duel.w, m: sum.duel.m ?? [], b: sum.duel.b ?? [], o: sum.duel.o ?? 0, s: sum.duel.s ?? [], g: sum.duel.g ?? [] } } : {}),
    });
  }
  return out;
}

/**
 * 1인: a game played on the player's own device, reported once at its end (or when it was left). The same summary
 * as a room's, for one team; only plausible numbers count (it feeds the records and decides nothing in a game).
 * Returns the row to record, or null: implausible, or round 1 never reached (the same rule as every game).
 */
export const SOLO = {
  minMsPerRound: 3000, // a round cannot be played faster than this even at double speed with a perfect defence
  minGapMs: 20_000, // per player: no second record sooner (the server remembers it, in memory)
  maxKills: 2_000_000, // (무한도전: no last round)
};
export function soloGame(sum: unknown, playMs: unknown, who: { pub: string; nick: string }, at: number): PlayerGame | null {
  const s = validSummary(sum, -1, 1);
  const round = s?.round;
  if (!s || typeof round !== 'number' || !Number.isInteger(round) || round < 1 || round > INF.max) return null;
  if (typeof playMs !== 'number' || !Number.isFinite(playMs) || playMs < round * SOLO.minMsPerRound) return null;
  if (s.kills[0] > SOLO.maxKills || !(s.dmg.total[0] <= 1e13 * (round > BALANCE.rounds.total ? 50 * INF.hpStep ** (round - BALANCE.rounds.total) : 1))) return null; // (무한도전: the HP grows x1.1 a round)
  if (s.won && round <= BALANCE.rounds.recordClearRound && !s.conquered) return null; // a CLEAR needs round 90 survived
  if (s.conquered && round < BALANCE.rounds.total) return null; // 완전 정복 is round 110
  if (s.conquered && playMs < minClearMs()) return null; // faster than every wave can spawn at 2x
  return gameRecords(s, [{ pub: who.pub, nick: who.nick, seat: 1, joinRound: 0, playMs: Math.round(playMs) }], at)[0] ?? null;
}

/**
 * 1인 / 2인 / 4인 협동 (쉬움 aside: its enemies are weaker, and it has no rankings): the game as the records see it. A
 * round counts only when the whole game's kills and damage back it (dailyPlausibleRound); a game cut down is no clear,
 * and its bosses past that round were not passed. 다음 웨이브 pressed over and over reaches round 100 with nothing built.
 */
export function backedGame(g: PlayerGame, mode: CoopMode): PlayerGame {
  const round = dailyPlausibleRound(g.row.round, g.game?.kills ?? g.kills, g.game?.dmg ?? g.row.dmg, mode);
  if (round >= g.row.round) return g;
  const { conquered: _c, mongol: _m, ms: _ms, ...row } = g.row;
  return { ...g, row: { ...row, round, won: false }, bosses: g.bosses.filter(([r]) => r < round), ...(g.det ? { det: { ...g.det, round, res: 'lose' as const } } : {}) };
}

/** 증강 개인: a record the offline check verified proved a round (the replay) the profile's best may have been cut below
 *  (the plausibility floor was the 1인 one until 2026-12-08, see dailyPlausibleRound mode 5): raise that mode's bestRound /
 *  bestRoundAt to the claim's. True when it changed (the rankings are then updated by the caller). */
export function raiseVerifiedBest(pr: Profile, mode: CoopMode, round: number, at: number): boolean {
  const sub = mode === 5 ? pr.aug : undefined;
  if (!sub || !(round > sub.bestRound)) return false;
  sub.bestRound = round;
  sub.bestRoundAt = at;
  return true;
}

/** The same verified claim for the game itself: its stored detail (the best-game card) and its row in the profile's `last`
 *  take the claim's round and result when the claim is higher than what a cut stored. True when the profile changed
 *  (`det` is patched in place: the caller writes it when `det.round` moved). Never lowers anything. */
export function raiseVerifiedGame(pr: Profile, det: GameDetail | undefined, claim: { round: number; won: boolean; conquered: boolean }, at: number): boolean {
  if (det && det.at === at && claim.round > det.round) {
    det.round = claim.round;
    det.res = claim.conquered ? 'conq' : claim.won ? 'clear' : 'lose';
  }
  const sub = pr.aug;
  const row = sub?.last.find((r) => r.at === at);
  if (!sub || !row || !(claim.round > row.round)) return false;
  if (!row.won && sub.lossAt[row.round]) sub.lossAt[row.round]--;
  row.round = claim.round;
  row.won = claim.won;
  if (claim.conquered) row.conquered = true;
  if (!claim.won) sub.lossAt[claim.round] = (sub.lossAt[claim.round] ?? 0) + 1;
  return true;
}

export function emptyProfile(pub: string, nick: string): Profile {
  return {
    pub,
    nick,
    games: 0,
    clears: 0,
    bestRound: 0,
    bestRoundAt: 0,
    bestDmg: 0,
    dmgSum: 0,
    roundSum: 0,
    playMs: 0,
    kills: 0,
    draws: 0,
    ancSum: 0,
    ancN: 0,
    side: [0, 0],
    cat: {},
    gens: {},
    lossAt: {},
    boss: {},
    mates: {},
    last: [],
  };
}

/** Fold one game into a profile (returns the same object). */
export function addGame(pr: Profile, g: PlayerGame): Profile {
  const r = g.row;
  pr.nick = g.p.nick;
  pr.games++;
  if (r.won) pr.clears++;
  if (r.conquered) pr.conquests = (pr.conquests ?? 0) + 1;
  if (r.mongol) pr.mongols = (pr.mongols ?? 0) + 1;
  if (r.round > pr.bestRound) {
    pr.bestRound = r.round;
    pr.bestRoundAt = r.at;
  }
  pr.bestDmg = Math.max(pr.bestDmg, r.dmg);
  pr.dmgSum += r.dmg;
  pr.roundSum += r.round;
  pr.playMs += g.p.playMs;
  pr.kills += g.kills;
  pr.draws += g.draws;
  if (g.firstAncient) {
    pr.ancSum += g.firstAncient;
    pr.ancN++;
  }
  pr.side[r.team] = (pr.side[r.team] ?? 0) + 1;
  for (const [c, v] of Object.entries(g.cat)) pr.cat[c] = (pr.cat[c] ?? 0) + v;
  for (const k of g.top3) {
    const v = (pr.gens[k] ??= [0, 0]);
    v[0]++;
    if (r.won) v[1]++;
  }
  if (!r.won) pr.lossAt[r.round] = (pr.lossAt[r.round] ?? 0) + 1;
  for (const [round, passed] of g.bosses) {
    const v = (pr.boss[round] ??= [0, 0]);
    v[0]++;
    if (passed) v[1]++;
  }
  for (const m of g.mates) {
    const v = (pr.mates[m.pub] ??= [m.nick, 0, 0]);
    v[0] = m.nick;
    v[1]++;
    if (r.won) v[2]++;
  }
  const mates = Object.entries(pr.mates);
  if (mates.length > RECORDS.mates) {
    mates.sort((a, b) => b[1][1] - a[1][1]);
    pr.mates = Object.fromEntries(mates.slice(0, RECORDS.mates));
  }
  pr.last = [r, ...pr.last].slice(0, RECORDS.last);
  for (const n of g.awk ?? []) (pr.awk ??= {})[n] = (pr.awk[n] ?? 0) + 1;
  if (g.duel) {
    // 일기토: the duels fought / won (the win-rate ranking), the champions met / beaten (도감)
    if (g.duel.n) pr.duel = [(pr.duel?.[0] ?? 0) + g.duel.n, (pr.duel?.[1] ?? 0) + g.duel.w];
    for (const id of g.duel.m) (pr.champ ??= {})[id] = Math.max(pr.champ[id] ?? 0, 1);
    for (const id of g.duel.b) (pr.champ ??= {})[id] = 2;
  }
  if (r.conquered && r.ms && !(r.ms >= (pr.best110Ms ?? Infinity))) {
    pr.best110Ms = r.ms;
    pr.best110At = r.at;
  }
  return pr;
}

/** 궁합: the game's team damage for each general on the field at the end (all modes; at most RECORDS.mains kept). */
export function addMains(pr: Profile, g: PlayerGame): Profile {
  if (!g.field?.length) return pr;
  const m = (pr.mains ??= {});
  for (const k of g.field) {
    const v = (m[k] ??= [0, 0]);
    v[0]++;
    v[1] += g.row.dmg;
  }
  const list = Object.entries(m);
  if (list.length > RECORDS.mains) {
    const now = new Set(g.field);
    list.sort((a, b) => b[1][0] - a[1][0] || +now.has(b[0]) - +now.has(a[0]) || b[1][1] - a[1][1]);
    pr.mains = Object.fromEntries(list.slice(0, RECORDS.mains));
  }
  return pr;
}

/** 나와 궁합이 좋은 장수: the highest average team damage among generals with RECORDS.matchMin+ games. */
export function bestMatch(pr: Profile): { key: string; games: number; avg: number } | null {
  let best: { key: string; games: number; avg: number } | null = null;
  for (const [key, [games, sum]] of Object.entries(pr.mains ?? {})) {
    if (games < RECORDS.matchMin) continue;
    const avg = sum / games;
    if (!best || avg > best.avg || (avg === best.avg && games > best.games)) best = { key, games, avg };
  }
  return best;
}

/** Games still needed before a 궁합 장수 shows (for the general closest to RECORDS.matchMin). */
export function matchGamesLeft(pr: Profile): number {
  const most = Math.max(0, ...Object.values(pr.mains ?? {}).map((v) => v[0]));
  return Math.max(0, RECORDS.matchMin - most);
}

/** Rankings after a profile changed (one row per player per ranking, top RECORDS.hof each). */
export function updateHof(h: Hof, pr: Profile): Hof {
  h.rule = RANK_RULE;
  if (!pr.games) return h;
  if (pr.hide) {
    // 기록 검증: hidden from this mode's rankings (the row goes; the data stays in the profile)
    for (const k of ['avg', 'round', 'clears', 'duel'] as const) h[k] = (h[k] ?? []).filter((x) => x.pub !== pr.pub);
    return h;
  }
  const put = (list: HofRow[] | undefined, row: HofRow, order: (a: HofRow, b: HofRow) => number) =>
    [...(list ?? []).filter((x) => x.pub !== row.pub), row].sort(order).slice(0, RECORDS.hofKeep);
  const base = { pub: pr.pub, nick: pr.nick };
  // 평균 피해량 from RECORDS.rankMinGames games (fewer: no row; one from before goes); the others from the first game
  if (pr.games >= RECORDS.rankMinGames) h.avg = put(h.avg, { ...base, v: Math.round(pr.dmgSum / Math.max(1, pr.games)), n: pr.games }, (a, b) => b.v - a.v);
  else h.avg = (h.avg ?? []).filter((x) => x.pub !== pr.pub);
  h.round = put(h.round, { ...base, v: pr.bestRound, n: pr.bestRoundAt || Number.MAX_SAFE_INTEGER }, (a, b) => b.v - a.v || a.n - b.n);
  h.clears = put(h.clears, { ...base, v: pr.clears, n: pr.games }, (a, b) => b.v - a.v || b.v / Math.max(1, b.n) - a.v / Math.max(1, a.n));
  // 일기토 승률 (only 1인 has duels): from RECORDS.duelMin duels fought; declined ones never count, a timeout is a loss
  const dv = duelValue(pr);
  if (dv) h.duel = put(h.duel, { ...base, ...dv }, (a, b) => b.v - a.v || b.n - a.n);
  return h;
}

/** A profile's 일기토 승률 row value (wins per mille, duels), or null under RECORDS.duelMin duels. */
export function duelValue(pr: Pick<Profile, 'duel'> | undefined): { v: number; n: number } | null {
  const d = pr?.duel;
  return d && d[0] >= RECORDS.duelMin ? { v: Math.round((d[1] * 1000) / d[0]), n: d[0] } : null;
}

/** 마의 라운드: the round reached most often in a loss ('' when never lost). */
export function nemesisRound(pr: Profile): number {
  return Number(Object.entries(pr.lossAt).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0]?.[0] ?? 0);
}

/** 가장 많이 함께한 상대: most games together (then clears). */
export function bestMate(pr: Profile): { pub: string; nick: string; games: number; clears: number } | null {
  const m = Object.entries(pr.mates).sort((a, b) => b[1][1] - a[1][1] || b[1][2] - a[1][2])[0];
  return m ? { pub: m[0], nick: m[1][0], games: m[1][1], clears: m[1][2] } : null;
}

/** SHA-256 in plain JS: crypto.subtle exists only in secure contexts - the dev server opened from a phone on the Wi-Fi
 *  (http://192.168.x.x) has none; the same digest, so the profile ids match. */
function sha256(bytes: Uint8Array): Uint8Array {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const len = bytes.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[len] = 0x80;
  const bits = len * 8;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, bits >>> 0);
  dv.setUint32(padded.length - 8, Math.floor(bits / 0x100000000));
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + t1) >>> 0, c, b, a, (t1 + t2) >>> 0];
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  H.forEach((x, i) => ov.setUint32(i * 4, x));
  return out;
}

/** Public profile id from the browser's secret id (the secret never leaves the room DO). */
export async function pubId(uid: string): Promise<string> {
  const data = new TextEncoder().encode(`samguk:${uid}`);
  const d = typeof crypto !== 'undefined' && crypto.subtle ? await crypto.subtle.digest('SHA-256', data) : sha256(data).buffer;
  return [...new Uint8Array(d)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Minimal key-value store (Durable Object storage, or a Map in tests). */
export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  putMany?(entries: Record<string, unknown>): Promise<void>; // several keys in one storage call (Durable Object storage)
  del?(keys: string[]): Promise<unknown>;
}

/** The profile and the game's details in one storage call; details past DETAIL.keep removed (not a game a ranking
 *  points at: 최고 라운드 / 정복 시간 of any mode). */
async function putProfile(kv: KV, pk: string, pr: Profile, g: PlayerGame, season: number, mode: CoopMode, easy: boolean) {
  if (!g.det) return kv.put(pk, pr);
  const det: GameDetail = { ...g.det, mode, at: g.row.at, nick: pr.nick, ...(easy ? { easy: 1 as const } : {}) };
  const dk = detKey(season, pr.pub, g.row.at);
  const list = [g.row.at, ...(pr.dets ?? []).filter((a) => a !== g.row.at)];
  const pinned = new Set([pr, pr.one, pr.four, pr.hex, pr.aug].flatMap((p) => [p?.bestRoundAt, p?.bestClearAt]));
  const drop = list.slice(DETAIL.keep).filter((a) => !pinned.has(a));
  pr.dets = list.filter((a) => !drop.includes(a));
  if (kv.putMany) await kv.putMany({ [pk]: pr, [dk]: det });
  else await Promise.all([kv.put(pk, pr), kv.put(dk, det)]);
  if (drop.length && kv.del) await kv.del(drop.map((a) => detKey(season, pr.pub, a)));
}

/**
 * Seasons: records and rankings are per season. Season N (1, 2, ...) keeps profiles under `p<N>:` and its rankings
 * under `hof:<N>`; season 0 is everything from before seasons (`p:` / `hof`, left as they were). Starting a season is
 * one write of SEASON_KEY: the new season simply starts with no keys. Accounts and the name index are not per season.
 */
export const SEASON_KEY = 'season';
export const PAST_SEASONS_KEY = 'seasons'; // PastSeason[]: each ended season's top 3 of every ranking
export interface SeasonInfo {
  no: number;
  startedAt: number;
  prev?: number; // the season before it (지난 시즌, read only); absent = no - 1 (a jump, e.g. the onestore server 0 -> 3, sets it)
}
/** The 지난 시즌 of a current season (-1 = none). */
export const prevSeason = (cur: SeasonInfo): number => (cur.prev ?? cur.no - 1);
export interface PastSeason {
  no: number;
  startedAt: number;
  endedAt: number;
  top: Hof; // the top 3 of each ranking
}
export const PAST_TOP = 3;

export const profileKey = (pub: string, season = 0) => (season > 0 ? `p${season}:${pub}` : `p:${pub}`);
/** Name search (기록지): nickname -> profile id, written when a profile first gets that name (all seasons). */
export const nameKey = (nick: string) => `n:${nick.toLowerCase()}`;
export const hofKey = (season = 0) => (season > 0 ? `hof:${season}` : 'hof');
/** 4인용 rankings (separate from the 2-player ones). */
export const hof4Key = (season = 0) => (season > 0 ? `hof4:${season}` : 'hof4');
/** 1인 rankings (apart from the 2인 / 4인 ones). */
export const hof5Key = (season = 0) => (season > 0 ? `hof5:${season}` : 'hof5'); // 증강 개인
export const hof1Key = (season = 0) => (season > 0 ? `hof1:${season}` : 'hof1');
/** 축성's rankings. */
export const hof3Key = (season = 0) => (season > 0 ? `hof3:${season}` : 'hof3');
export const hofKeyOf = (mode: CoopMode, season = 0) => (mode === 4 ? hof4Key(season) : mode === 1 ? hof1Key(season) : mode === 3 ? hof3Key(season) : mode === 5 ? hof5Key(season) : hofKey(season));
/** 2인 경쟁 rankings (apart from the co-op ones). */
export const hofVsKey = (season = 0) => (season > 0 ? `hofvs:${season}` : 'hofvs');

// ---------------------------------------------------------------- 2인 경쟁

export const VS = {
  rateMin: 10, // games before a player shows in the 승률 ranking
};

/** 경쟁 rankings: 승수 (ties: fewer games) and 승률 (players with VS.rateMin+ games; v = rate in 0.1 %, ties: more games). */
export interface HofVs {
  wins: HofRow[]; // v = wins, n = games
  rate: HofRow[]; // v = win rate x 1000, n = games
  all?: { wins: number[]; rate: number[] }; // every player's values, highest first (my rank outside the top 10)
}
export const emptyHofVs = (): HofVs => ({ wins: [], rate: [] });

export interface VsRow {
  pub: string;
  nick: string;
  res: 0 | 1 | 2; // 0 = 승, 1 = 패, 2 = 무
}

/** The result rows of a 2인 경쟁 game: its players (by seat: team = seat - 1) and the winning team (-1 = 무승부).
 *  A game started by one player alone (the other castle undefended) records nothing: it is practice. */
export function vsResults(winner: number, players: { pub: string; nick: string; seat: number }[]): VsRow[] {
  if (players.length < 2) return [];
  return players.map((p) => ({ pub: p.pub, nick: p.nick, res: winner === -1 ? 2 : teamOfSeat(p.seat) === winner ? 0 : 1 }));
}

const vsGames = (v: [number, number, number]) => v[0] + v[1] + v[2];
/** A player's 경쟁 ranking values (rate only with VS.rateMin+ games). */
export function vsValues(v: [number, number, number] | undefined): { wins: number[]; rate: number[] } | null {
  if (!v || !vsGames(v)) return null;
  const n = vsGames(v);
  return { wins: [v[0]], rate: n >= VS.rateMin ? [Math.round((v[0] / n) * 1000)] : [] };
}

/** My row in each 경쟁 ranking (rank 0 = not in it yet). */
export function myVsRanks(all: HofVs['all'], v: [number, number, number] | undefined): { wins: MyRank; rate: MyRank } | null {
  const val = vsValues(v);
  if (!val || !v) return null;
  const rank = (k: 'wins' | 'rate') => (val[k].length ? 1 + (all?.[k] ?? []).filter((x) => x > val[k][0]).length : 0);
  return { wins: { v: v[0], n: vsGames(v), rank: rank('wins') }, rate: { v: val.rate[0] ?? 0, n: vsGames(v), rank: rank('rate') } };
}

/** The 경쟁 rankings after a player's record changed (one row per player, top RECORDS.hof each). */
export function updateHofVs(h: HofVs, pub: string, nick: string, v: [number, number, number], before: [number, number, number] | undefined): HofVs {
  const n = vsGames(v);
  const put = (list: HofRow[], row: HofRow | null, order: (a: HofRow, b: HofRow) => number) =>
    [...list.filter((x) => x.pub !== pub), ...(row ? [row] : [])].sort(order).slice(0, RECORDS.hof);
  h.wins = put(h.wins ?? [], { pub, nick, v: v[0], n }, (a, b) => b.v - a.v || a.n - b.n);
  h.rate = put(h.rate ?? [], n >= VS.rateMin ? { pub, nick, v: Math.round((v[0] / n) * 1000), n } : null, (a, b) => b.v - a.v || b.n - a.n);
  if (h.all) {
    const from = vsValues(before);
    const to = vsValues(v);
    for (const k of ['wins', 'rate'] as const) {
      const list = h.all[k];
      for (const x of from?.[k] ?? []) {
        const i = list.indexOf(x);
        if (i >= 0) list.splice(i, 1);
      }
      for (const x of to?.[k] ?? []) {
        let i = list.findIndex((y) => y < x);
        if (i < 0) i = list.length;
        list.splice(i, 0, x);
      }
      if (list.length > RECORDS.rankAll) list.length = RECORDS.rankAll;
    }
  }
  return h;
}

/** The lists built from every profile (once, for a 경쟁 ranking key that has none yet). */
export function buildVsAll(profiles: Iterable<Profile>): NonNullable<HofVs['all']> {
  const all = { wins: [] as number[], rate: [] as number[] };
  for (const p of profiles) {
    const v = vsValues(p.vs);
    if (v) ((all.wins.push(...v.wins)), all.rate.push(...v.rate));
  }
  all.wins.sort((a, b) => b - a);
  all.rate.sort((a, b) => b - a);
  return all;
}

/**
 * Fold a 2인 경쟁 result into the store: per player one read + exactly one write of their profile (+ a name-index
 * write for a new name), then one read + one write of the 경쟁 rankings. The co-op numbers are not touched.
 */
export async function recordVs(kv: KV, rows: VsRow[], season = 0, easy = false): Promise<number> {
  if (!rows.length) return 0;
  let writes = 0;
  const key = hofVsKey(season);
  // 쉬움: the players' own 쉬움 counts only (no ranking read or write)
  const hof = easy ? emptyHofVs() : { ...emptyHofVs(), ...((await kv.get<HofVs>(key)) ?? {}) };
  for (const r of rows) {
    const old = await kv.get<Profile>(profileKey(r.pub, season));
    const pr = old ?? emptyProfile(r.pub, r.nick);
    const before = pr.vs ? ([...pr.vs] as [number, number, number]) : undefined;
    pr.nick = r.nick;
    const v = easy ? (pr.vsEasy ??= [0, 0, 0]) : (pr.vs ??= [0, 0, 0]);
    v[r.res]++;
    await kv.put(profileKey(r.pub, season), pr);
    writes++;
    if (old?.nick !== pr.nick) {
      await kv.put(nameKey(pr.nick), pr.pub);
      writes++;
    }
    if (!easy) updateHofVs(hof, pr.pub, pr.nick, v, before);
  }
  if (easy) return writes;
  await kv.put(key, hof);
  return writes + 1;
}
export const HOF_KEY = 'hof';

// ---------------------------------------------------------------- 정복 시간 / 110R 클리어 횟수 (from 2026-11-02; 110R from 2026-11-14)
// The final round's clears (110; 100 from 2026-11-02 to 11-13). The 100R rankings (keys hofc<mode>, the profiles'
// bestClearMs and boss[100]) stay stored as they were; the 110R ones (keys hofx<mode>, best110Ms, boss[110]) start empty.
// The API keeps its names: tab `time` / `c100` (= the final-round clear count).

/** Final-round clears: the anti-cheat floor (every enemy spawned, at the 2x button) and the flag line. 다음 웨이브 stacks
 *  the waves (2026-11-02), so with every round skipped at once the last enemy is out after the longest wave's span. */
export const CLEAR = {
  minTicks: 489, // max over rounds 1-110 of waveSpanTicks + 1: no clear takes fewer sealed ticks after round 1 (test/clearrank checks it)
  maxSpeed: 2.6, // the room clock at 2x (2 x NET.speedBase)
  flagMs: 660_000, // a clear faster than this (11 min: the floor before waves stacked) counts, but is flagged for the admin
  flags: 200, // flagged clears kept
};
/** The fastest a round-100 clear can be (ms from round 1's start): every enemy spawned at 2x. */
export const minClearMs = () => Math.ceil((CLEAR.minTicks / (BALANCE.ticksPerSecond * CLEAR.maxSpeed)) * 1000);

/** A round-100 clear by the room's own numbers (sealed ticks and ms since round 1's start): counted or not, and why
 *  it is flagged (too fast to be possible: not counted; close to the floor: counted, for the admin to look at). */
export function checkClear(ticks: number, ms: number): { ok: boolean; flag?: string } {
  const min = minClearMs();
  if (ticks < CLEAR.minTicks) return { ok: false, flag: `ticks ${ticks} < ${CLEAR.minTicks}` };
  if (ms < min) return { ok: false, flag: `${ms} ms < floor ${min} ms` };
  if (ms < CLEAR.flagMs) return { ok: true, flag: `fast: ${ms} ms (< ${CLEAR.flagMs} ms)` };
  return { ok: true };
}

/** A flagged round-100 clear (the admin's list, FLAGS_KEY; nobody is banned by it). */
export interface ClearFlag {
  at: number;
  mode: CoopMode;
  players: string[]; // nick (pub)
  ms: number;
  ticks: number; // -1 = unknown (1인 on the player's device)
  why: string;
  counted: boolean;
}
export const FLAGS_KEY = 'clearflags';

/** True final-round clears in a mode's record: 염라대왕 (round 110) passed. (Round 110 exists since 2026-11-14; the
 *  100R clears, boss[100], stay in the record and are not in it.) */
export const clearsFinal = (pr: Profile | undefined): number => pr?.boss?.[BALANCE.rounds.total]?.[1] ?? 0;

/** The web's 정복 시간 and 110R 클리어 횟수 rankings of a mode (one key, written only when someone clears round 110). */
export interface HofClear {
  time: HofRow[]; // v = fastest clear (ms), n = when (ties: earlier first)
  c100: HofRow[]; // v = final-round (110R) clears, n = fastest clear ms (ties: faster first; none = last)
  all?: { time: number[]; c100: number[] }; // every player's sort value, higher = better ("my rank")
  rule?: number;
}
export const CLEAR_RULE = 2; // 2: as RANK_RULE 3
// a missing key is a complete, empty ranking (no 110R clear existed before it): never rebuilt from the profiles
export const emptyHofClear = (): HofClear => ({ time: [], c100: [], all: { time: [], c100: [] }, rule: CLEAR_RULE });
export const hofClearKey = (mode: CoopMode, season = 0) => (season > 0 ? `hofx${mode}:${season}` : `hofx${mode}`);
/** The 100R rankings' keys (2026-11-02 .. 11-13): kept as they were (season wipes and 삭제 요청 still reach them). */
export const hofClear100Key = (mode: CoopMode, season = 0) => (season > 0 ? `hofc${mode}:${season}` : `hofc${mode}`);
const NO_TIME = Number.MAX_SAFE_INTEGER;

/** Sort values, higher = better: time = -ms; c100 = clears, then the faster best time (in seconds). */
export function clearValues(pr: Profile | undefined): { time: number[]; c100: number[] } {
  const c = clearsFinal(pr);
  const ms = pr?.best110Ms;
  const sec = Math.min(1e8 - 1, Math.floor((ms ?? NO_TIME) / 1000));
  return { time: ms ? [-ms] : [], c100: c ? [c * 1e8 + (1e8 - 1 - sec)] : [] };
}

function shiftVal(list: number[], from: number[], to: number[]) {
  for (const v of from) {
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
  }
  for (const v of to) {
    let i = list.findIndex((x) => x < v);
    if (i < 0) i = list.length;
    list.splice(i, 0, v);
  }
  if (list.length > RECORDS.rankAll) list.length = RECORDS.rankAll;
}

/** The clear rankings after a mode's record changed (`before`: its values before the game). */
export function updateHofClear(h: HofClear, pr: Profile, pub: string, nick: string, before: ReturnType<typeof clearValues> | null): HofClear {
  h.rule = CLEAR_RULE;
  const put = (list: HofRow[] | undefined, row: HofRow | null, order: (a: HofRow, b: HofRow) => number) =>
    [...(list ?? []).filter((x) => x.pub !== pub), ...(row && !pr.hide ? [row] : [])].sort(order).slice(0, RECORDS.hofKeep);
  const c = clearsFinal(pr);
  h.time = put(h.time, pr.best110Ms ? { pub, nick, v: pr.best110Ms, n: pr.best110At ?? NO_TIME } : null, (a, b) => a.v - b.v || a.n - b.n);
  h.c100 = put(h.c100, c ? { pub, nick, v: c, n: pr.best110Ms ?? NO_TIME } : null, (a, b) => b.v - a.v || a.n - b.n);
  if (h.all) {
    const to = clearValues(pr);
    shiftVal(h.all.time, before?.time ?? [], to.time);
    shiftVal(h.all.c100, before?.c100 ?? [], to.c100);
  }
  return h;
}

/** The clear rankings rebuilt from every profile of a season (once: the key is missing or of an older rule). */
export function rebuildHofClear(profiles: Iterable<Profile>, mode: CoopMode): HofClear {
  const h: HofClear = { ...emptyHofClear(), rule: CLEAR_RULE };
  const all = { time: [] as number[], c100: [] as number[] };
  for (const p of profiles) {
    const pr = subProfile(p, mode);
    if (!pr?.games) continue;
    updateHofClear(h, pr, p.pub, p.nick, null);
    if (pr.hide) continue;
    const v = clearValues(pr);
    all.time.push(...v.time);
    all.c100.push(...v.c100);
  }
  h.all = { time: all.time.sort((a, b) => b - a).slice(0, RECORDS.rankAll), c100: all.c100.sort((a, b) => b - a).slice(0, RECORDS.rankAll) };
  return h;
}

/** My row in each clear ranking (rank 0 = not in it yet). */
export function myClearRanks(all: HofClear['all'], pr: Profile | undefined): { time: MyRank; c100: MyRank } | null {
  if (!pr?.games) return null;
  const v = clearValues(pr);
  const rank = (k: 'time' | 'c100') => (v[k].length ? 1 + (all?.[k] ?? []).filter((x) => x > v[k][0]).length : 0);
  return { time: { v: pr.best110Ms ?? 0, n: pr.best110At ?? 0, rank: rank('time') }, c100: { v: clearsFinal(pr), n: pr.best110Ms ?? 0, rank: rank('c100') } };
}

/** Admin wipe of one season (N >= 1): its profiles and both rankings. Accounts, names and other seasons stay. */
/**
 * 삭제 요청 (the privacy policy): everything the lobby keeps about one player (pub), given its whole store. Their
 * profiles in every season and their name entries go; their rows leave the rankings (also the past seasons' top 3);
 * other players' 함께한 사람 lists drop them. The rank lists' bare numbers stay (no name in them). Pure.
 */
export function forgetPlayer(store: Map<string, unknown>, pub: string): { put: Map<string, unknown>; del: string[] } {
  const put = new Map<string, unknown>();
  const del: string[] = [];
  const dropRows = (o: Record<string, unknown>, fields: string[]) => {
    let changed = false;
    for (const f of fields) {
      const rows = o[f] as HofRow[] | undefined;
      if (rows?.some((r) => r.pub === pub)) ((o[f] = rows.filter((r) => r.pub !== pub)), (changed = true));
    }
    return changed;
  };
  const RANK_FIELDS = ['avg', 'round', 'clears', 'wins', 'rate', 'time', 'c100'];
  for (const [k, v] of store) {
    if (/^p\d*:/.test(k)) {
      if (k.endsWith(`:${pub}`)) {
        del.push(k);
        continue;
      }
      const pr = structuredClone(v) as Profile;
      let changed = false;
      for (const p of [pr, pr.four, pr.one, pr.hex, pr.easy, pr.four?.easy, pr.one?.easy, pr.hex?.easy]) if (p?.mates && pub in p.mates) ((delete p.mates[pub]), (changed = true));
      if (changed) put.set(k, pr);
    } else if (/^gd\d+:/.test(k)) {
      if (k.includes(`:${pub}:`)) del.push(k); // 게임 상세
    } else if (k === `ach:${pub}`) {
      del.push(k); // 업적
    } else if (k === 'titles') {
      const m = { ...(v as Record<string, string>) };
      if (pub in m) (delete m[pub], put.set(k, m));
    } else if (k.startsWith('n:')) {
      if (v === pub) del.push(k);
    } else if (/^hof(4|vs|1|3|c[1234]|x[1234])?(:\d+)?$/.test(k)) {
      const h = structuredClone(v) as Record<string, unknown>;
      if (dropRows(h, RANK_FIELDS)) put.set(k, h);
    } else if (k === PAST_SEASONS_KEY) {
      const past = structuredClone(v) as PastSeason[];
      let changed = false;
      for (const s of past) if (dropRows(s.top as unknown as Record<string, unknown>, RANK_FIELDS)) changed = true;
      if (changed) put.set(k, past);
    }
  }
  return { put, del };
}

export const isSeasonRecordKey = (key: string, season: number) =>
  season > 0 && (key.startsWith(`p${season}:`) || key.startsWith(`gd${season}:`) || key === hofKey(season) || key === hof4Key(season) || key === hof1Key(season) || key === hof3Key(season) || key === hof5Key(season) || key === hofVsKey(season) || ([1, 2, 3, 4, 5] as const).some((m) => key === hofClearKey(m, season) || key === hofClear100Key(m, season)));

/** End a season: its top 3 of each ranking for the 지난 시즌 view (season 0, from before seasons, is not shown). */
export function archiveSeason(cur: SeasonInfo, hof: Hof, now: number): PastSeason | null {
  if (cur.no <= 0) return null;
  return { no: cur.no, startedAt: cur.startedAt, endedAt: now, top: { avg: hof.avg.slice(0, PAST_TOP), round: hof.round.slice(0, PAST_TOP), clears: hof.clears.slice(0, PAST_TOP) } };
}

/**
 * Fold a finished game into the store: per recorded player one read + exactly one write of their profile (+ one
 * name-index write when the profile is new or got a new name), then one read + one write of the hall of fame
 * (only when someone was recorded). Returns the writes.
 */
/** 1인 기록 검증: `cand` collects the players whose game would show in a ranking (rank <= RECORDS.candidateRank in one of
 *  `tabs`, or a round-110 clear): their input logs are kept for the offline check. */
export interface RecordOpts {
  cand?: Set<string>;
  tabs?: RankName[];
}

export async function recordGames(kv: KV, games: PlayerGame[], season = 0, mode: CoopMode = 2, easy = false, opts: RecordOpts = {}): Promise<number> {
  if (!games.length) return 0;
  let writes = 0;
  const key = hofKeyOf(mode, season);
  if (easy) {
    // 난이도 쉬움: into the mode's `easy` part (one profile write each, + a name write when new); no ranking at all
    for (const g of games) {
      const old = await kv.get<Profile>(profileKey(g.p.pub, season));
      const pr = old ?? emptyProfile(g.p.pub, g.p.nick);
      pr.nick = g.p.nick;
      const part = partOf(pr, mode, g.p.pub, g.p.nick);
      part.nick = g.p.nick;
      part.easy = addGame(part.easy ?? emptyProfile(g.p.pub, g.p.nick), g);
      if (g.tok) part.tokT = Math.max(part.tokT ?? 0, g.tok);
      addMains(pr, g);
      await putProfile(kv, profileKey(g.p.pub, season), pr, g, season, mode, true);
      writes++;
      if (old?.nick !== pr.nick) {
        await kv.put(nameKey(pr.nick), pr.pub);
        writes++;
      }
    }
    return writes;
  }
  const hof = { ...emptyHof(), ...((await kv.get<Hof>(key)) ?? {}) };
  // 정복 시간 / 110R 클리어 횟수: read and written only when this game was a round-110 clear
  const cKey = hofClearKey(mode, season);
  const hc = games.some((g) => g.row.conquered) ? { ...emptyHofClear(), ...((await kv.get<HofClear>(cKey)) ?? {}) } : null;
  for (const g of games) {
    const old = await kv.get<Profile>(profileKey(g.p.pub, season));
    const oldNick = old?.nick;
    const before = rankValues(subProfile(old, mode));
    const beforeC = clearValues(subProfile(old, mode));
    // 4인용 / 1인: the game folds into the profile's `four` / `one` record (one profile key per player, still one write)
    const base = old ?? emptyProfile(g.p.pub, g.p.nick);
    let pr: Profile;
    if (mode === 4) {
      base.nick = g.p.nick;
      base.four = addGame(base.four ?? emptyProfile(g.p.pub, g.p.nick), g);
      pr = base;
    } else if (mode === 1) {
      base.nick = g.p.nick;
      base.one = addGame(base.one ?? emptyProfile(g.p.pub, g.p.nick), g);
      if (g.tok) base.one.tokT = Math.max(base.one.tokT ?? 0, g.tok);
      pr = base;
    } else if (mode === 3) {
      base.nick = g.p.nick;
      base.hex = addGame(base.hex ?? emptyProfile(g.p.pub, g.p.nick), g);
      pr = base;
    } else if (mode === 5) {
      base.nick = g.p.nick;
      base.aug = addGame(base.aug ?? emptyProfile(g.p.pub, g.p.nick), g);
      pr = base;
    } else pr = addGame(base, g);
    addMains(pr, g); // 궁합: on the top-level profile for every mode, in the same write
    if (hof.all) moveRank(hof.all, before, rankValues(subProfile(pr, mode)));
    await putProfile(kv, profileKey(g.p.pub, season), pr, g, season, mode, false);
    writes++;
    if (oldNick !== pr.nick) {
      await kv.put(nameKey(pr.nick), pr.pub);
      writes++;
    }
    updateHof(hof, subProfile(pr, mode)!);
    if (hc && g.row.conquered) updateHofClear(hc, subProfile(pr, mode)!, pr.pub, pr.nick, beforeC);
    if (opts.cand && !subProfile(pr, mode)!.hide) {
      const r = myRanks(hof.all, subProfile(pr, mode));
      if (g.row.conquered || (r && (opts.tabs ?? RANKS).some((k) => r[k].rank > 0 && r[k].rank <= RECORDS.candidateRank))) opts.cand.add(pr.pub);
    }
  }
  await kv.put(key, hof);
  if (hc) {
    await kv.put(cKey, hc);
    writes++;
  }
  return writes + 1;
}
