// Wire protocol shared by the browser client and the room Durable Object (worker/).
// JSON text frames. The server never runs the sim; it orders and relays commands.

import type { Command } from '../sim';

export const NET = {
  turnMs: 150, // the room seals ticks and broadcasts one batch this often
  inputDelay: 3, // commands are tagged for (client tick + inputDelay)
  maxAhead: 40, // a command tick further ahead than this is clamped
  hashEvery: 200, // every client sends a state hash at ticks divisible by this
  snapEvery: 1200, // the host uploads a full snapshot this often (for reconnects)
  pauseMaxMs: 60_000,
  emptyGraceMs: 120_000, // a started room with nobody online stops after this
  maxPlayers: 8, // sockets per room (4 seats + spectators waiting in the lobby)
  lobbyIdleMs: 5 * 60_000, // the lobby-list socket closes after this long without user input
  emptyRoomMs: 2 * 60_000, // listed rooms with nobody connected disappear after this
};

export const SEAT_NAMES = ['', 'A1', 'A2', 'B1', 'B2'];

export interface LobbyPlayer {
  pid: string;
  nick: string;
  seat: number; // 0 = no seat, 1..4 = A1 A2 B1 B2
  ready: boolean;
  online: boolean;
  x2: boolean;
}

/** One entry of the public room list (Lobby DO). */
export interface RoomInfo {
  code: string;
  title: string;
  locked: boolean; // password
  players: number; // connected players (seats: 4)
  playing: boolean; // 게임 중
  emptySince: number; // ms timestamp, 0 = somebody is connected
}

/** Room DO -> Lobby DO, only when something changed. */
export type RoomUpdate = Omit<RoomInfo, 'emptySince'> & { closed: boolean };

export type LobbyMsg = { t: 'rooms'; rooms: RoomInfo[] };

export type ClientMsg =
  | { t: 'setup'; title: string; pw: string } // creator only: room title and optional password
  | { t: 'auth'; pw: string } // answer to need_pw
  | { t: 'seat'; seat: number }
  | { t: 'ready'; on: boolean }
  | { t: 'start' }
  | { t: 'cmd'; tick: number; cmd: Command }
  | { t: 'hash'; tick: number; h: string }
  | { t: 'snap'; tick: number; state: string }
  | { t: 'speed'; x2: boolean }
  | { t: 'pause'; on: boolean }
  | { t: 'end'; won: boolean; round: number; castleHp: number };

export type TurnCmd = [tick: number, cmd: Command];

export type ServerMsg =
  | { t: 'err'; code: 'exists' | 'notfound' | 'full' | 'started' | 'bad' | 'badpw'; msg: string }
  | { t: 'need_pw' }
  | { t: 'hello'; pid: string; code: string }
  | { t: 'lobby'; code: string; host: string; started: boolean; players: LobbyPlayer[] }
  | { t: 'start'; seed: number }
  | { t: 'turn'; upTo: number; cmds: TurnCmd[] }
  | { t: 'status'; speed: number; paused: boolean; pausedBy: string; pauseLeftMs: number }
  | { t: 'snap_req' }
  | { t: 'load'; tick: number; state: string; cmds: TurnCmd[] }
  | { t: 'resume'; seed: number; upTo: number; snap: { tick: number; state: string } | null; cmds: TurnCmd[] }
  | { t: 'reject'; reason: string }
  | { t: 'desync'; tick: number }
  | { t: 'ended'; won: boolean; round: number };
