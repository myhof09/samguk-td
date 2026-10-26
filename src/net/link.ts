// WebSocket link to a room (DOM-free: runs in the browser and in Node for tests).

import type { Command } from '../sim';
import { ROOM_CODE, type ClientMsg, type LobbyPlayer, type QueueEntry, type ServerMsg } from './protocol';

export interface LinkOptions {
  server: string; // ws(s)://host
  nick: string;
  pid: string;
}

export class RoomLink {
  ws: WebSocket | null = null;
  code = ROOM_CODE;
  pid: string;
  spectators = 0;
  queue: QueueEntry[] = [];
  host = '';
  started = false;
  players: LobbyPlayer[] = [];
  speed = 1;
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
    const q = new URLSearchParams({ pid: this.pid, nick: this.opt.nick });
    const ws = new WebSocket(`${this.opt.server}/room?${q}`);
    this.ws = ws;
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as ServerMsg;
      if (m.t === 'lobby') {
        this.host = m.host;
        this.started = m.started;
        this.players = m.players;
        this.spectators = m.spectators;
        this.queue = m.queue;
      } else if (m.t === 'status') {
        this.speed = m.speed;
        this.paused = m.paused;
        this.pausedBy = m.pausedBy;
        this.pausedByPid = m.pausedByPid;
        this.pauseLeftMs = m.pauseLeftMs;
      } else if (m.t === 'start') this.started = true;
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

  get myQueue(): QueueEntry | undefined {
    return this.queue.find((q) => q.pid === this.pid);
  }

  get open() {
    return this.ws?.readyState === 1;
  }

  send(m: ClientMsg) {
    if (this.open) this.ws!.send(JSON.stringify(m));
  }

  sendCmd(cmd: Command, tick: number) {
    this.send({ t: 'cmd', tick, cmd });
  }
}
