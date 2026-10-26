// Room server, single-room mode: exactly one game room (Durable Object 'MAIN'). It never runs the
// sim: it keeps the seats, seals ticks on a clock, orders and relays commands (lockstep), compares
// the players' state hashes and keeps the game's full command log in memory, so a spectator who
// joins mid-game gets seed + log and fast-forwards locally. 4 seats, up to 30 spectators; a queue
// for the next game with seat offers. One storage write (the result line) per game.
// Lobby: one Durable Object pushing the room status to browsers on the start screen.
//
// Free-plan numbers: see docs/network.md (one room cannot exceed the daily DO duration).

import { DurableObject } from 'cloudflare:workers';
import {
  answerOffer,
  freeSeats,
  hostOf,
  isAfk,
  queueOf,
  readyVotePasses,
  refreshOffers,
  roundAtTick,
  RULES,
  surrenderPasses,
  takeSeat,
  watchdogReason,
  type Member,
} from '../../src/net/seats';
import { NET, ROOM_CODE, type EndReason, type ChatLine, type ClientMsg, type LobbyMsg, type LobbyPlayer, type RoomInfo, type ServerMsg, type TurnCmd } from '../../src/net/protocol';
import { BUILD_ID } from '../../src/net/version';
import type { Command } from '../../src/sim';

interface Env {
  ROOM: DurableObjectNamespace<Room>;
  LOBBY: DurableObjectNamespace<Lobby>;
}

const TPS = 20;
const CMD_TYPES = new Set(['draw', 'place', 'store', 'merge', 'keep', 'sell', 'upgrade', 'autoMerge']);
const ORIGINS = [/^https:\/\/([a-z0-9-]+\.)?samguk-td\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const teamOf = (seat: number) => (seat <= 2 ? 0 : 1);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const room = url.pathname === '/room';
    const lobby = url.pathname === '/lobby';
    if (!room && !lobby) return new Response('samguk-td room server', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const origin = req.headers.get('Origin');
    if (origin && !ORIGINS.some((r) => r.test(origin))) return new Response('forbidden', { status: 403 });
    if (lobby) return env.LOBBY.get(env.LOBBY.idFromName('main')).fetch(req);
    return env.ROOM.get(env.ROOM.idFromName(ROOM_CODE)).fetch(req);
  },
};

/** Per-socket state (survives hibernation between games). */
interface Att extends Member {
  ready: boolean;
  x2: boolean;
  lastChat: number;
  inGame?: boolean; // connected while a game ran (watchdog: a game lost with the object's memory)
}

interface Player {
  nick: string;
  seat: number;
  pauses: number;
  goneAt: number; // 0 = online; else when the socket dropped (seat held for NET.seatHoldMs)
}

interface Pending {
  tick: number;
  seq: number;
  cmd: Command;
}

export class Room extends DurableObject<Env> {
  private started = false;
  private seed = 0;
  private players = new Map<string, Player>(); // fixed at start (seat holders)
  private tickF = 0;
  private upTo = -1;
  private last = 0;
  private speed = 1;
  private paused = false;
  private pausedBy = '';
  private pausedByPid = '';
  private pauseUntil = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private offerTimer: ReturnType<typeof setTimeout> | null = null;
  private pending: Pending[] = [];
  private seq = 0;
  private log: TurnCmd[] = []; // every sealed command of the current game (late join, reconnect)
  private hashes = new Map<number, Map<string, string>>();
  private resyncing = false;
  private emptySince = 0;
  private lastNotice = '';
  private chat: ChatLine[] = [];
  private autoStartAt = 0;
  private autoStartTimer: ReturnType<typeof setTimeout> | null = null;
  private startedAt = 0;
  private lastProgressAt = 0;
  private lastRound = 0;
  private lastCmd = new Map<string, number>(); // pid -> sealed tick of the player's last command (AFK)
  private afkUntil = new Map<string, number>(); // pid -> AFK warning deadline
  private surrender = new Set<string>(); // pids voting to surrender
  private freed = new Set<number>(); // seats freed during the game (AFK / dropped): offered at round starts

  // ---------------------------------------------------------------- connect

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const pid = (url.searchParams.get('pid') || crypto.randomUUID()).slice(0, 40);
    const nick = (url.searchParams.get('nick') || '').replace(/[<>&"]/g, '').trim().slice(0, 12) || '무명';
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);

    // same person reconnecting (other tab / dropped socket): replace the old socket
    let prev: Att | undefined;
    for (const w of this.sockets()) {
      if (w === server) continue;
      const a = this.att(w);
      if (a?.pid === pid) {
        prev = a;
        this.update(w, { pid: '' }); // the old socket no longer counts
        w.close(4001, 'replaced');
      }
    }
    const holder = this.players.get(pid);
    // another build: refuse (protocol / sim must match), except a player of the running game (keeps playing it)
    const v = url.searchParams.get('v') ?? '';
    if (v !== BUILD_ID && !holder) {
      this.send(server, { t: 'err', code: 'version', msg: '새 버전이 있습니다. 새로고침해 주세요' });
      server.close(4004, 'version');
      return new Response(null, { status: 101, webSocket: client });
    }
    const att: Att = {
      pid,
      nick: holder?.nick ?? prev?.nick ?? nick,
      seat: holder ? holder.seat : this.started ? 0 : (prev?.seat ?? 0),
      joined: prev?.joined ?? Date.now(),
      queuedAt: prev?.queuedAt ?? 0,
      offerUntil: prev?.offerUntil ?? 0,
      ready: prev?.ready ?? false,
      x2: false,
      lastChat: 0,
      inGame: this.started,
    };
    if (!att.seat && this.spectatorCount(server) >= NET.maxSpectators) {
      this.send(server, { t: 'err', code: 'full', msg: `관전자는 ${NET.maxSpectators}명까지예요` });
      server.close(4000, 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    server.serializeAttachment(att);
    if (holder) holder.goneAt = 0;
    this.send(server, { t: 'hello', pid, code: ROOM_CODE });
    this.sendChatLog(server, att);
    if (this.started) {
      this.send(server, { t: 'resume', seed: this.seed, upTo: this.upTo, cmds: this.log });
      this.sendStatus();
    }
    this.changed();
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
    if (!a?.pid) return;
    const now = Date.now();
    switch (m.t) {
      case 'chat': {
        const spec = !a.seat;
        const text = String(m.text ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, spec ? NET.specChatMax : NET.chatMax);
        if (!text) return;
        const every = spec ? NET.specChatEveryMs : NET.chatEveryMs;
        if (now - a.lastChat < every) return this.send(ws, { t: 'reject', reason: `채팅은 ${every / 1000}초에 한 번만 보낼 수 있어요` });
        this.update(ws, { lastChat: now });
        const line: ChatLine = { nick: a.nick, seat: a.seat, team: m.team && a.seat ? teamOf(a.seat) : -1, spec, text, at: now };
        this.chat.push(line);
        if (this.chat.length > NET.chatKeep) this.chat.shift();
        const msg = JSON.stringify({ t: 'chat', line } satisfies ServerMsg);
        for (const w of this.sockets()) {
          const wa = this.att(w);
          if (!wa?.pid || !this.canRead(wa, line)) continue;
          try {
            w.send(msg);
          } catch {
            /* closed */
          }
        }
        return;
      }
      case 'seat': {
        if (this.started) return;
        const ms = this.members();
        const me = ms.find((x) => x.pid === a.pid)!;
        if (!takeSeat(ms, me, m.seat | 0, now)) return this.send(ws, { t: 'reject', reason: '그 자리는 앉을 수 없어요 (다음 판 대기열 우선)' });
        this.update(ws, { seat: me.seat, ready: false, queuedAt: me.queuedAt, offerUntil: me.offerUntil });
        this.maybeStart();
        return this.changed();
      }
      case 'ready':
        if (this.started) return;
        this.update(ws, { ready: !!m.on && a.seat > 0 });
        this.maybeStart();
        return this.changed();
      case 'queue': {
        if (a.seat) return;
        this.update(ws, { queuedAt: m.on ? a.queuedAt || now : 0, offerUntil: m.on ? a.offerUntil : 0 });
        if (!this.started) this.offerSeats();
        return this.changed();
      }
      case 'accept': {
        const ms = this.members();
        const me = ms.find((x) => x.pid === a.pid)!;
        if (!answerOffer(ms, me, !!m.on, now, this.started ? this.blockedSeats() : this.heldSeats())) return;
        this.update(ws, { seat: me.seat, ready: false, queuedAt: me.queuedAt, offerUntil: me.offerUntil });
        if (this.started && me.seat) {
          // mid-game: joins the running game (its sim is already in step: it spectated)
          this.players.set(me.pid, { nick: me.nick, seat: me.seat, pauses: 0, goneAt: 0 });
          this.lastCmd.set(me.pid, this.upTo);
          this.freed.delete(me.seat);
        }
        if (!this.started) {
          this.offerSeats();
          this.maybeStart();
        }
        return this.changed();
      }
      case 'start':
        return; // games start by ready vote (2+ players) or 10 s after all 4 seats are filled
      case 'surrender': {
        if (!this.started || !this.players.has(a.pid)) return;
        if (m.on) this.surrender.add(a.pid);
        else this.surrender.delete(a.pid);
        const connected = this.online().filter((o) => this.players.has(o.pid)).map((o) => o.pid);
        const votes = connected.filter((pid) => this.surrender.has(pid)).length;
        if (surrenderPasses(votes, connected.length)) return this.endGame(false, roundAtTick(this.upTo), 0, 'surrender');
        return this.changed();
      }
      case 'afk_ok':
        if (!this.players.has(a.pid)) return;
        this.lastCmd.set(a.pid, this.upTo);
        this.afkUntil.delete(a.pid);
        return;
      case 'cmd': {
        if (!this.started || !a.seat || !this.players.has(a.pid)) return;
        const cmd = m.cmd as Command & { seat?: number };
        if (!cmd || !CMD_TYPES.has(cmd.t)) return;
        if (cmd.seat && teamOf(cmd.seat) !== teamOf(a.seat)) return this.send(ws, { t: 'reject', reason: '다른 팀 명령' });
        cmd.seat = a.seat as 1 | 2 | 3 | 4; // the room decides who sent it
        this.lastCmd.set(a.pid, this.upTo);
        this.afkUntil.delete(a.pid);
        const want = Number.isInteger(m.tick) ? m.tick : 0;
        const tick = Math.min(Math.max(want, this.upTo + 1), this.upTo + NET.maxAhead);
        this.pending.push({ tick, seq: this.seq++, cmd });
        return;
      }
      case 'hash':
        return this.onHash(a, m.tick | 0, String(m.h).slice(0, 16));
      case 'snap': {
        if (!this.started || a.pid !== this.hostPid() || typeof m.state !== 'string' || !this.resyncing) return;
        this.resyncing = false;
        const tick = m.tick | 0;
        const cmds = this.log.filter(([t]) => t >= tick);
        for (const w of this.sockets()) if (w !== ws) this.send(w, { t: 'load', tick, state: m.state, cmds });
        return;
      }
      case 'speed':
        if (!a.seat) return;
        this.update(ws, { x2: !!m.x2 });
        this.recomputeSpeed();
        return this.changed();
      case 'pause':
        if (!this.started) return;
        if (m.on && !this.paused) {
          const p = this.players.get(a.pid);
          if (!p) return;
          if (p.pauses >= NET.pausesPerGame) return this.send(ws, { t: 'reject', reason: `일시정지는 한 게임에 ${NET.pausesPerGame}번까지예요` });
          p.pauses++;
          this.paused = true;
          this.pausedBy = a.nick;
          this.pausedByPid = a.pid;
          this.pauseUntil = now + NET.pauseMaxMs;
        } else if (!m.on && this.paused) {
          if (a.pid !== this.pausedByPid && a.pid !== this.hostPid()) return this.send(ws, { t: 'reject', reason: '일시정지한 사람이나 방장만 해제할 수 있어요' });
          this.paused = false;
          this.last = now;
        }
        this.changed();
        return this.sendStatus();
      case 'end':
        if (!this.started || a.pid !== this.hostPid()) return;
        return this.endGame(!!m.won, m.round | 0, m.castleHp | 0);
      default:
        return;
    }
  }

  async webSocketClose(ws: WebSocket) {
    this.onLeave(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.onLeave(ws);
  }

  private onLeave(ws: WebSocket) {
    const a = this.att(ws);
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
    if (a?.pid && this.started) {
      const p = this.players.get(a.pid);
      if (p && !this.online(ws).some((o) => o.pid === a.pid)) p.goneAt = Date.now(); // seat held for seatHoldMs
    }
    if (!this.started) {
      this.offerSeats(ws);
      this.maybeStart(ws);
    }
    this.recomputeSpeed(ws);
    this.changed(ws);
  }

  // ---------------------------------------------------------------- game clock

  /** Ready vote (2+ seated, all ready) starts now; 4 seats filled starts after RULES.autoStartMs. */
  private maybeStart(except?: WebSocket) {
    if (this.started) return;
    const seated = this.online(except).filter((o) => o.seat > 0);
    if (readyVotePasses(seated)) return this.startGame(seated);
    if (seated.length === NET.seats) {
      if (this.autoStartTimer) return;
      this.autoStartAt = Date.now() + RULES.autoStartMs;
      this.autoStartTimer = setTimeout(() => {
        this.autoStartTimer = null;
        this.autoStartAt = 0;
        const full = this.online().filter((o) => o.seat > 0);
        if (!this.started && full.length === NET.seats) this.startGame(full);
        else this.changed();
      }, RULES.autoStartMs);
    } else this.cancelAutoStart();
  }

  private cancelAutoStart() {
    if (this.autoStartTimer) clearTimeout(this.autoStartTimer);
    this.autoStartTimer = null;
    this.autoStartAt = 0;
  }

  /** Seats of players who dropped mid-game (held for NET.seatHoldMs). */
  private heldSeats(): number[] {
    const on = new Set(this.online().map((o) => o.pid));
    return [...this.players].filter(([pid]) => !on.has(pid)).map(([, p]) => p.seat);
  }

  /** Mid-game: every seat except the ones freed during this game counts as taken. */
  private blockedSeats(): number[] {
    const on = new Set(this.online().filter((o) => o.seat > 0).map((o) => o.seat));
    return [1, 2, 3, 4].filter((seat) => !this.freed.has(seat) && !on.has(seat));
  }

  private startGame(seated: Att[]) {
    this.cancelAutoStart();
    this.freed.clear();
    this.started = true;
    this.seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.players.clear();
    for (const p of seated) this.players.set(p.pid, { nick: p.nick, seat: p.seat, pauses: 0, goneAt: 0 });
    // everyone else spectates; queued spectators keep their place for the next game
    for (const w of this.sockets()) {
      const a = this.att(w);
      if (a?.pid && !this.players.has(a.pid) && a.seat) this.update(w, { seat: 0, ready: false });
      if (a?.offerUntil) this.update(w, { offerUntil: 0 });
      if (a?.pid) this.update(w, { inGame: true });
    }
    this.startedAt = this.lastProgressAt = Date.now();
    this.lastRound = 0;
    this.lastCmd = new Map(seated.map((p) => [p.pid, 0]));
    this.afkUntil.clear();
    this.surrender.clear();
    // watchdog alarm: also catches a game lost with the object's memory (the sockets survive)
    void this.ctx.storage.setAlarm(Date.now() + 60_000);
    this.tickF = 0;
    this.upTo = -1;
    this.log = [];
    this.pending = [];
    this.hashes.clear();
    this.last = Date.now();
    this.emptySince = 0;
    this.broadcast({ t: 'start', seed: this.seed });
    this.changed();
    this.timer = setInterval(() => this.turn(), NET.turnMs);
  }

  private turn() {
    const now = Date.now();
    if (this.paused) {
      if (now < this.pauseUntil) {
        this.last = now;
      } else {
        this.paused = false; // max pause reached
        this.sendStatus();
      }
    }
    if (!this.paused) {
      this.tickF += ((now - this.last) * TPS * this.speed) / 1000;
      this.last = now;
      const sealed = Math.floor(this.tickF) - 1; // ticks 0..sealed are final
      if (sealed > this.upTo) {
        const batch = this.pending.filter((p) => p.tick <= sealed).sort((x, y) => x.tick - y.tick || x.seq - y.seq);
        this.pending = this.pending.filter((p) => p.tick > sealed);
        this.upTo = sealed;
        const cmds: TurnCmd[] = batch.map((p) => [p.tick, p.cmd]);
        this.log.push(...cmds);
        this.broadcast({ t: 'turn', upTo: sealed, cmds }); // one message per turn to players and spectators
        this.lastProgressAt = now;
        const round = roundAtTick(sealed);
        if (round > this.lastRound) {
          this.lastRound = round;
          this.onRoundStart();
        }
      }
    }
    // AFK: no command for RULES.afkRounds rounds -> warning, then the seat is freed
    const on = new Set(this.online().map((o) => o.pid));
    for (const [pid] of this.players) {
      if (!on.has(pid)) continue;
      const until = this.afkUntil.get(pid);
      if (until && now > until) {
        this.freeSeat(pid, '자리 비움: 자리가 비워져 관전으로 바뀌었어요');
      } else if (!until && isAfk(this.lastCmd.get(pid) ?? 0, this.upTo)) {
        const u = now + RULES.afkWarnMs;
        this.afkUntil.set(pid, u);
        const w = this.sockets().find((x) => this.att(x)?.pid === pid);
        if (w) this.send(w, { t: 'afk', until: u });
      }
    }
    const why = watchdogReason(now, this.startedAt, this.lastProgressAt, this.paused);
    if (why) return this.endGame(false, roundAtTick(this.upTo), 0, why);
    // dropped players: seat held for seatHoldMs, then the game goes on without them
    let released = false;
    for (const [pid, p] of this.players) {
      if (p.goneAt && now - p.goneAt > NET.seatHoldMs) {
        this.players.delete(pid);
        this.freed.add(p.seat);
        released = true;
      }
    }
    if (released) this.changed();
    if (this.players.size === 0) return this.endGame(false, roundAtTick(this.upTo), 0, 'abandoned'); // every player left
    if (this.online().length === 0) {
      if (!this.emptySince) this.emptySince = now;
      else if (now - this.emptySince > NET.emptyGraceMs) return this.endGame(false, roundAtTick(this.upTo), 0, 'abandoned');
    } else this.emptySince = 0;
  }

  /** A seat freed mid-game (AFK, dropped) goes to the next in the queue at a round start. */
  private onRoundStart() {
    const now = Date.now();
    const ms = this.members();
    const changed = refreshOffers(ms, now, this.blockedSeats());
    for (const m of changed) {
      const w = this.sockets().find((x) => this.att(x)?.pid === m.pid);
      if (w) this.update(w, { offerUntil: m.offerUntil, queuedAt: m.queuedAt });
    }
    if (changed.length) this.changed();
  }

  /** AFK: the player becomes a spectator; the game goes on (their units stay). */
  private freeSeat(pid: string, reason: string) {
    const seat = this.players.get(pid)?.seat;
    if (seat) this.freed.add(seat);
    this.players.delete(pid);
    this.afkUntil.delete(pid);
    this.surrender.delete(pid);
    const w = this.sockets().find((x) => this.att(x)?.pid === pid);
    if (w) {
      this.update(w, { seat: 0, ready: false, x2: false });
      this.send(w, { t: 'reject', reason });
    }
    this.recomputeSpeed();
    this.changed();
  }

  /** Watchdog alarm (every minute during a game). */
  async alarm() {
    const now = Date.now();
    if (this.started) {
      const why = watchdogReason(now, this.startedAt, this.lastProgressAt, this.paused);
      if (why) return this.endGame(false, roundAtTick(this.upTo), 0, why);
      await this.ctx.storage.setAlarm(now + 60_000);
      return;
    }
    // the object restarted mid-game (memory lost, sockets kept): reset the room
    if (this.sockets().some((w) => this.att(w)?.inGame)) {
      console.log('room watchdog: game lost (object restarted) -> reset');
      for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { seat: 0, ready: false, x2: false, inGame: false });
      this.broadcast({ t: 'ended', won: false, round: 0, reason: 'stuck' });
      this.changed();
    }
  }

  private async endGame(won: boolean, round: number, castleHp: number, reason?: EndReason) {
    if (!this.started) return;
    if (reason) console.log(`room: game ended (${reason}) at round ${round}, tick ${this.upTo}`);
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const players = [...this.players.values()].map((p) => `${p.seat}:${p.nick}`).join(',');
    const ticks = this.upTo + 1;
    // reset: seats free, queue first (offers), then anyone
    this.started = false;
    this.players.clear();
    this.log = [];
    this.pending = [];
    this.hashes.clear();
    this.paused = false;
    this.speed = 1;
    this.resyncing = false;
    this.afkUntil.clear();
    this.surrender.clear();
    void this.ctx.storage.deleteAlarm();
    for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { seat: 0, ready: false, x2: false, inGame: false });
    this.broadcast({ t: 'ended', won, round, reason });
    this.offerSeats();
    this.changed();
    // the only storage write of a game: one result row
    await this.ctx.storage.put(`result:${Date.now()}`, { won, round, castleHp, ticks, players, reason: reason ?? '' });
  }

  /** Offer free seats to the queue; re-check when the earliest offer expires. */
  private offerSeats(except?: WebSocket) {
    if (this.started) return;
    const now = Date.now();
    const ms = this.members(except);
    const changed = refreshOffers(ms, now);
    for (const m of changed) {
      const w = this.sockets().find((x) => x !== except && this.att(x)?.pid === m.pid);
      if (w) this.update(w, { offerUntil: m.offerUntil, queuedAt: m.queuedAt });
    }
    const next = Math.min(...ms.filter((m) => m.offerUntil > now).map((m) => m.offerUntil));
    if (this.offerTimer) clearTimeout(this.offerTimer);
    this.offerTimer = null;
    if (Number.isFinite(next)) {
      this.offerTimer = setTimeout(() => {
        this.offerSeats();
        this.changed();
      }, next - now + 50);
    }
  }

  private recomputeSpeed(except?: WebSocket) {
    const seated = this.online(except).filter((o) => o.seat > 0);
    const want = seated.length > 0 && seated.every((o) => o.x2) ? 2 : 1;
    if (want !== this.speed) {
      if (this.started && !this.paused) this.tickF += ((Date.now() - this.last) * TPS * this.speed) / 1000;
      this.last = Date.now();
      this.speed = want;
      this.sendStatus();
    }
  }

  // ---------------------------------------------------------------- desync check (players only)

  private onHash(a: Att, tick: number, h: string) {
    if (!this.started || !a.seat || !this.players.has(a.pid)) return;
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
      .filter((a): a is Att => !!a?.pid);
  }

  /** Copies of the online members (for the pure seat rules). */
  private members(except?: WebSocket): Member[] {
    return this.online(except).map((a) => ({ pid: a.pid, nick: a.nick, seat: a.seat, joined: a.joined, queuedAt: a.queuedAt, offerUntil: a.offerUntil }));
  }

  private spectatorCount(except?: WebSocket): number {
    return this.online(except).filter((a) => !a.seat).length;
  }

  private update(ws: WebSocket, patch: Partial<Att>) {
    ws.serializeAttachment({ ...this.att(ws), ...patch });
  }

  private hostPid(except?: WebSocket): string {
    return hostOf(this.members(except));
  }

  private canRead(a: Att, line: ChatLine): boolean {
    return line.team < 0 || (a.seat > 0 && teamOf(a.seat) === line.team);
  }

  private sendChatLog(ws: WebSocket, a: Att) {
    this.send(ws, { t: 'chat_log', lines: this.chat.filter((l) => this.canRead(a, l)) });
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
      if (w === except || !this.att(w)?.pid) continue;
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
      pausedByPid: this.pausedByPid,
      pauseLeftMs: this.paused ? Math.max(0, this.pauseUntil - Date.now()) : 0,
    });
  }

  /** Something changed: tell the room (seats, queue, counts) and the start screen (Lobby DO). */
  private changed(except?: WebSocket) {
    const on = this.online(except);
    const now = Date.now();
    const left = (pid: string) => (this.started ? NET.pausesPerGame - (this.players.get(pid)?.pauses ?? 0) : undefined);
    let players: LobbyPlayer[];
    if (this.started) {
      players = [...this.players].map(([pid, p]) => {
        const o = on.find((a) => a.pid === pid);
        return { pid, nick: p.nick, seat: p.seat, ready: true, online: !!o, x2: !!o?.x2, pausesLeft: left(pid) };
      });
    } else {
      players = on.map((a) => ({ pid: a.pid, nick: a.nick, seat: a.seat, ready: a.ready, online: true, x2: a.x2 }));
    }
    const ms = this.members(except);
    const spectators = on.filter((a) => !a.seat || (this.started && !this.players.has(a.pid))).length;
    const queue = queueOf(ms).map((m) => ({ pid: m.pid, nick: m.nick, offerUntil: m.offerUntil > now ? m.offerUntil : 0 }));
    const surrender = [...this.surrender];
    this.broadcast({ t: 'lobby', code: ROOM_CODE, host: this.hostPid(except), started: this.started, players, spectators, queue, autoStartAt: this.autoStartAt, surrender }, except);
    const info: RoomInfo = {
      playing: this.started,
      seated: this.started ? this.players.size : on.filter((a) => a.seat).length,
      freeSeats: this.started ? 0 : freeSeats(ms, now, this.heldSeats()),
      spectators,
      queue: queue.length,
    };
    const key = JSON.stringify(info);
    if (key === this.lastNotice) return;
    this.lastNotice = key;
    this.env.LOBBY.get(this.env.LOBBY.idFromName('main'))
      .update(info)
      .catch(() => {
        this.lastNotice = '';
      });
  }
}

// ==================================================================== lobby

/**
 * Room status for the start screen. Browsers there hold one hibernating WebSocket each and get the
 * status pushed only when the room reports a change. Mirrored in one storage key (a hibernating
 * object loses its memory): 1 row written per change, 1 read when the object wakes up.
 */
export class Lobby extends DurableObject<Env> {
  private room: RoomInfo | null = null;

  private async load(): Promise<RoomInfo> {
    this.room ??= (await this.ctx.storage.get<RoomInfo>('room')) ?? { playing: false, seated: 0, freeSeats: NET.seats, spectators: 0, queue: 0 };
    return this.room;
  }

  private msg(room: RoomInfo): string {
    return JSON.stringify({ t: 'room', room } satisfies LobbyMsg);
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].send(this.msg(await this.load()));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /** Called by the room (RPC) when its status changes. */
  async update(info: RoomInfo): Promise<void> {
    this.room = info;
    await this.ctx.storage.put('room', info);
    const msg = this.msg(info);
    for (const w of this.ctx.getWebSockets()) {
      try {
        w.send(msg);
      } catch {
        /* closed */
      }
    }
  }

  async webSocketMessage() {
    // browsers never need to send anything; the status is push-only
  }

  async webSocketClose(ws: WebSocket) {
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
  }
}
