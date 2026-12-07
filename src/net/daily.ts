// 오늘의 도전 (from 2026-11-02): one 1인 어려움 game a day on a seed the server picks for the day (the same for everyone
// on a build's own server). The day turns at 00:00 KST (global edition: 00:00 UTC). One attempt per player AND per
// device a day, counted from the moment the game starts (a crash or a dropped connection: the same run can be resumed
// within DAILY.holdMs). Ranking: round reached, then the faster final-round (110) clear, then the higher damage; only verified
// games are final (the others show ⏳ until the offline check). Each day's top 10 is kept as history. Pure (the Lobby
// and Room DOs use it, tested in Node).

import { INF } from '../../config/infinite';
import { BALANCE } from '../../config/balance';
import { AUG } from '../../config/augment';
import { augHp } from '../sim/aug';
import { coop4HpStep, duoHpMult, enemyMaxHp, isBossRound, planRound, waveDensity } from '../sim';

export const DAILY = {
  holdMs: 5 * 60_000, // a dropped daily player keeps the seat (and the run) this long
  keep: 3000, // rows kept in a day's ranking
  top: 10, // rows of each past day kept
  days: 60, // past days kept
  retries: 1, // runs the server lost given back a day (voidAttempt)
  voidLog: 500, // given-back runs kept for the admin
  // a round counts only when the run's kills and damage cover the waves before it (dailyPlausibleRound)
  sides: 2, // every spawn is one enemy per road
  sides4: 4, // the 4-player map: one road per zone
  lagRounds: 2, // the last wave before the round may still be on the road when the castle falls (overlap: 다음 웨이브)
  leakSlack: 80, // kills a run may miss: a 100 HP castle takes about 50 leaks at the most (주태 / 충신 stretch it a little)
  dmgShare: 1.1, // x the floor of the waves' HP (measured 2026-11-05: real runs and bots 1.31 at the least, more later on)
};

/** Enemies of a round's wave on one road, at the least (no 사흉). No RNG: the counts do not depend on the seed. */
export function waveCountFloor(round: number, mode: 1 | 2 | 3 | 4 = 1): number {
  if (round > BALANCE.rounds.total) return 1; // (무한도전: any round, a boss too)
  if (isBossRound(round)) return 1;
  const R = BALANCE.rounds;
  const plan = planRound(round);
  const n2 = R.enemiesBase + Math.floor(R.enemiesPerRound * (plan - 1));
  const n = mode === 4 ? Math.max(1, Math.round(n2 * BALANCE.coop4.waveShare)) : n2;
  return Math.max(n, Math.round(n * waveDensity(plan)));
}

/** HP of a round's wave on one road, at the least: every base enemy of the weakest kind (a clump shares one's HP). */
export function waveHpFloor(round: number, mode: 1 | 2 | 3 | 4 = 1): number {
  // 무한도전: one enemy of the weakest kind at round 110's normal HP x INF.hpStep^(round - 110) (any round can come)
  if (round > BALANCE.rounds.total) return waveHpFloor(BALANCE.rounds.total - 1, mode) / Math.max(1, waveCountFloor(BALANCE.rounds.total - 1, mode)) * INF.hpStep ** (round - BALANCE.rounds.total) * 0.5;
  const four = mode === 4;
  const all = four ? BALANCE.coop4.hpMult * coop4HpStep(round) : round >= BALANCE.duo.lateHpFrom ? BALANCE.duo.lateHpMult : 1;
  if (isBossRound(round)) return enemyMaxHp(round, 'boss') * all * (four ? BALANCE.coop4.bossHpMult : 1) * (mode === 3 ? BALANCE.hex.enemyHp : 1);
  const R = BALANCE.rounds;
  const n2 = R.enemiesBase + Math.floor(R.enemiesPerRound * (planRound(round) - 1));
  const n = four ? Math.max(1, Math.round(n2 * BALANCE.coop4.waveShare)) : n2;
  const kinds = round >= BALANCE.yokai.from ? BALANCE.yokai.kinds : round >= BALANCE.shanhai.from ? BALANCE.shanhai.kinds : round >= BALANCE.wukong.from ? BALANCE.wukong.kinds : null;
  const weakest = kinds ? Math.min(...Object.values(kinds).map((k) => k.hp)) : 1;
  return n * enemyMaxHp(round, 'normal') * (four ? 1 : duoHpMult(round)) * all * weakest * (mode === 3 ? BALANCE.hex.enemyHp : 1); // (축성: its own HP)
}

// (running totals of the floors: index r = rounds 1..r; 1인 and 2인 share theirs: two roads, the same enemies; 축성 =
// 1인's with its own HP)
const floors = new Map<number, { n: number[]; hp: number[] }>();
function waveFloors(mode: 1 | 2 | 3 | 4 | 5) {
  const key = mode === 4 || mode === 3 || mode === 5 ? mode : 1;
  const known = floors.get(key);
  if (known) return known;
  const f = { n: [0], hp: [0] };
  for (let r = 1; r <= INF.max; r++) {
    // 증강 개인 (5): the 1인 road with its own HP (augHp, every normal enemy x AUG.hp.twin: it carries its twin's HP) and no twins
    f.n.push(f.n[r - 1] + waveCountFloor(r, mode === 5 ? 1 : mode));
    f.hp.push(f.hp[r - 1] + (mode === 5 ? waveHpFloor(r, 1) * augHp(r) * (isBossRound(r) ? 1 : AUG.hp.twin) : waveHpFloor(r, mode)));
  }
  floors.set(key, f);
  return f;
}

/** The last round a game's own numbers back. 다음 웨이브 moves the round counter at once, so a game that spams it "reaches"
 *  round 100 in 30 s with its castle standing a little longer; the waves it called then never count. A wave leaves the
 *  road only by a kill or a leak and the castle takes few leaks, so a real game has killed nearly all the waves before
 *  its round, however early it called them. `kills` and `dmg`: the whole game's, every team's (a weak partner is not
 *  cut for the other's kills). Only the record's own numbers; replay-checked offline as before. */
export function dailyPlausibleRound(round: number, kills: number, dmg: number, mode: 1 | 2 | 3 | 4 | 5 = 1): number {
  const f = waveFloors(mode);
  const sides = mode === 4 ? DAILY.sides4 : mode === 5 ? 1 : DAILY.sides; // (증강 개인: one road, no twins)
  let r = Math.min(round, INF.max);
  for (; r > 1; r--) {
    const before = Math.max(0, r - DAILY.lagRounds);
    if (kills >= sides * f.n[before] - DAILY.leakSlack && dmg >= DAILY.dmgShare * sides * f.hp[before]) break;
  }
  return r;
}

/** The day a time belongs to: 'YYYY-MM-DD' in KST, or in UTC (the global edition). */
export function dayKey(now: number, utc: boolean): string {
  return new Date(now + (utc ? 0 : 9 * 3_600_000)).toISOString().slice(0, 10);
}

/** The day's seed: from the server's secret and the day, so nobody can know it before (no storage). */
export async function dailySeed(secret: string, day: string): Promise<number> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${secret}|daily|${day}`)));
  return ((d[0] << 24) | (d[1] << 16) | (d[2] << 8) | d[3]) >>> 0;
}

export interface DailyRow {
  pub: string;
  nick: string;
  round: number;
  ms: number; // 정복 시간 of a final-round (110) clear (0 = no clear)
  dmg: number;
  at: number;
  rc?: number; // the round the game reported, when its numbers back less (dailyPlausibleRound)
  p?: 1; // waiting for the offline check (⏳)
  ti?: string; // the player's title (added when sent)
}

/** Better first: round, then a clear's time (faster), then damage, then who finished first. */
export function dailyOrder(a: DailyRow, b: DailyRow): number {
  if (a.round !== b.round) return b.round - a.round;
  if (a.ms || b.ms) {
    if (!a.ms) return 1;
    if (!b.ms) return -1;
    if (a.ms !== b.ms) return a.ms - b.ms;
  }
  return b.dmg - a.dmg || a.at - b.at;
}

/** A finished daily game into the day's ranking (one row per player). */
export function addDailyRow(rows: DailyRow[], row: DailyRow): DailyRow[] {
  const out = [...rows.filter((r) => r.pub !== row.pub), row].sort(dailyOrder);
  return out.slice(0, DAILY.keep);
}

/** A finished game's row: the round its kills and damage back; a run cut down is no clear either. */
export function dailyRowOf(g: { pub: string; nick: string; round: number; ms: number; dmg: number; kills: number; at: number }): DailyRow {
  const round = dailyPlausibleRound(g.round, g.kills, g.dmg);
  const cut = round < g.round;
  return { pub: g.pub, nick: g.nick, round, ms: cut ? 0 : g.ms, dmg: Math.round(g.dmg), at: g.at, ...(cut ? { rc: g.round } : {}) };
}

/** A player's place (1 = first; 0 = not in it). */
export const dailyRank = (rows: DailyRow[], pub: string): number => rows.findIndex((r) => r.pub === pub) + 1;

/** One attempt, kept under the player's key and the device's key for the day. */
export interface DailyAttempt {
  pub: string;
  dev: string;
  room: number;
  at: number;
  st: 'made' | 'play' | 'done'; // room made / game started (the attempt counts) / game over
  nick?: string; // (the admin's log and daily-reset)
  rt?: number; // runs the server lost and gave back (DAILY.retries)
  vd?: 'auto' | 'admin'; // given back (voided) and not started again yet: the start screen says why
}

/** A run lost to the server (a deploy or restart, a room crash, a server error) is given back once a day (the
 *  player's own disconnects never are: DAILY.holdMs to come back, then it counts). The admin can give one back too. */
export function voidAttempt(a: DailyAttempt, by: 'auto' | 'admin', room = -1): { next: DailyAttempt; ok: boolean } {
  if (by === 'auto' && (a.rt ?? 0) >= DAILY.retries) return { next: { ...a, st: 'done' }, ok: false };
  return { next: { ...a, st: 'made', room, vd: by, ...(by === 'auto' ? { rt: (a.rt ?? 0) + 1 } : {}) }, ok: true };
}

/** One given-back (or refused) run, for the admin's list (kept DAILY.voidLog entries, every day). */
export interface DailyVoid {
  at: number;
  day: string;
  pub: string;
  nick?: string;
  by: 'auto' | 'admin';
  why: string;
  ok: boolean; // a retry was given (false: the day's retry was used already, the run counts)
}
export const DAILY_VOID_KEY = 'dlyvoids';
export const DAILY_LOST_MSG = '서버 문제로 도전이 중단되어 다시 도전할 수 있어요';
export const DAILY_LOST_USED_MSG = '서버 문제로 도전이 중단되었어요 · 오늘 다시 도전은 이미 썼어요';
export const attemptKey = (day: string, kind: 'u' | 'd', id: string) => `dly:${day}:${kind}:${id}`;
export const dailyRankKey = (day: string) => `dlyrank:${day}`;
export const DAILY_HIST_KEY = 'dlyhist';
export const DAILY_DAY_KEY = 'dlyday';
export interface DailyDay {
  day: string;
  top: DailyRow[];
}

/** 오늘의 도전 asked: start a new run, go back to the player's own running one, or no. `live`: the attempt's room
 *  still exists (its game runs, or it was made and not started). */
export function dailyDecision(byUser: DailyAttempt | undefined, byDev: DailyAttempt | undefined, pub: string, live: (a: DailyAttempt) => boolean): { go: 'new' } | { go: 'resume'; room: number; sit: boolean } | { go: 'no'; why: string } {
  const mine = byUser ?? (byDev?.pub === pub ? byDev : undefined);
  // (not started yet, e.g. given back in its room: sit down there again)
  if (mine && mine.st !== 'done' && live(mine)) return { go: 'resume', room: mine.room, sit: mine.st === 'made' };
  const used = [byUser, byDev].find((a) => a && (a.st !== 'made' || live(a)));
  if (used) return { go: 'no', why: used === byDev && byDev?.pub !== pub ? '이 기기에서 오늘 도전을 이미 했어요 · 내일 다시' : '오늘 도전 완료 · 내일 다시' };
  return { go: 'new' };
}

/** What the start screen shows for the player: not tried / playing (resume) / done (+ place). */
export interface DailyStatus {
  day: string;
  st: 'none' | 'play' | 'done';
  room?: number;
  rank?: number;
  n?: number; // players in today's ranking
  retry?: 1; // the server lost the run: it may be played again
}
