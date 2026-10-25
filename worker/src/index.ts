// Room server: one Durable Object per 4-letter room code. It never runs the sim:
// it keeps the lobby, seals ticks on a clock, orders and relays commands (lockstep),
// compares state hashes and brokers snapshots. Memory only during a game; one storage
// write (the result line) at the end.
//
// Free-plan budget per game: see docs/network.md.

import { DurableObject } from 'cloudflare:workers';
import { NET, type ClientMsg, type LobbyPlayer, type ServerMsg, type TurnCmd } from '../../src/net/protocol';
import type { Command } from '../../src/sim';

interface Env {
  ROOM: DurableObjectNamespace<Room>;
}

const TPS = 20;
const CMD_TYPES = new Set(['draw', 'place', 'store', 'merge', 'sell', 'upgrade', 'autoMerge']);
const ORIGINS = [/^https:\/\/([a-z0-9-]+\.)?samguk-td\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const teamOf = (seat: number) => (seat <= 2 ? 0 : 1);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/room\/([A-Z]{4})$/);
    if (!m) return new Response('samguk-td room server', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const origin = req.headers.get('Origin');
    if (origin && !ORIGINS.some((r) => r.test(origin))) return new Response('forbidden', { status: 403 });
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  },
};

interface Att {
  code: string;
  pid: string;
  nick: string;
  seat: number;
  ready: boolean;
  x2: boolean;
  joined: number;
}

interface Pending {
  tick: number;
  seq: number;
  cmd: Command;
}

export class Room extends DurableObject<Env> {
  private code = '';
  private started = false;
  private ended = false;
  private seed = 0;
  private players = new Map<string, { nick: string; seat: number }>(); // fixed at start
  private tickF = 0;
  private upTo = -1;
  private last = 0;
  private speed = 1;
  private paused = false;
  private pausedBy = '';
  private pauseUntil = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private pending: Pending[] = [];
  private seq = 0;
  private log: TurnCmd[] = []; // sealed commands since the last snapshot
  private snap: { tick: number; state: string } | null = null;
  private hashes = new Map<number, Map<string, string>>();
  private resyncing = false;
  private emptySince = 0;

  // ---------------------------------------------------------------- connect

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    this.code = url.pathname.slice(-4);
    const create = url.searchParams.get('create') === '1';
    const pid = (url.searchParams.get('pid') || crypto.randomUUID()).slice(0, 40);
    const nick = (url.searchParams.get('nick') || '').replace(/[<>&"]/g, '').trim().slice(0, 12) || '무명';

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const fail = (code: Extract<ServerMsg, { t: 'err' }>['code'], msg: string) => {
      this.send(server, { t: 'err', code, msg });
      server.close(4000, code);
      return new Response(null, { status: 101, webSocket: client });
    };

    const others = this.sockets().filter((w) => w !== server);
    const known = this.players.get(pid);
    if (create && (others.length > 0 || this.started)) return fail('exists', '이미 있는 방 코드');
    if (!create && others.length === 0 && !this.started) return fail('notfound', '방을 찾을 수 없음');
    if (this.started && !known) return fail('started', '이미 시작한 방');
    if (others.length >= NET.maxPlayers) return fail('full', '방이 가득 참');

    // same player reconnecting: drop the old socket, keep the seat
    let prev: Att | undefined;
    for (const w of others) {
      const a = this.att(w);
      if (a?.pid === pid) {
        prev = a;
        w.close(4001, 'replaced');
      }
    }
    const att: Att = {
      code: this.code,
      pid,
      nick: known?.nick ?? nick,
      seat: known?.seat ?? prev?.seat ?? 0,
      ready: prev?.ready ?? false,
      x2: false,
      joined: prev?.joined ?? Date.now(),
    };
    server.serializeAttachment(att);
    this.send(server, { t: 'hello', pid, code: this.code });
    if (this.started) {
      // reconnect: latest snapshot + every sealed command since then
      this.send(server, { t: 'resume', seed: this.seed, upTo: this.upTo, snap: this.snap, cmds: this.log });
      this.sendStatus();
    }
    this.sendLobby();
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------------------------------------------------------------- messages

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== 'string' || data.length > 900_000) return;
    let m: ClientMsg;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    const a = this.att(ws);
    if (!a) return;
    this.code ||= a.code; // after waking from hibernation (lobby)
    switch (m.t) {
      case 'seat': {
        if (this.started) return;
        const seat = m.seat | 0;
        if (seat < 0 || seat > 4) return;
        if (seat && this.online().some((o) => o.pid !== a.pid && o.seat === seat)) return;
        this.update(ws, { seat, ready: false });
        return this.sendLobby();
      }
      case 'ready':
        if (this.started) return;
        this.update(ws, { ready: !!m.on && a.seat > 0 });
        return this.sendLobby();
      case 'start': {
        if (this.started || a.pid !== this.hostPid()) return;
        const on = this.online();
        if (!on.length || on.some((o) => !o.seat || !o.ready)) {
          return this.send(ws, { t: 'reject', reason: '모두 자리에 앉고 준비해야 시작' });
        }
        return this.startGame(on);
      }
      case 'cmd': {
        if (!this.started || this.ended || !a.seat) return;
        const cmd = m.cmd as Command & { seat?: number };
        if (!cmd || !CMD_TYPES.has(cmd.t)) return;
        if (cmd.seat && teamOf(cmd.seat) !== teamOf(a.seat)) return this.send(ws, { t: 'reject', reason: '다른 팀 명령' });
        cmd.seat = a.seat as 1 | 2 | 3 | 4; // the room decides who sent it
        const want = Number.isInteger(m.tick) ? m.tick : 0;
        const tick = Math.min(Math.max(want, this.upTo + 1), this.upTo + NET.maxAhead);
        this.pending.push({ tick, seq: this.seq++, cmd });
        return;
      }
      case 'hash':
        return this.onHash(a, m.tick | 0, String(m.h).slice(0, 16));
      case 'snap': {
        if (!this.started || a.pid !== this.hostPid() || typeof m.state !== 'string') return;
        const tick = m.tick | 0;
        this.snap = { tick, state: m.state };
        this.log = this.log.filter(([t]) => t >= tick);
        if (this.resyncing) {
          this.resyncing = false;
          for (const w of this.sockets()) {
            if (w !== ws) this.send(w, { t: 'load', tick, state: m.state, cmds: this.log });
          }
        }
        return;
      }
      case 'speed':
        this.update(ws, { x2: !!m.x2 });
        this.recomputeSpeed();
        return this.sendLobby();
      case 'pause':
        if (!this.started) return;
        if (m.on && !this.paused) {
          this.paused = true;
          this.pausedBy = a.nick;
          this.pauseUntil = Date.now() + NET.pauseMaxMs;
        } else if (!m.on && this.paused) {
          this.paused = false;
          this.last = Date.now();
        }
        return this.sendStatus();
      case 'end':
        if (!this.started || this.ended || a.pid !== this.hostPid()) return;
        return this.endGame(!!m.won, m.round | 0, m.castleHp | 0);
    }
  }

  async webSocketClose(ws: WebSocket) {
    this.onLeave(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.onLeave(ws);
  }

  private onLeave(ws: WebSocket) {
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
    this.recomputeSpeed();
    this.sendLobby(ws);
  }

  // ---------------------------------------------------------------- game clock

  private startGame(on: Att[]) {
    this.started = true;
    this.seed = crypto.getRandomValues(new Uint32Array(1))[0];
    for (const p of on) this.players.set(p.pid, { nick: p.nick, seat: p.seat });
    this.tickF = 0;
    this.upTo = -1;
    this.last = Date.now();
    this.broadcast({ t: 'start', seed: this.seed });
    this.sendLobby();
    this.timer = setInterval(() => this.turn(), NET.turnMs);
  }

  private turn() {
    const now = Date.now();
    if (this.paused) {
      if (now < this.pauseUntil) {
        this.last = now;
        return;
      }
      this.paused = false; // max pause reached
      this.sendStatus();
    }
    this.tickF += ((now - this.last) * TPS * this.speed) / 1000;
    this.last = now;
    const sealed = Math.floor(this.tickF) - 1; // ticks 0..sealed are final
    if (sealed > this.upTo) {
      const batch = this.pending.filter((p) => p.tick <= sealed).sort((x, y) => x.tick - y.tick || x.seq - y.seq);
      this.pending = this.pending.filter((p) => p.tick > sealed);
      this.upTo = sealed;
      const cmds: TurnCmd[] = batch.map((p) => [p.tick, p.cmd]);
      this.log.push(...cmds);
      this.broadcast({ t: 'turn', upTo: sealed, cmds }); // one message per turn, all commands batched
    }
    if (this.online().length === 0) {
      if (!this.emptySince) this.emptySince = now;
      else if (now - this.emptySince > NET.emptyGraceMs) this.stopClock();
    } else this.emptySince = 0;
  }

  private stopClock() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async endGame(won: boolean, round: number, castleHp: number) {
    this.ended = true;
    this.stopClock();
    this.broadcast({ t: 'ended', won, round });
    // the only storage write of a game: one result row
    await this.ctx.storage.put(`result:${Date.now()}`, {
      code: this.code,
      won,
      round,
      castleHp,
      ticks: this.upTo + 1,
      players: [...this.players.values()].map((p) => `${p.seat}:${p.nick}`).join(','),
    });
  }

  private recomputeSpeed() {
    const seated = this.online().filter((o) => o.seat > 0);
    const want = seated.length > 0 && seated.every((o) => o.x2) ? 2 : 1;
    if (want !== this.speed) {
      this.tickF += ((Date.now() - this.last) * TPS * this.speed) / 1000;
      this.last = Date.now();
      this.speed = want;
      this.sendStatus();
    }
  }

  // ---------------------------------------------------------------- desync check

  private onHash(a: Att, tick: number, h: string) {
    if (!this.started || !a.seat) return;
    let row = this.hashes.get(tick);
    if (!row) this.hashes.set(tick, (row = new Map()));
    row.set(a.pid, h);
    const seated = this.online().filter((o) => o.seat > 0);
    if (row.size < seated.length) return;
    this.hashes.delete(tick);
    for (const t of this.hashes.keys()) if (t < tick - NET.hashEvery * 5) this.hashes.delete(t);
    if (new Set(row.values()).size > 1 && !this.resyncing) {
      this.resyncing = true;
      this.broadcast({ t: 'desync', tick });
      const host = this.sockets().find((w) => this.att(w)?.pid === this.hostPid());
      if (host) this.send(host, { t: 'snap_req' });
      else this.resyncing = false;
    }
  }

  // ---------------------------------------------------------------- helpers

  private sockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN);
  }

  private att(ws: WebSocket): Att | undefined {
    return ws.deserializeAttachment() as Att | undefined;
  }

  private online(except?: WebSocket): Att[] {
    return this.sockets()
      .filter((w) => w !== except)
      .map((w) => this.att(w))
      .filter((a): a is Att => !!a);
  }

  private update(ws: WebSocket, patch: Partial<Att>) {
    ws.serializeAttachment({ ...this.att(ws), ...patch });
  }

  /** Host = the online player who joined first (moves on automatically when they leave). */
  private hostPid(except?: WebSocket): string {
    const on = this.online(except).filter((a) => !this.started || this.players.has(a.pid));
    on.sort((x, y) => x.joined - y.joined);
    return on[0]?.pid ?? '';
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* closed */
    }
  }

  private broadcast(msg: ServerMsg, except?: WebSocket) {
    const s = JSON.stringify(msg);
    for (const w of this.sockets()) {
      if (w === except) continue;
      try {
        w.send(s);
      } catch {
        /* closed */
      }
    }
  }

  private sendStatus() {
    this.broadcast({
      t: 'status',
      speed: this.speed,
      paused: this.paused,
      pausedBy: this.pausedBy,
      pauseLeftMs: this.paused ? Math.max(0, this.pauseUntil - Date.now()) : 0,
    });
  }

  private sendLobby(except?: WebSocket) {
    const on = this.online(except);
    const players: LobbyPlayer[] = on.map((a) => ({ pid: a.pid, nick: a.nick, seat: a.seat, ready: a.ready, online: true, x2: a.x2 }));
    if (this.started) {
      for (const [pid, p] of this.players) {
        if (!on.some((a) => a.pid === pid)) players.push({ pid, nick: p.nick, seat: p.seat, ready: true, online: false, x2: false });
      }
    }
    this.broadcast({ t: 'lobby', code: this.code, host: this.hostPid(except), started: this.started, players }, except);
  }
}
