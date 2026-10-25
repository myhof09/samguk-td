// WebSocket link to a room (DOM-free: runs in the browser and in Node for tests).

import type { Command } from '../sim';
import type { ClientMsg, LobbyPlayer, ServerMsg } from './protocol';

export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O (look like 1/0)

export function randomCode(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  return s;
}

export interface LinkOptions {
  server: string; // ws(s)://host
  code: string;
  nick: string;
  pid: string;
  create: boolean;
}

export class RoomLink {
  ws: WebSocket | null = null;
  code: string;
  pid: string;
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
    this.code = opt.code;
    this.pid = opt.pid;
  }

  connect(create = this.opt.create) {
    const q = new URLSearchParams({ pid: this.pid, nick: this.opt.nick });
    if (create) q.set('create', '1');
    const ws = new WebSocket(`${this.opt.server}/room/${this.code}?${q}`);
    this.ws = ws;
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as ServerMsg;
      if (m.t === 'lobby') {
        this.host = m.host;
        this.started = m.started;
        this.players = m.players;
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
