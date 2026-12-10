// Seat rules of the single room, pure (used by the room Durable Object, tested in Node).
// Two seats, one per team (홍군, 청군). Anyone clicks an empty seat at any time (also during a game); the room applies the clicks in
// order, so the first click wins. Host = the seated player who sat down first; when the host leaves, the
// earliest remaining seated player takes over. Before a game every seated non-host must press "출진 준비"
// within RULES.readyMs of sitting down or goes back to spectating; the host starts when all are ready
// (1-2 players). Leaving frees a seat at once; a dropped connection keeps it RULES.holdMs. After a game its
// players have RULES.priorityMs to sit down again before the seats open to everyone.

import { BALANCE } from '../../config/balance';
import { oneSeat, seatsOfMode, soloLike, type PartyMember, type RoomMode } from './protocol';
import { DAILY } from './daily';

export interface Seated {
  pid: string;
  nick: string;
  seat: number; // 1 = 홍군, 2 = 청군 (4인용: 3 = 황군, 4 = 녹군)
  seatedAt: number; // ms; host order
  ready: boolean;
  goneAt: number; // 0 = online; else the connection dropped at this time (seat held)
  pauses: number; // pauses used in the current game
  inGame: boolean; // seated while the current game runs (mid-game joiners too)
  pub?: string; // public profile id (records)
  joinRound?: number; // round when they sat down in the running game (0 = from the start)
}

export interface SeatBook {
  seats: Seated[]; // taken seats (online or held)
  started: boolean;
  priorityPids: string[]; // the last game's players
  priorityUntil: number; // ms; until then only they may sit
  mode?: 4 | 'vs' | 'solo' | 'hex' | 'aug'; // 4인용 room: four seats (홍 청 황 녹) on the 4-player map; 'vs': 2인 경쟁 (two seats); 'solo': 1인 (one seat)
  easy?: true; // 난이도 쉬움 (absent = 어려움)
  daily?: DailyRoom; // 오늘의 도전 room (1인, 어려움, the day's seed, its one player)
  owner?: string; // 개인 모드 together: the room made for this member (pub): only they sit, until its game starts
  party?: PartyMember[]; // 개인 모드 together: every member's game
}

/** A 오늘의 도전 room: the day, whose run it is, the day's seed, and whether the run is over. */
export interface DailyRoom {
  day: string;
  owner: string; // the player's pub
  seed: number;
  done?: true;
}

/** How long a dropped player keeps the seat: RULES.holdMs; a 오늘의 도전 run DAILY.holdMs (to come back after a crash);
 *  a running 1인 game (개인 / 증강 개인 / 축성) RULES.soloHoldMs: a phone in the background, the screen off or a network
 *  blip is not a leave (2026-12-11) - the game waits and resumes; only 나가기 ends it at once. */
export const holdOf = (b: SeatBook) => (b.daily ? DAILY.holdMs : b.started && oneSeat(b.mode) ? RULES.soloHoldMs : RULES.holdMs);

export const RULES = {
  readyMs: 10_000, // a seated non-host must press 출진 준비 within this (before a game)
  holdMs: 30_000, // a dropped player keeps the seat this long
  soloHoldMs: 5 * 60_000, // ...in a running 1인 game (the game waits for them: holdOf)
  priorityMs: 5_000, // after a game its players may sit first
  afkRounds: 3, // no game command for this many full rounds -> warning
  afkWarnMs: 15_000, // then the seat is freed after this (unless the player acts)
  maxGameMs: 80 * 60_000, // watchdog: a game never runs longer (70 rounds)
  stuckMs: 2 * 60_000, // watchdog: no tick progress for this long (not paused)
  watchdogMs: 2 * 60_000, // how often a game's alarm checks (each alarm is a billed request)
  roundTicks: BALANCE.rounds.seconds * BALANCE.ticksPerSecond,
  prepTicks: BALANCE.rounds.prepSeconds * BALANCE.ticksPerSecond,
};

export function newBook(): SeatBook {
  return { seats: [], started: false, priorityPids: [], priorityUntil: 0 };
}

export const seatOf = (b: SeatBook, pid: string) => b.seats.find((s) => s.pid === pid);
/** Seats of the room: 2인용 2, 4인용 4, 개인 4 (오늘의 도전 1). */
export const seatCount = (b: SeatBook) => (b.daily ? 1 : seatsOfMode(b.mode));

/** Host, before a game: 2인 협동 / 2인 경쟁 / 4인 협동. Going back to 2 seats frees seats 3-4 (those players become
 *  spectators: returned). */
export function setMode(b: SeatBook, mode: RoomMode): Seated[] | null {
  if (b.started || (mode !== 2 && mode !== 4 && mode !== 'vs' && mode !== 'solo' && mode !== 'hex' && mode !== 'aug')) return null;
  if (mode === 4) {
    b.mode = 4;
    return [];
  }
  if (mode === 'vs' || mode === 'solo' || mode === 'hex' || mode === 'aug') b.mode = mode;
  else delete b.mode;
  // fewer seats now (4 -> 2, 2 -> 1): the players past them become spectators
  const n = seatsOfMode(mode);
  const out = b.seats.filter((s) => s.seat > n);
  b.seats = b.seats.filter((s) => s.seat <= n);
  return out;
}
/** The host, before a game: 난이도 쉬움 / 어려움. False = not now (a game runs). */
export function setEasy(b: SeatBook, easy: boolean): boolean {
  if (b.started) return false;
  if (easy) b.easy = true;
  else delete b.easy;
  return true;
}
export const atSeat = (b: SeatBook, seat: number) => b.seats.find((s) => s.seat === seat);

/** Host: the online seated player who sat down first ('' = none). */
export function hostOf(b: SeatBook): string {
  return [...b.seats].filter((s) => !s.goneAt).sort((x, y) => x.seatedAt - y.seatedAt || x.pid.localeCompare(y.pid))[0]?.pid ?? '';
}

/**
 * Click on a seat. Allowed when the seat is empty (not taken, not held) and, during the post-game priority,
 * only for the last game's players. A seated player may move to another empty seat (keeps host order).
 * Returns '' or the reason it was refused.
 */
/**
 * Sit down. `round`: the running game's round (records: only players seated from the start are recorded). A player
 * coming back within the hold keeps their own entry (and its join round): they are not sitting down again.
 */
export function sit(b: SeatBook, pid: string, nick: string, seat: number, now: number, round = 0): string {
  if (!(seat >= 1 && seat <= seatCount(b))) return '없는 자리예요';
  const other = atSeat(b, seat);
  if (other) return other.pid === pid ? '' : other.goneAt ? (b.daily ? '잠시 나간 플레이어의 자리예요' : '잠시 나간 플레이어의 자리예요 (30초 보관)') : '이미 누가 앉았어요';
  // 개인 모드: a running game is its player's own (the others watch)
  if (b.started && soloLike(b.mode) && !seatOf(b, pid)) return '개인 모드 게임 중에는 관전만 할 수 있어요';
  if (now < b.priorityUntil && !b.priorityPids.includes(pid)) return `지난 판 플레이어가 먼저 앉을 수 있어요 (${Math.ceil((b.priorityUntil - now) / 1000)}초)`;
  const mine = seatOf(b, pid);
  if (mine) {
    if (b.started) return '게임 중에는 자리를 옮길 수 없어요';
    mine.seat = seat;
    return '';
  }
  b.seats.push({ pid, nick, seat, seatedAt: now, ready: false, goneAt: 0, pauses: 0, inGame: b.started, joinRound: b.started ? round : 0 });
  return '';
}

/** Leave the seat (나가기, AFK, ready timeout): free at once. */
export function stand(b: SeatBook, pid: string): Seated | undefined {
  const s = seatOf(b, pid);
  if (s) b.seats = b.seats.filter((x) => x !== s);
  return s;
}

export function setReady(b: SeatBook, pid: string, on: boolean): boolean {
  const s = seatOf(b, pid);
  if (!s || b.started) return false;
  s.ready = on;
  return true;
}

/** Connection dropped: the seat is held holdOf(b). */
export function drop(b: SeatBook, pid: string, now: number) {
  const s = seatOf(b, pid);
  if (s && !s.goneAt) s.goneAt = now;
}

/** Back within the hold: the seat is theirs again. */
export function back(b: SeatBook, pid: string): Seated | undefined {
  const s = seatOf(b, pid);
  if (s) s.goneAt = 0;
  return s;
}

/** Ready deadline of a seated player before a game (0 = none: the host, ready, held, or in a game). */
export function readyBy(b: SeatBook, s: Seated): number {
  if (b.started || s.ready || s.goneAt || s.pid === hostOf(b)) return 0;
  return s.seatedAt + RULES.readyMs;
}

/** Seats to free now: ready deadline passed (-> spectator) or the hold of a dropped player ran out. */
export function expired(b: SeatBook, now: number): { pid: string; why: 'ready' | 'gone' }[] {
  const out: { pid: string; why: 'ready' | 'gone' }[] = [];
  for (const s of b.seats) {
    if (s.goneAt && now - s.goneAt >= holdOf(b)) out.push({ pid: s.pid, why: 'gone' });
    else {
      const by = readyBy(b, s);
      if (by && now >= by) out.push({ pid: s.pid, why: 'ready' });
    }
  }
  return out;
}

/** Next time something in the book changes by itself (ready deadline, hold, priority end); 0 = none. */
export function nextDeadline(b: SeatBook, now: number): number {
  const ts = b.seats.flatMap((s) => [readyBy(b, s), s.goneAt ? s.goneAt + holdOf(b) : 0]);
  if (b.priorityUntil > now) ts.push(b.priorityUntil);
  const next = Math.min(...ts.filter((t) => t > 0));
  return Number.isFinite(next) ? next : 0;
}

/** The host may start: 1-4 seated, all online, every non-host ready. */
export function canStart(b: SeatBook, pid: string): boolean {
  const host = hostOf(b);
  return !b.started && !!host && pid === host && b.seats.length > 0 && b.seats.every((s) => !s.goneAt && (s.pid === host || s.ready));
}

export function startGame(b: SeatBook) {
  b.started = true;
  b.priorityPids = [];
  b.priorityUntil = 0;
  for (const s of b.seats) {
    s.inGame = true;
    s.pauses = 0;
  }
}

/** 개인 모드 together, at the start: the host plays here (on seat 1: the 1인 game's seat), every other seated player
 *  leaves for a room of their own (returned, in seat order). */
export function splitParty(b: SeatBook): Seated[] {
  const host = hostOf(b);
  const out = b.seats.filter((s) => s.pid !== host).sort((x, y) => x.seat - y.seat);
  b.seats = b.seats.filter((s) => s.pid === host);
  if (b.seats[0]) b.seats[0].seat = 1;
  return out;
}

/** Game over: every seat frees; the players get RULES.priorityMs to sit down again first. */
export function endGame(b: SeatBook, now: number) {
  b.priorityPids = b.seats.map((s) => s.pid);
  b.priorityUntil = now + RULES.priorityMs;
  b.seats = [];
  b.started = false;
}

/** Round number at a sealed tick (rounds have a fixed length). */
export function roundAtTick(tick: number): number {
  return tick < RULES.prepTicks ? 0 : Math.floor((tick - RULES.prepTicks) / RULES.roundTicks) + 1;
}

/** AFK: no command since `lastCmdTick` for afkRounds full rounds. */
export function isAfk(lastCmdTick: number, upTo: number): boolean {
  return upTo - lastCmdTick >= RULES.afkRounds * RULES.roundTicks;
}

/** The AFK rule applies to this room mode: not 증강 개인 (its general fights by itself and picks come every 10 rounds: a
 *  player watching sends no command for many rounds; one really gone ends the game by the empty-room rule). */
export const afkApplies = (mode: RoomMode | undefined): boolean => mode !== 'aug';

/** Surrender: every connected player voted. */
export function surrenderPasses(votes: number, connected: number): boolean {
  return connected > 0 && votes >= connected;
}

/** Who votes on 항복 / 다음 웨이브: the players seated in this game right now (not the room's seat count; a dropped
 *  player on hold does not count). One seated player alone decides at once. */
export const voters = (b: SeatBook): string[] => b.seats.filter((s) => !s.goneAt).map((s) => s.pid);

/** A vote passes when every voter has voted (votes of anyone else - left, spectating - do not count). */
export function votePasses(b: SeatBook, votes: { has(pid: string): boolean }): boolean {
  const v = voters(b);
  return surrenderPasses(v.filter((pid) => votes.has(pid)).length, v.length);
}

/** One player alone in the game (2-player shared upgrades: they may refund every level, whoever bought it). */
export const alone = (b: SeatBook): boolean => b.seats.length === 1;

/** Watchdog: why a game must be stopped now ('' = fine). */
export function watchdogReason(now: number, startedAt: number, lastProgressAt: number, paused: boolean): '' | 'timeout' | 'stuck' {
  if (now - startedAt > RULES.maxGameMs) return 'timeout';
  if (!paused && now - lastProgressAt > RULES.stuckMs) return 'stuck';
  return '';
}
