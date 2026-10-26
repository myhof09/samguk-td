// Wire protocol shared by the browser client and the room Durable Object (worker/).
// JSON text frames. The server never runs the sim; it orders and relays commands.
// Single-room mode: there is exactly one game room ('MAIN'); 4 seats, up to 30 spectators.

import type { Command } from '../sim';

export const ROOM_CODE = 'MAIN';

export const NET = {
  turnMs: 150, // the room seals ticks and broadcasts one batch this often
  inputDelay: 3, // commands are tagged for (client tick + inputDelay)
  maxAhead: 40, // a command tick further ahead than this is clamped
  hashEvery: 200, // every seated player sends a state hash at ticks divisible by this
  pauseMaxMs: 60_000,
  pausesPerGame: 3, // per player; the host can always unpause
  seats: 4,
  maxSpectators: 30, // sockets without a seat
  seatHoldMs: 60_000, // a player who drops mid-game keeps the seat this long
  offerMs: 20_000, // after a game: a queued spectator has this long to accept a seat
  emptyGraceMs: 120_000, // a game with nobody online stops after this
  lobbyIdleMs: 5 * 60_000, // the lobby-status socket closes after this long without user input
  chatMax: 200, // characters per player chat message
  chatEveryMs: 1000, // player chat rate limit
  specChatMax: 60, // spectator chat: short lines
  specChatEveryMs: 3000, // spectator chat: 1 line per 3 s per person
  chatKeep: 50, // lines a room keeps in memory for (re)connecting people
};

export const SEAT_NAMES = ['', 'A1', 'A2', 'B1', 'B2'];

export interface LobbyPlayer {
  pid: string;
  nick: string;
  seat: number; // 0 = no seat (waiting / spectator), 1..4 = A1 A2 B1 B2
  ready: boolean;
  online: boolean;
  x2: boolean;
  pausesLeft?: number; // in game
}

export interface QueueEntry {
  pid: string;
  nick: string;
  offerUntil: number; // ms timestamp of a pending seat offer, 0 = waiting in line
}

/** Room status pushed to the lobby screen (Lobby DO). */
export interface RoomInfo {
  playing: boolean;
  seated: number; // players in seats (online or holding)
  freeSeats: number; // takeable right now (seats minus seated minus pending offers)
  spectators: number;
  queue: number;
}

export type LobbyMsg = { t: 'room'; room: RoomInfo };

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
  | { t: 'chat'; text: string; team: boolean } // team: only my team (needs a seat)
  | { t: 'seat'; seat: number }
  | { t: 'ready'; on: boolean }
  | { t: 'start' }
  | { t: 'queue'; on: boolean } // spectator: "다음 판 참가" (first come, first served)
  | { t: 'accept'; on: boolean } // answer to a seat offer (between games, or at a round start mid-game)
  | { t: 'surrender'; on: boolean } // vote; passes with a majority of the connected players
  | { t: 'afk_ok' } // "여기 있어요" after an AFK warning
  | { t: 'cmd'; tick: number; cmd: Command }
  | { t: 'hash'; tick: number; h: string }
  | { t: 'snap'; tick: number; state: string }
  | { t: 'speed'; x2: boolean }
  | { t: 'pause'; on: boolean }
  | { t: 'end'; won: boolean; round: number; castleHp: number };

export type TurnCmd = [tick: number, cmd: Command];

export type ServerMsg =
  | { t: 'err'; code: 'full' | 'bad' | 'version'; msg: string } // version: this client is an older / newer build
  | { t: 'chat'; line: ChatLine }
  | { t: 'chat_log'; lines: ChatLine[] }
  | { t: 'hello'; pid: string; code: string }
  | {
      t: 'lobby';
      code: string;
      host: string;
      started: boolean;
      players: LobbyPlayer[]; // seated players (and, before a game, everyone in the room)
      spectators: number;
      queue: QueueEntry[];
      autoStartAt: number; // all 4 seats filled: the game starts at this time (0 = no countdown)
      surrender: string[]; // pids that voted to surrender
    }
  | { t: 'start'; seed: number }
  | { t: 'turn'; upTo: number; cmds: TurnCmd[] }
  | { t: 'status'; speed: number; paused: boolean; pausedBy: string; pausedByPid: string; pauseLeftMs: number }
  | { t: 'snap_req' }
  | { t: 'load'; tick: number; state: string; cmds: TurnCmd[] }
  // late join / reconnect: the seed and every sealed command of the game (no snapshot needed)
  | { t: 'resume'; seed: number; upTo: number; cmds: TurnCmd[] }
  | { t: 'reject'; reason: string }
  | { t: 'desync'; tick: number }
  | { t: 'afk'; until: number } // you sent no command for 3 rounds: act before `until` or lose the seat
  | { t: 'ended'; won: boolean; round: number; reason?: EndReason };

/** Why a game ended without a castle result. */
export type EndReason = 'abandoned' | 'surrender' | 'timeout' | 'stuck';
