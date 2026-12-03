// WebSocket link to a room (DOM-free: runs in the browser and in Node for tests).

import type { Command } from '../sim';
import { BUILD_ID } from './version';
import { NET, ROOM_CODE, type ClientMsg, type LobbyPlayer, type PartyMember, type ServerMsg, roomMode, seatsOfMode, type RoomMode } from './protocol';

export interface LinkOptions {
  server: string; // ws(s)://host
  nick: string;
  pid: string;
  uid?: string; // secret browser id (records); the room only publishes a hash of it
  token?: string; // account session token (signed by the room server): the account's nickname and records
  room?: number; // 방 1-4
}

export class RoomLink {
  ws: WebSocket | null = null;
  code = ROOM_CODE;
  pid: string;
  spectators = 0;
  priorityUntil = 0; // after a game: until then only its players may sit
  priority: string[] = []; // those players' pids
  surrender: string[] = []; // pids voting to surrender
  next: string[] = []; // pids voting for 다음 웨이브
  afkUntil = 0; // AFK warning: act before this or lose the seat
  host = '';
  started = false;
  mode: RoomMode = 2; // 2인 협동 / 2인 경쟁 / 4인 협동 (the host sets it before a game)
  easy = false; // 난이도 쉬움 (the host sets it before a game)
  daily = ''; // 오늘의 도전 room: its day ('' = not one)
  party: PartyMember[] = []; // 개인 모드 together: every member's game (넘겨 보기; [] = alone)
  players: LobbyPlayer[] = [];
  speed = NET.speedBase;
  paused = false;
  pausedBy = '';
  pausedByPid = '';
  pauseLeftMs = 0;
  closed = false;
  onMessage: (m: ServerMsg) => void = () => {};
  onClose: (reason: string) => void = () => {};

  constructor(private opt: LinkOptions) {
    this.pid = opt.pid;
  }

  connect() {
    const q = new URLSearchParams({ pid: this.pid, nick: this.opt.nick, v: BUILD_ID, u: this.opt.uid ?? '', t: this.opt.token ?? '', room: String(this.opt.room ?? 1) });
    const ws = new WebSocket(`${this.opt.server}/room?${q}`);
    this.ws = ws;
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as ServerMsg;
      if (m.t === 'lobby') {
        this.host = m.host;
        this.started = m.started;
        this.players = m.players;
        this.spectators = m.spectators;
        this.priorityUntil = m.priorityUntil;
        this.priority = m.priority;
        this.surrender = m.surrender;
        this.next = m.next ?? [];
        this.mode = roomMode(m.mode);
        this.easy = !!m.easy;
        this.daily = m.daily ?? '';
        this.party = m.party ?? [];
        if (!this.seated) this.afkUntil = 0;
      } else if (m.t === 'status') {
        this.speed = m.speed;
        this.paused = m.paused;
        this.pausedBy = m.pausedBy;
        this.pausedByPid = m.pausedByPid;
        this.pauseLeftMs = m.pauseLeftMs;
      } else if (m.t === 'start') this.started = true;
      else if (m.t === 'afk') this.afkUntil = m.until;
      else if (m.t === 'ended') this.afkUntil = 0;
      this.onMessage(m);
    };
    ws.onclose = (e) => {
      if (this.ws === ws) this.onClose(e.reason || String(e.code));
    };
  }

  close() {
    this.closed = true;
    this.ws?.close(1000, 'leave');
  }

  lastSentAt = 0; // any message to the room (the host's heartbeat cadence counts it)

  get isHost() {
    return this.host === this.pid;
  }

  get me(): LobbyPlayer | undefined {
    return this.players.find((p) => p.pid === this.pid);
  }

  /** Seated in the current game / room (else: waiting or spectating). */
  get seated(): boolean {
    return (this.me?.seat ?? 0) > 0;
  }

  /** Empty seats I may click now (first click wins; the room has the last word). */
  freeSeats(now = Date.now()): number[] {
    if (now < this.priorityUntil && !this.priority.includes(this.pid)) return [];
    return [1, 2, 3, 4].slice(0, seatsOfMode(this.mode)).filter((s) => !this.players.some((p) => p.seat === s));
  }

  get open() {
    return this.ws?.readyState === 1;
  }

  send(m: ClientMsg) {
    this.lastSentAt = Date.now();
    if (this.open) this.ws!.send(JSON.stringify(m));
  }

  sendCmd(cmd: Command, tick: number, round?: number) {
    this.afkUntil = 0; // any game command answers an AFK warning
    this.send({ t: 'cmd', tick, cmd, r: round });
  }
}
