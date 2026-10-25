// Room server: one Durable Object per 4-letter room code. It never runs the sim:
// it keeps the lobby, seals ticks on a clock, orders and relays commands (lockstep),
// compares state hashes and brokers snapshots. Memory only during a game; one storage
// write (the result line) at the end.
// Lobby: one Durable Object holding the public room list; rooms tell it about changes
// (created / joined / left / started / ended / closed) and it pushes the list to browsers.
//
// Free-plan budget per game: see docs/network.md.

import { DurableObject } from 'cloudflare:workers';
import { BALANCE } from '../../config/balance';
import { BUDGET, NET, type ChatLine, type ClientMsg, type LobbyMsg, type LobbyPlayer, type ReserveResult, type RoomInfo, type RoomUpdate, type ServerMsg, type TurnCmd } from '../../src/net/protocol';
import type { Command } from '../../src/sim';

interface Env {
  ROOM: DurableObjectNamespace<Room>;
  LOBBY: DurableObjectNamespace<Lobby>;
}

const TPS = 20;
const CMD_TYPES = new Set(['draw', 'place', 'store', 'merge', 'sell', 'upgrade', 'autoMerge']);
const ORIGINS = [/^https:\/\/([a-z0-9-]+\.)?samguk-td\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const teamOf = (seat: number) => (seat <= 2 ? 0 : 1);
const BUSY_MSG = '오늘은 서버 사용량이 많아요. 오전 9시 이후에 다시 시작해 주세요.';

/** GB-s one full 60-round game keeps a room awake at the given speed (+ the empty-room grace). */
function fullGameGBs(speed: number): number {
  const seconds = BALANCE.rounds.prepSeconds + BALANCE.rounds.total * BALANCE.rounds.seconds;
  return BUDGET.memoryGB * (seconds / speed + BUDGET.graceSeconds);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const m = url.pathname.match(/^\/room\/([A-Z]{4})$/);
    const lobby = url.pathname === '/lobby';
    if (!m && !lobby) return new Response('samguk-td room server', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const origin = req.headers.get('Origin');
    if (origin && !ORIGINS.some((r) => r.test(origin))) return new Response('forbidden', { status: 403 });
    if (lobby) return env.LOBBY.get(env.LOBBY.idFromName('main')).fetch(req);
    return env.ROOM.get(env.ROOM.idFromName(m![1])).fetch(req);
  },
};

interface RoomMeta {
  title: string;
  pw: string; // sha-256 hex of "<code>:<password>", '' = open room
}

interface Att {
  code: string;
  meta: RoomMeta; // copied to every socket so it survives hibernation in the lobby phase
  authed: boolean; // false until the password was given (locked rooms)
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
  private players = new Map<string, { nick: string; seat: number; pauses: number }>(); // fixed at start
  private tickF = 0;
  private upTo = -1;
  private last = 0;
  private speed = 1;
  private paused = false;
  private pausedBy = '';
  private pausedByPid = '';
  private pauseUntil = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private pending: Pending[] = [];
  private seq = 0;
  private log: TurnCmd[] = []; // sealed commands since the last snapshot
  private snap: { tick: number; state: string } | null = null;
  private hashes = new Map<number, Map<string, string>>();
  private resyncing = false;
  private emptySince = 0;
  private lastNotice = '';
  private starting = false;
  private chat: ChatLine[] = []; // last NET.chatKeep lines, memory only
  private lastChat = new Map<string, number>(); // pid -> time of the last message (rate limit)
  private startedAt = 0;
  private released = true;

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
    const meta = others.map((w) => this.att(w)?.meta).find(Boolean) ?? { title: `${nick}의 방`, pw: '' };
    const authed = create || !meta.pw || !!known || !!prev;
    const att: Att = {
      code: this.code,
      meta,
      authed,
      pid,
      nick: known?.nick ?? nick,
      seat: known?.seat ?? prev?.seat ?? 0,
      ready: prev?.ready ?? false,
      x2: false,
      joined: prev?.joined ?? Date.now(),
    };
    server.serializeAttachment(att);
    this.send(server, { t: 'hello', pid, code: this.code });
    if (!authed) {
      this.send(server, { t: 'need_pw' });
      return new Response(null, { status: 101, webSocket: client });
    }
    this.sendChatLog(server, att);
    if (this.started) {
      // reconnect: latest snapshot + every sealed command since then
      this.send(server, { t: 'resume', seed: this.seed, upTo: this.upTo, snap: this.snap, cmds: this.log });
      this.sendStatus();
    }
    this.sendLobby();
    if (!create) this.notifyLobby();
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
    if (!a.authed) {
      if (m.t !== 'auth') return;
      if ((await this.hashPw(String(m.pw))) !== a.meta.pw) {
        this.send(ws, { t: 'err', code: 'badpw', msg: '비밀번호가 틀렸습니다' });
        ws.close(4003, 'badpw');
        return;
      }
      this.update(ws, { authed: true });
      this.sendChatLog(ws, a);
      if (this.started) {
        this.send(ws, { t: 'resume', seed: this.seed, upTo: this.upTo, snap: this.snap, cmds: this.log });
        this.sendStatus();
      }
      this.sendLobby();
      this.notifyLobby();
      return;
    }
    switch (m.t) {
      case 'setup': {
        // creator names the room (and may lock it); the room appears in the public list now
        if (this.started || a.pid !== this.hostPid()) return;
        const title = String(m.title || '').replace(/[<>&"]/g, '').trim().slice(0, 24) || `${a.nick}의 방`;
        const pw = m.pw ? await this.hashPw(String(m.pw).slice(0, 32)) : '';
        for (const w of this.ctx.getWebSockets()) {
          const wa = this.att(w);
          if (wa) w.serializeAttachment({ ...wa, meta: { title, pw } });
        }
        this.notifyLobby();
        return;
      }
      case 'auth':
        return;
      case 'chat': {
        const text = String(m.text ?? '').replace(/\s+/g, ' ').trim().slice(0, NET.chatMax);
        if (!text) return;
        const now = Date.now();
        if (now - (this.lastChat.get(a.pid) ?? 0) < NET.chatEveryMs) return this.send(ws, { t: 'reject', reason: '채팅은 1초에 한 번만 보낼 수 있어요' });
        this.lastChat.set(a.pid, now);
        const line: ChatLine = { nick: a.nick, seat: a.seat, team: m.team && a.seat ? teamOf(a.seat) : -1, text, at: now };
        this.chat.push(line);
        if (this.chat.length > NET.chatKeep) this.chat.shift();
        const msg = JSON.stringify({ t: 'chat', line } satisfies ServerMsg);
        for (const w of this.sockets()) {
          const wa = this.att(w);
          if (!wa || wa.authed === false || !this.canRead(wa, line)) continue;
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
        if (this.starting) return;
        // daily duration guard: reserve one full game before starting (games start at x1)
        this.starting = true;
        let res: ReserveResult;
        try {
          res = await this.lobby().reserve(this.code, fullGameGBs(1));
        } catch {
          res = { ok: false, gamesLeft: -1 }; // cannot check -> do not risk it
        } finally {
          this.starting = false;
        }
        if (!res.ok) {
          return this.broadcast({ t: 'reject', reason: res.gamesLeft < 0 ? '서버 확인에 실패했어요. 잠시 후 다시 시작해 주세요.' : BUSY_MSG });
        }
        if (this.started) return;
        return this.startGame(this.online());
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
          // each player may pause NET.pausesPerGame times per game (max pauseMaxMs each)
          const p = this.players.get(a.pid);
          if (!p) return;
          if (p.pauses >= NET.pausesPerGame) return this.send(ws, { t: 'reject', reason: `일시정지는 한 게임에 ${NET.pausesPerGame}번까지예요` });
          p.pauses++;
          this.paused = true;
          this.pausedBy = a.nick;
          this.pausedByPid = a.pid;
          this.pauseUntil = Date.now() + NET.pauseMaxMs;
        } else if (!m.on && this.paused) {
          // the player who paused, or the host, can unpause
          if (a.pid !== this.pausedByPid && a.pid !== this.hostPid()) return this.send(ws, { t: 'reject', reason: '일시정지한 사람이나 방장만 해제할 수 있어요' });
          this.paused = false;
          this.last = Date.now();
        }
        this.sendLobby();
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
    this.notifyLobby(ws);
  }

  // ---------------------------------------------------------------- public room list

  /** Tell the Lobby DO about a change (deduplicated; never periodic). */
  private notifyLobby(except?: WebSocket, closed = false) {
    const on = this.online(except);
    const meta = this.ctx.getWebSockets().map((w) => this.att(w)?.meta).find(Boolean);
    if (!meta || !this.code) return;
    // a waiting room that empties is gone for good (nobody can rejoin it): close it now;
    // a game in progress stays listed until its clock stops (empty for emptyGraceMs)
    const gone = closed || this.ended || (!this.started && on.length === 0);
    const info: RoomUpdate = { code: this.code, title: meta.title, locked: !!meta.pw, players: on.length, playing: this.started, closed: gone };
    const key = JSON.stringify(info);
    if (key === this.lastNotice) return;
    this.lastNotice = key;
    this.lobby()
      .update(info)
      .catch(() => {
        this.lastNotice = '';
      });
  }

  private async hashPw(pw: string): Promise<string> {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${this.code}:${pw}`));
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // ---------------------------------------------------------------- game clock

  private startGame(on: Att[]) {
    this.started = true;
    this.startedAt = Date.now();
    this.released = false;
    this.seed = crypto.getRandomValues(new Uint32Array(1))[0];
    for (const p of on) this.players.set(p.pid, { nick: p.nick, seat: p.seat, pauses: 0 });
    this.tickF = 0;
    this.upTo = -1;
    this.last = Date.now();
    this.broadcast({ t: 'start', seed: this.seed });
    this.sendLobby();
    this.notifyLobby();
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
      else if (now - this.emptySince > NET.emptyGraceMs) {
        this.stopClock();
        this.notifyLobby(undefined, true);
      }
    } else this.emptySince = 0;
  }

  private stopClock() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.releaseBudget();
  }

  /** Game over or abandoned: replace the reservation by the measured awake time. */
  private releaseBudget() {
    if (this.released || !this.startedAt) return;
    this.released = true;
    const gbs = (BUDGET.memoryGB * (Date.now() - this.startedAt)) / 1000;
    this.lobby()
      .release(this.code, gbs)
      .catch(() => {
        /* the reservation expires on its own (staleReservationMs) */
      });
  }

  /** Team-only lines go to seated players of that team; everything else to everyone. */
  private canRead(a: Att, line: ChatLine): boolean {
    return line.team < 0 || (a.seat > 0 && teamOf(a.seat) === line.team);
  }

  private sendChatLog(ws: WebSocket, a: Att) {
    this.send(ws, { t: 'chat_log', lines: this.chat.filter((l) => this.canRead(a, l)) });
  }

  private lobby() {
    return this.env.LOBBY.get(this.env.LOBBY.idFromName('main'));
  }

  private async endGame(won: boolean, round: number, castleHp: number) {
    this.ended = true;
    this.stopClock();
    this.broadcast({ t: 'ended', won, round });
    this.notifyLobby(undefined, true);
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
      .filter((a): a is Att => !!a && a.authed !== false);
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
      if (w === except || this.att(w)?.authed === false) continue;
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

  private sendLobby(except?: WebSocket) {
    const on = this.online(except);
    const left = (pid: string) => (this.started ? NET.pausesPerGame - (this.players.get(pid)?.pauses ?? 0) : undefined);
    const players: LobbyPlayer[] = on.map((a) => ({ pid: a.pid, nick: a.nick, seat: a.seat, ready: a.ready, online: true, x2: a.x2, pausesLeft: left(a.pid) }));
    if (this.started) {
      for (const [pid, p] of this.players) {
        if (!on.some((a) => a.pid === pid)) players.push({ pid, nick: p.nick, seat: p.seat, ready: true, online: false, x2: false, pausesLeft: left(pid) });
      }
    }
    this.broadcast({ t: 'lobby', code: this.code, host: this.hostPid(except), started: this.started, players }, except);
  }
}

// ==================================================================== lobby

/**
 * Public room list. Browsers on the lobby screen hold one hibernating WebSocket each and
 * get the full list pushed only when a room reports a change. The list lives in memory;
 * because a hibernating object loses its memory, it is mirrored in one storage key
 * (1 row written per change, 1 row read when the object wakes up).
 */
interface Budget {
  day: string; // UTC date the usage belongs to
  usedGBs: number; // measured awake time of finished games today
  res: Record<string, { gbs: number; at: number }>; // games in progress
}

export class Lobby extends DurableObject<Env> {
  private rooms: Map<string, RoomInfo> | null = null;
  private budget: Budget = { day: '', usedGBs: 0, res: {} };

  private async load(): Promise<Map<string, RoomInfo>> {
    if (!this.rooms) {
      const saved = await this.ctx.storage.get<unknown>(['rooms', 'budget']);
      this.rooms = new Map(((saved.get('rooms') as RoomInfo[] | undefined) ?? []).map((r) => [r.code, r]));
      this.budget = (saved.get('budget') as Budget | undefined) ?? this.budget;
    }
    return this.rooms;
  }

  // ---------------------------------------------------------------- daily duration budget

  /** New UTC day: usage starts from 0 (games in progress keep their reservations). */
  private rollDay() {
    const today = new Date().toISOString().slice(0, 10);
    const b = this.budget;
    if (b.day !== today) {
      b.day = today;
      b.usedGBs = 0;
    }
    for (const [code, r] of Object.entries(b.res)) if (Date.now() - r.at > BUDGET.staleReservationMs) delete b.res[code];
  }

  /** GB-s still plannable today (under maxShare of the limit, minus fixed reserves). */
  private headroom(): number {
    this.rollDay();
    const b = this.budget;
    const reserved = Object.values(b.res).reduce((sum, r) => sum + r.gbs, 0);
    return BUDGET.dailyLimitGBs * BUDGET.maxShare - BUDGET.pingpongReserveGBs - BUDGET.miscReserveGBs - b.usedGBs - reserved;
  }

  private gamesLeft(): number {
    return Math.max(0, Math.floor(this.headroom() / fullGameGBs(1)));
  }

  /** Room asks before starting a game; the reservation is atomic (one object, one thread). */
  async reserve(code: string, gbs: number): Promise<ReserveResult> {
    await this.load();
    if (this.headroom() < gbs) return { ok: false, gamesLeft: this.gamesLeft() };
    this.budget.res[code] = { gbs, at: Date.now() };
    await this.ctx.storage.put('budget', this.budget);
    return { ok: true, gamesLeft: this.gamesLeft() };
  }

  /** Room finished (or was abandoned): book the measured awake time, drop the reservation. */
  async release(code: string, gbs: number): Promise<void> {
    const rooms = await this.load();
    this.rollDay();
    delete this.budget.res[code];
    this.budget.usedGBs += Math.max(0, gbs);
    await this.ctx.storage.put('budget', this.budget);
    this.push(rooms);
  }

  private push(rooms: Map<string, RoomInfo>) {
    const msg = this.list(rooms);
    for (const w of this.ctx.getWebSockets()) {
      try {
        w.send(msg);
      } catch {
        /* closed */
      }
    }
  }

  /** Drop rooms nobody has been connected to for emptyRoomMs. Returns true if changed. */
  private prune(rooms: Map<string, RoomInfo>): boolean {
    const now = Date.now();
    let changed = false;
    for (const [code, r] of rooms) {
      if (r.emptySince && now - r.emptySince > NET.emptyRoomMs) {
        rooms.delete(code);
        changed = true;
      }
    }
    return changed;
  }

  private async save(rooms: Map<string, RoomInfo>) {
    await this.ctx.storage.put('rooms', [...rooms.values()]);
  }

  private list(rooms: Map<string, RoomInfo>): string {
    const msg: LobbyMsg = {
      t: 'rooms',
      rooms: [...rooms.values()].sort((a, b) => Number(a.playing) - Number(b.playing) || a.code.localeCompare(b.code)),
      gamesLeft: this.gamesLeft(),
    };
    return JSON.stringify(msg);
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    const rooms = await this.load();
    if (this.prune(rooms)) await this.save(rooms);
    pair[1].send(this.list(rooms));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /** Called by Room objects (RPC) on created / joined / left / started / ended / closed. */
  async update(u: RoomUpdate): Promise<void> {
    const rooms = await this.load();
    const old = rooms.get(u.code);
    if (u.closed) rooms.delete(u.code);
    else {
      const emptySince = u.players > 0 ? 0 : old?.emptySince || Date.now();
      rooms.set(u.code, { code: u.code, title: u.title, locked: u.locked, players: u.players, playing: u.playing, emptySince });
    }
    this.prune(rooms);
    await this.save(rooms);
    this.push(rooms);
  }

  async webSocketMessage() {
    // browsers never need to send anything; the list is push-only
  }

  async webSocketClose(ws: WebSocket) {
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
  }
}
