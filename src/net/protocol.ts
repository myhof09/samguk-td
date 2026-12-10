// Wire protocol shared by the browser client and the room Durable Object (worker/).
// JSON text frames. The server never runs the sim; it orders and relays commands.
// Single-room mode: there is exactly one game room ('MAIN'); 4 seats, up to 30 spectators.

import type { DailyStatus } from './daily';
import type { Command } from '../sim';
import type { GameSummary } from './records';

export const ROOM_CODE = 'MAIN';

/** While a game is paused the pieces stay where they are (the room refuses, the client does not send). */
export const PAUSE_NO_MOVE = '일시정지 중에는 유닛을 옮길 수 없어요';
// (축성: building or pulling down a wall is a move too)
export const isMove = (cmd: { t?: unknown } | null | undefined): boolean => cmd?.t === 'place' || cmd?.t === 'store' || cmd?.t === 'wall' || cmd?.t === 'unwall';

export const NET = {
  // no room clock: the room seals ticks (by wall-clock time) whenever a message arrives, and seals a command's tick
  // the moment the command arrives, so it can sit idle between messages and is not billed for that time (Durable
  // Object hibernation rules). While nobody acts, the host sends a heartbeat when no turn came for heartbeatMs (one
  // beat source per room; any turn counts, so players' commands replace beats); another seated player only if no
  // turn came for backupHeartbeatMs (the host stalled); spectators only while no player is online.
  // Every incoming message is a billed request (20:1): beats are ~80% of a game's ~23,000 an hour (scripts/msgrate.ts);
  // 300 / 500 ms would cut that to ~60% / ~40% but slow every reaction (own command 91 -> 136 / 210 ms): kept at 150.
  heartbeatMs: 150,
  // 1인 rooms (2026-11-02): the one player's client leads the game (it runs the sim at its own pace, like a game on the
  // device) and sends every command with its exact tick, plus its tick every leadProgMs (leadProgSpecMs while someone
  // watches): the room seals up to it (never faster than 2.6x its own clock) and relays it to the spectators. No
  // heartbeat: a 35-minute game is ~2,600 messages instead of ~13,000.
  // (2026-12-10: 3 s -> 10 s, a checkpoint: the state hash every hashEvery ticks seals too and resets this timer, so a
  // game at x1 sends about one progress message per hash; 3 s while paused: the room's pause timer)
  leadProgMs: 10_000,
  leadProgPausedMs: 3000,
  leadProgSpecMs: 2000, // (2026-11-02: 1000 -> 2000; spectators play from a buffer, see specBatchMs)
  // spectators (2026-11-02): the room sends them the sealed turns in batches (one message per specBatchMs, not one per
  // turn) with the latest agreed state hash; their client plays from a buffer of about 1.6 batch intervals at a smoothly
  // varied speed (src/game/client.ts), so they watch a second or two behind without stops
  specBatchMs: 1000,
  // game speed (2026-10-30): the sim runs this many times real time (20 ticks of game time -> 26 ticks a real second);
  // the 2배속 vote doubles it. Balance numbers and sim results do not change (ticks are ticks); real-time things
  // (votes, pauses, the heartbeat) stay in real seconds.
  speedBase: 1.3,
  backupHeartbeatMs: 1500, // no turn for this long (host stalled: suspended tab): another seated player beats
  specHeartbeatMs: 500,
  inputDelay: 3, // commands are tagged for (client tick + inputDelay)
  maxAhead: 40, // a command tick further ahead than this is clamped
  hashEvery: 260, // every seated player sends a state hash at ticks divisible by this (every 10 real s at x1.3; 2026-11-02: 780 -> 260, the spectators' check)
  soloSumEvery: 780, // 1인: the player's summary rides on the hash this often (every 30 real s at x1.3)
  snapEveryRounds: 7, // (5 before the x1.3 speed: about as often in real time) the host sends a compressed state snapshot (at a hash tick) this often: late joiners start there
  pauseMaxMs: 60_000,
  soloPauseMaxMs: 20 * 60_000, // 1인 room: nobody else waits
  pausesPerGame: 3, // per player; the host can always unpause
  seats: 2, // one player per team: seat 1 = 홍군, seat 2 = 청군 (4인용 room: seats 3 = 황군, 4 = 녹군 too)
  seats4: 4,
  maxSpectators: 30, // sockets without a seat (per room)
  webRooms: 8, // the web edition's rooms at once (방 1-8 in the list; 2026-11-01: 4 -> 8)
  rooms: { web: 8, onestore: 40, global: 40 }, // rooms at once per edition (src/net/rooms.ts MAX_ROOMS; 2026-11-02: every edition lists them)
  emptyGraceMs: 120_000, // a game with nobody online stops after this
  lobbyIdleMs: 5 * 60_000, // the lobby-status socket closes after this long without user input
  chatMax: 200, // characters per player chat message
  chatEveryMs: 1000, // player chat rate limit
  specChatMax: 60, // spectator chat: short lines
  specChatEveryMs: 3000, // spectator chat: 1 line per 3 s per person
  chatKeep: 50, // lines a room keeps in memory for (re)connecting people
};

/**
 * 1인 rooms: the furthest tick the player's client may have reached, counted from the game's start (cumulative, never per
 * checkpoint): game time so far (pauses left out) x 20 ticks/s x the top speed (2배속 of the base 1.3) + 5% + 60 ticks.
 * A phone back from the background that catches up in one burst stays under it (it lost that time, it never runs
 * ahead of the clock); a client that runs faster than 2배속 goes over it and its game gets no record.
 */
export function soloTickLimit(gameMs: number): number {
  return Math.floor((Math.max(0, gameMs) / 1000) * 20 * 2 * NET.speedBase * 1.05) + 60;
}

export const SEAT_NAMES = ['', '홍군', '청군', '황군', '녹군'];

export interface LobbyPlayer {
  pid: string;
  nick: string;
  seat: number; // 0 = no seat (waiting / spectator), 1 = 홍군, 2 = 청군
  ready: boolean;
  online: boolean;
  x2: boolean;
  pausesLeft?: number; // in game
  readyBy: number; // before a game: press 출진 준비 before this (ms; 0 = no deadline)
  pub: string; // public profile id (click the name: profile)
  joinRound?: number; // in a game: the round they sat down (0 / 1 = from the start, else no record for this game)
  ti?: string; // the title shown next to the nickname (업적)
}

/** Room status pushed to the lobby screen (Lobby DO). Rooms are made on demand: 방 1-N (src/net/rooms.ts MAX_ROOMS). */
/** A room's game: 2 = 2인 협동, 4 = 4인 협동, 'vs' = 2인 경쟁, 'solo' = 개인 (1인), 'hex' = 축성 (1인 on the hex field), 'aug' =
 *  증강 개인 (개인 with one archer and augments: src/sim/aug.ts; the sim plays it as 'solo' with its aug flag)
 *  (the one-seat modes: one seat, spectators watch). */
export type RoomMode = 2 | 4 | 'vs' | 'solo' | 'hex' | 'aug';
export const roomMode = (m: unknown): RoomMode => (m === 4 ? 4 : m === 'vs' ? 'vs' : m === 'solo' ? 'solo' : m === 'hex' ? 'hex' : m === 'aug' ? 'aug' : 2);
/** The optional `mode` field of a message / record for a room mode (2 = absent). */
export const modeField = (m: RoomMode): { mode?: 4 | 'vs' | 'solo' | 'hex' | 'aug' } => (m === 2 ? {} : { mode: m });
export const MODE_NAME: Record<string, string> = { 2: '2인 협동', 4: '4인 협동', vs: '2인 경쟁', solo: '개인', hex: '축성', aug: '증강 개인' };
/** One player alone in the game (개인, 축성): their client leads the game, the room relays and records it. */
export const oneSeat = (m: RoomMode | undefined): boolean => m === 'solo' || m === 'hex' || m === 'aug';
/** 개인 and 증강 개인: start together, each in a game of their own (the party): 개인 up to 4, 증강 개인 2 (it is a 2-player mode:
 *  the partner's game is drawn live on the right half, src/game/aug-partner.ts). */
export const soloLike = (m: RoomMode | undefined): boolean => m === 'solo' || m === 'aug';
/** Seats of a room mode: 4인 4, 개인 4 (before the game: up to 4 start together, each into a game of their own: the
 *  party, worker Room.startParty), 증강 개인 2 (the same, two), 축성 1, else 2. */
export const seatsOfMode = (m: RoomMode | undefined): number => (m === 'aug' ? NET.seats : m === 4 || soloLike(m) ? NET.seats4 : oneSeat(m) ? 1 : NET.seats);
/** 개인 모드 together: every member's game (its room) and nick, the room that started it first. */
export interface PartyMember {
  room: number;
  nick: string;
}
/** 난이도: 쉬움 (enemy HP x BALANCE.enemies.easyHp, never ranked) or 어려움 (absent). */
export const easyField = (easy: unknown): { easy?: true } => (easy === true ? { easy: true } : {});
export const DIFF_NAME = (easy: boolean | undefined) => (easy ? '쉬움' : '어려움');

export interface RoomInfo {
  room: number; // 1 .. MAX_ROOMS
  round: number; // current round of a running game (0 = none)
  playing: boolean;
  seated: number; // players in seats (online or holding)
  freeSeats: number; // empty seats (anyone may click one, also during a game)
  spectators: number;
  names?: string[]; // players by seat (홍군, 청군, 4인용 also 황군, 녹군; '' = 빈 자리): sent with the status (seat changes only)
  tis?: string[]; // their titles by seat (업적; '' = none; absent = nobody has one)
  mode?: 4 | 'vs' | 'solo' | 'hex' | 'aug'; // 4인용 / 2인 경쟁 / 개인 / 축성 / 증강 개인 room (absent = 2인 협동)
  easy?: true; // 난이도 쉬움 (absent = 어려움)
  daily?: string; // 오늘의 도전 room: the day
  owner?: string; // (the Lobby only, never sent) its player's pub (오늘의 도전; 개인 모드 together: the member it was made for)
  party?: PartyMember[]; // 개인 모드 together: every member's game (rooms), this one among them
  seen?: number; // (the Lobby only, never sent) when the room last reported (ms)
  emptySince?: number; // nobody in it since (ms): the Lobby closes it EMPTY_CLOSE_MS later
}

/** Start screen: every room's status; open2 = under the daily budget (src/net/budget.ts): more than one room today. */
export type LobbyMsg =
  | { t: 'rooms'; rooms: RoomInfo[]; open2: boolean; season: number; maint?: string; day?: string } // maint: 서버 패치 중 (message); day: 오늘의 도전's day
  | ({ t: 'daily' } & DailyStatus); // this player's 오늘의 도전 (sent once when the feed connects with ?p=&d=)

/** team: -1 = everyone in the room, 0/1 = team A/B only. spec: written by a spectator (no seat). */
export interface ChatLine {
  nick: string;
  seat: number;
  team: number;
  spec?: boolean;
  text: string;
  at: number;
}

export type ClientMsg =
  | { t: 'snapshot'; tick: number; h: string; data: string } // host: deflated + base64 sim state at a hash tick
  | { t: 'resume_full' } // a late joiner could not use the snapshot: send the whole log
  | { t: 'resync' } // out of step (a spectator's state hash differs, turns missing): the latest snapshot + the commands after it
  | { t: 'chat'; text: string; team: boolean } // team: only my team (needs a seat)
  | { t: 'seat'; seat: number } // click an empty seat (first click wins), 0 = leave the seat
  | { t: 'ready'; on: boolean } // 출진 준비 (seated non-hosts, before a game)
  | { t: 'start' } // host: 출진하기 (all seated non-hosts ready)
  | { t: 'mode'; mode: RoomMode } // host, before a game: 2인 협동 / 2인 경쟁 / 4인 협동 (4 -> 2: seats 3-4 become spectators)
  | { t: 'diff'; easy: boolean } // host, before a game: 난이도 쉬움 / 어려움
  | { t: 'surrender'; on: boolean } // vote; passes when every connected player voted (votes clear after 15 s); 2인 경쟁: that player loses at once
  | { t: 'next'; on: boolean; r?: number } // 다음 웨이브 vote for round r; passes when every connected player voted (resets each round)
  | { t: 'afk_ok' } // "여기 있어요" after an AFK warning
  | { t: 'cmd'; tick: number; cmd: Command; r?: number } // r: the sender's round (rounds can end early)
  | { t: 'prog'; tick: number; r?: number } // 1인 room: the player's client has run every tick up to `tick`
  | { t: 'hash'; tick: number; h: string; r?: number; sum?: GameSummary } // sum: 1인 rooms (the record if the player leaves)
  | { t: 'snap'; tick: number; state: string }
  | { t: 'speed'; x2: boolean }
  | { t: 'pause'; on: boolean }
  | { t: 'end'; won: boolean; conquered?: boolean; round: number; castleHp: number; sum?: GameSummary } // host: the castle result (+ summary for the records)
  | { t: 'summary'; sum: GameSummary } // answer to sum_req (a game ended by surrender / timeout)
  | { t: 'hb'; r?: number }; // heartbeat during a game: lets the room seal the elapsed ticks (no room clock); r: round

export type TurnCmd = [tick: number, cmd: Command];

export type ServerMsg =
  | { t: 'err'; code: 'full' | 'bad' | 'version' | 'maintenance' | 'gone' | 'oldroom' | 'daily'; msg: string } // daily: today's 오늘의 도전 (no watching until the day ends); version: my build is older (reload); oldroom: this room still plays an older build's game; gone: the room closed
  | { t: 'notice'; text: string } // server notice to everyone in the room (서버 패치 예고)
  | { t: 'chat'; line: ChatLine }
  | { t: 'chat_log'; lines: ChatLine[] }
  | { t: 'hello'; pid: string; code: string }
  | {
      t: 'lobby';
      code: string;
      host: string;
      started: boolean;
      players: LobbyPlayer[]; // seated players (online or holding the seat)
      spectators: number;
      priorityUntil: number; // after a game: until then only its players may sit (ms, 0 = none)
      priority: string[]; // those players' pids
      surrender: string[]; // pids that voted to surrender
      next?: string[]; // pids that voted for 다음 웨이브
      mode?: 4 | 'vs' | 'solo' | 'hex' | 'aug'; // 4인용 / 2인 경쟁 / 개인 / 축성 / 증강 개인 room
      easy?: true; // 난이도 쉬움
      daily?: string; // 오늘의 도전 room: the day
      party?: PartyMember[]; // 개인 모드 together: every member's game (넘겨 보기)
    }
  | { t: 'party'; go: number } // 개인 모드 together: your own game is in room `go` (sit there and start)
  | { t: 'start'; seed: number; mode?: 4 | 'vs' | 'solo' | 'hex' | 'aug'; easy?: true; daily?: 1 } // mode: the 4-player map / 2인 경쟁; easy: 난이도 쉬움; daily: 오늘의 도전 (keyed rolls)
  | { t: 'turn'; from?: number; upTo: number; cmds: TurnCmd[]; ck?: [number, string] } // from: the sealed edge before it (a gap = a missed turn); ck (spectators): the players' agreed state hash at a tick
  | { t: 'status'; speed: number; paused: boolean; pausedBy: string; pausedByPid: string; pauseLeftMs: number }
  | { t: 'snap_req' }
  | { t: 'sum_req' } // the game ended without a castle result: send the summary for the records
  | { t: 'load'; tick: number; state: string; cmds: TurnCmd[] }
  // late join / reconnect: the seed and every sealed command of the game (no snapshot needed)
  // late join / reconnect: the seed and every command, or (snap) the latest confirmed snapshot + the commands after it
  | { t: 'resume'; seed: number; upTo: number; cmds: TurnCmd[]; snap?: { tick: number; data: string }; mode?: 4 | 'vs' | 'solo' | 'hex' | 'aug'; easy?: true; daily?: 1 }
  | { t: 'reject'; reason: string }
  | { t: 'desync'; tick: number }
  | { t: 'afk'; until: number } // you sent no command for 3 rounds: act before `until` or lose the seat
  | { t: 'ended'; won: boolean; conquered?: boolean; round: number; reason?: EndReason };

/** Why a game ended without a castle result. */
export type EndReason = 'abandoned' | 'surrender' | 'timeout' | 'stuck';
