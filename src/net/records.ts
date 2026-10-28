// Personal records without sign-up (pure; used by the room / lobby Durable Objects, tested in Node).
// At a game's end the host's client sends a summary of the deterministic state (team damage, kills, draws,
// first ancient). Every player seated at the end who played RECORDS.minRounds+ rounds gets one row; the
// Lobby DO folds it into that player's profile (one storage key per player, one write per game) and into the
// small hall-of-fame key. Nothing is written during a game.

import { BALANCE } from '../../config/balance';
import { BOSS_ROUNDS } from '../../config/bosses';
import { getDef, type TeamDamage, type TeamStats } from '../sim';

export const RECORDS = {
  minRounds: 10, // rounds played (seated) for a game to count
  joinBy: 1, // seated by this round (the game's start): later joiners play, but the game is not recorded for them
  last: 10, // games kept in a profile
  mates: 10, // other players kept in a profile (the opponents: one player per team)
  hof: 10, // rows per ranking
};

/** What the host's client reports at the end (deterministic state, same on every client). */
export interface GameSummary {
  round: number;
  won: boolean; // CLEAR: round 60 survived (the game may have gone on into the 몽고군 rounds)
  conquered?: boolean; // 완전 정복: round 80 (진시황) won
  mongol?: boolean; // 몽고 격퇴: 징기스칸 (round 70) killed
  kills: number[];
  dmg: TeamDamage;
  stats: TeamStats;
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
  conquered?: true; // 완전 정복 (round 80 won)
  mongol?: true; // 몽고 격퇴 (징기스칸 killed)
  dmg: number; // team damage
  team: number; // 0 = 홍군 (A), 1 = 청군 (B)
  top: string; // team's top general (def key, '' = none)
}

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
  last: GameRow[];
  four?: Profile; // 4인용 games: the same record, kept apart (its own rankings)
}

export interface HofRow {
  pub: string;
  nick: string;
  v: number; // average team damage / best round / clears
  n: number; // games played (avg, clears) / when the round was reached (round)
}

/** 명예의 전당: three top-10 rankings in one key. */
export interface Hof {
  avg: HofRow[]; // 평균 피해량 (1+ recorded game)
  round: HofRow[]; // 최고 도달 라운드 (ties: reached first)
  clears: HofRow[]; // 클리어 횟수 (ties: higher clear rate)
}

export const emptyHof = (): Hof => ({ avg: [], round: [], clears: [] });

export const teamOfSeat = (seat: number): number => seat - 1; // one player per team (2인용 2, 4인용 4)

/** What must match between clients for a record to count: the deterministic part of the summary. */
export function summaryKey(s: GameSummary): string {
  return JSON.stringify({ kills: s.kills, dmg: s.dmg, stats: s.stats });
}

/**
 * A summary from a client: plausible numbers only (it decides nothing in the game, it only feeds the records).
 * One value per team: `teams` = 2 (2인용) or 4 (4인용); `round` < 0 skips the round check.
 */
export function validSummary(x: unknown, round: number, teams: number): GameSummary | null {
  const s = x as GameSummary | undefined;
  const perTeam = (v: unknown) => Array.isArray(v) && v.length === teams && v.every((n) => Number.isFinite(n) && n >= 0);
  if (!s || typeof s !== 'object' || !perTeam(s.kills) || !s.dmg || !perTeam(s.dmg.total) || !s.stats || !perTeam(s.stats.draws)) return null;
  if (round >= 0 && Math.abs((s.round | 0) - round) > 1) return null;
  if (JSON.stringify(s).length > 20_000) return null;
  return s;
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

/** Recorded: seated from the start (round 1 at the latest) and still seated at the end, and 10+ rounds played. */
export function eligible(p: EndPlayer, round: number): boolean {
  return p.joinRound <= RECORDS.joinBy && roundsPlayed(p, round) >= RECORDS.minRounds;
}

/** Generals of a team by damage, highest first. */
export function topGenerals(byDef: Record<string, number>, n: number): string[] {
  return Object.entries(byDef)
    .filter(([k]) => k.startsWith('g:'))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([k]) => k);
}

/** One recorded game of one player: the row plus what folds into the profile. */
export interface PlayerGame {
  p: EndPlayer;
  row: GameRow;
  cat: Record<string, number>;
  top3: string[];
  kills: number;
  draws: number;
  firstAncient: number; // 0 = none
  bosses: [number, boolean][]; // boss rounds seated through: round, passed
  mates: { pub: string; nick: string }[];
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
      row: { at, round: sum.round, won: sum.won, ...(sum.conquered ? { conquered: true as const } : {}), ...(sum.mongol ? { mongol: true as const } : {}), dmg: sum.dmg.total[t], team: t, top: topGenerals(byDef, 1)[0] ?? '' },
      cat,
      top3: topGenerals(byDef, 3),
      kills: Math.max(0, sum.kills[t] - at0(sum.stats.killsAt[t])),
      draws: Math.max(0, sum.stats.draws[t] - at0(sum.stats.drawsAt[t])),
      firstAncient: sum.stats.firstAncient[t],
      // passed: a later round was reached, or the game was won at it (60: the CLEAR, 70: 완전 정복)
      // the boss of the last round reached: 80 (진시황) passed = 완전 정복, 70 (징기스칸) = 몽고 격퇴, 60 = the CLEAR
      bosses: BOSS_ROUNDS.filter((r) => r > p.joinRound && r <= sum.round).map((r) => [r, r < sum.round || (r === BALANCE.rounds.total ? !!sum.conquered : r === BALANCE.terracotta.from - 1 ? !!sum.mongol : sum.won)] as [number, boolean]),
      mates: players.filter((o) => o !== p).map((o) => ({ pub: o.pub, nick: o.nick })), // one player per team: the other side
    });
  }
  return out;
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
  return pr;
}

/** Rankings after a profile changed (one row per player per ranking, top RECORDS.hof each). */
export function updateHof(h: Hof, pr: Profile): Hof {
  const put = (list: HofRow[] | undefined, row: HofRow, order: (a: HofRow, b: HofRow) => number) =>
    [...(list ?? []).filter((x) => x.pub !== row.pub), row].sort(order).slice(0, RECORDS.hof);
  const base = { pub: pr.pub, nick: pr.nick };
  h.avg = put(h.avg, { ...base, v: Math.round(pr.dmgSum / Math.max(1, pr.games)), n: pr.games }, (a, b) => b.v - a.v);
  h.round = put(h.round, { ...base, v: pr.bestRound, n: pr.bestRoundAt || Number.MAX_SAFE_INTEGER }, (a, b) => b.v - a.v || a.n - b.n);
  h.clears = put(h.clears, { ...base, v: pr.clears, n: pr.games }, (a, b) => b.v - a.v || b.v / Math.max(1, b.n) - a.v / Math.max(1, a.n));
  return h;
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

/** Public profile id from the browser's secret id (the secret never leaves the room DO). */
export async function pubId(uid: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`samguk:${uid}`));
  return [...new Uint8Array(d)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Minimal key-value store (Durable Object storage, or a Map in tests). */
export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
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
}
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
export const HOF_KEY = 'hof';

/** Admin wipe of one season (N >= 1): its profiles and both rankings. Accounts, names and other seasons stay. */
export const isSeasonRecordKey = (key: string, season: number) =>
  season > 0 && (key.startsWith(`p${season}:`) || key === hofKey(season) || key === hof4Key(season));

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
export async function recordGames(kv: KV, games: PlayerGame[], season = 0, mode: 2 | 4 = 2): Promise<number> {
  if (!games.length) return 0;
  let writes = 0;
  const four = mode === 4;
  const key = four ? hof4Key(season) : hofKey(season);
  const hof = { ...emptyHof(), ...((await kv.get<Hof>(key)) ?? {}) };
  for (const g of games) {
    const old = await kv.get<Profile>(profileKey(g.p.pub, season));
    const oldNick = old?.nick;
    // 4인용: the game folds into the profile's `four` record (one profile key per player, still one write)
    const base = old ?? emptyProfile(g.p.pub, g.p.nick);
    let pr: Profile;
    if (four) {
      base.nick = g.p.nick;
      base.four = addGame(base.four ?? emptyProfile(g.p.pub, g.p.nick), g);
      pr = base;
    } else pr = addGame(base, g);
    await kv.put(profileKey(g.p.pub, season), pr);
    writes++;
    if (oldNick !== pr.nick) {
      await kv.put(nameKey(pr.nick), pr.pub);
      writes++;
    }
    updateHof(hof, four ? pr.four! : pr);
  }
  await kv.put(key, hof);
  return writes + 1;
}
