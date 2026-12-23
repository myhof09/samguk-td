// Glue between a RoomLink and a Client: applies server messages to the lockstep client and
// reconnects on drops (resume = seed + every sealed command of the game, fast-forwarded locally).
// Single room: everyone joins the same room; without a seat you wait or spectate. DOM-free.

import { unpackState } from './snapshot';
import type { Client } from '../game/client';
import type { SimState } from '../sim';
import { RoomLink } from './link';
import { NET, type ServerMsg, type TurnCmd, roomMode } from './protocol';
import { ticker } from './ticker';
import { t, td, tt } from '../i18n';

/** A room's mode as the sim plays it (증강 개인: 'solo' with the aug flag). */
const simMode = (m: unknown) => {
  const r = roomMode(m);
  return r === 'aug' ? 'solo' : r;
};
// the client's netStart / netLoad with the aug flag last (src/game/client.ts)
const NET_START = (c: Client, ...a: [number, ReturnType<typeof simMode>, boolean, boolean, boolean]) => (c.netStart as (...x: unknown[]) => void).apply(c, a);
const NET_LOAD = (c: Client, ...a: [SimState | null, number, TurnCmd[], number, ReturnType<typeof simMode>, boolean, boolean, boolean]) => (c.netLoad as (...x: unknown[]) => void).apply(c, a);

export interface SessionHooks {
  onLobby?: () => void;
  onStart?: () => void;
  onEnded?: (won: boolean, round: number, reason: string) => void;
  onError?: (code: string, msg: string) => void;
  onLog?: (text: string, cls: string) => void;
  onConnection?: (online: boolean) => void;
  onParty?: (room: number) => void; // 개인 모드 together: my own game waits in this room
}

export interface SessionOptions {
  server: string;
  nick: string;
  pid: string;
  uid?: string;
  token?: string;
  room?: number; // 방 1-4
}

export class Session {
  link: RoomLink;
  private retries = 0;
  private gaveUp = false;
  private beat: { stop: () => void } | null = null;
  private lastBeat = 0;
  private lastTurn = 0;
  private held: { from?: number; upTo: number; cmds: TurnCmd[]; ck?: [number, string] }[] | null = null; // turns that came while a snapshot was unpacking
  // the game ended while this client was still catching up: the replay finishes first, then the result
  private endPending: { m: Extract<ServerMsg, { t: 'ended' }>; at: number } | null = null;
  private lastResync = 0;

  constructor(private client: Client, opt: SessionOptions, private hooks: SessionHooks = {}) {
    this.link = new RoomLink({ server: opt.server, nick: opt.nick, pid: opt.pid, uid: opt.uid, token: opt.token, room: opt.room });
    this.link.onMessage = (m) => this.onMessage(m);
    this.link.onClose = (reason) => this.onClose(reason);
    client.attach(this.link);
    client.onStall = (why) => this.resync(why);
    this.link.connect();
    this.beat = ticker(50, () => this.heartbeat());
  }

  leave() {
    this.gaveUp = true;
    this.beat?.stop();
    this.link.close();
    this.client.stop();
  }

  /**
   * The room has no clock: during a game it seals ticks when a message arrives. One beat source per room: the host
   * beats when nothing was sent or sealed for NET.heartbeatMs (anyone's command brings a turn: no beat needed); another
   * seated player only when no turn came for NET.backupHeartbeatMs (the host stalled);
   * spectators after NET.specHeartbeatMs, only while no seated player is online.
   */
  private heartbeat() {
    if (this.endPending) this.checkEnd();
    const l = this.link;
    if (!this.client.netStarted || !l.open) return;
    const now = Date.now();
    // 1인 room: updateLead normally sends 'prog' every NET.leadProgMs; if nothing went out (e.g. reconnect catch-up
    // where clk <= upTo, or a heavy frame), send a keepalive 'hb' well inside Cloudflare's ~10 s DO eviction window.
    if (this.client.leads) {
      if (now - Math.max(this.lastBeat, l.lastSentAt) < NET.leadProgMs + 1000) return;
      this.lastBeat = now;
      l.send({ t: 'hb', r: this.client.sim.round });
      return;
    }
    const every = l.seated
      ? l.isHost
        ? NET.heartbeatMs
        : NET.backupHeartbeatMs
      : l.players.some((p) => p.seat > 0 && p.online)
        ? 0
        : NET.specHeartbeatMs;
    if (!every) return;
    // the host keeps a cadence: its own message or any turn (another player's command) restarts it. The others step in
    // only when turns stop coming.
    if (l.isHost ? now - Math.max(this.lastBeat, l.lastSentAt, this.lastTurn) < every : now - this.lastBeat < every || now - this.lastTurn < every) return;
    this.lastBeat = now;
    l.send({ t: 'hb', r: this.client.sim.round });
  }

  private log(text: string, cls = '') {
    this.client.addLog(text, cls);
    this.hooks.onLog?.(text, cls);
  }

  private onMessage(m: ServerMsg) {
    const c = this.client;
    switch (m.t) {
      case 'hello':
        this.retries = 0;
        this.hooks.onConnection?.(true);
        return;
      case 'notice':
        c.notice = { text: td(m.text), until: Date.now() + 120_000 };
        this.log(m.text, 'warn');
        return;
      case 'err':
        this.gaveUp = true;
        this.hooks.onError?.(m.code, td(m.msg));
        return;
      case 'lobby': {
        const me = this.link.me;
        if (me && me.seat > 0) c.seat = me.seat as 1 | 2;
        // back after a drop, but the room has no game any more (it restarted: a deploy): the game is over, or the
        // view would wait for turns forever
        if (c.netStarted && !m.started && !this.held && !this.endPending) {
          c.netStarted = false;
          this.log(t('서버가 다시 시작되어 게임이 끝났습니다'), 'warn');
          this.hooks.onEnded?.(false, c.sim.round, 'restart');
          return;
        }
        this.hooks.onLobby?.();
        return;
      }
      case 'party':
        this.hooks.onParty?.(m.go);
        return;
      case 'start':
        this.endPending = null; // a new game: the old one's end is moot
        // (증강 개인: the 개인 game with the aug flag)
        NET_START(c, m.seed, simMode(m.mode), !!m.easy, !!m.daily, m.mode === 'aug');
        this.hooks.onStart?.();
        this.log(this.link.seated ? t('게임 시작!') : t('게임 시작 — 관전 중'), 'round');
        return;
      case 'resume': {
        // late join (spectator) or reconnect: from the room's latest confirmed snapshot (+ the commands after it),
        // else replay the whole game from the seed. Turns arriving while the snapshot unpacks wait for it.
        const done = (state: SimState | null) => {
          NET_LOAD(c, state, m.seed, m.cmds, m.upTo, simMode(m.mode), !!m.easy, !!m.daily, m.mode === 'aug');
          const held = this.held ?? [];
          this.held = null;
          for (const t of held) this.turn(t);
          this.hooks.onStart?.();
          this.log(this.link.seated ? t('재접속: 게임을 따라잡는 중') : t('관전 입장: 게임을 따라잡는 중'), 'good');
        };
        if (!m.snap) return done(null);
        this.held = [];
        void unpackState(m.snap.data)
          .then((json) => done(JSON.parse(json) as SimState))
          .catch(() => this.link.send({ t: 'resume_full' })); // could not unpack: ask for the whole log
        return;
      }
      case 'turn':
        this.lastTurn = Date.now();
        if (this.held) return void this.held.push({ from: m.from, upTo: m.upTo, cmds: m.cmds, ck: m.ck });
        this.turn(m);
        return;
      case 'snap_req':
        c.sendSnapshot();
        return;
      case 'sum_req': {
        // answer once every sealed tick is simulated (then every client reports the same final state)
        const t0 = Date.now();
        const reply = () => {
          if (c.sim.tick <= c.upTo && Date.now() - t0 < 2500) return void setTimeout(reply, 50);
          this.link.send({ t: 'summary', sum: c.summary() });
        };
        reply();
        return;
      }
      case 'load':
        c.netLoad(JSON.parse(m.state) as SimState, c.seed, m.cmds);
        this.log(tt`동기화 복구 (틱 ${m.tick})`, 'warn');
        return;
      case 'desync':
        c.desyncs++;
        this.log(tt`상태 불일치 감지 (틱 ${m.tick}) — 방장 상태로 맞춥니다`, 'warn');
        return;
      case 'reject':
        this.log(td(m.reason), 'warn');
        return;
      case 'status':
        if (m.paused) this.log(m.pauseLeftMs > 120_000 ? tt`${m.pausedBy} 님이 일시정지 (최대 ${Math.round(m.pauseLeftMs / 60_000)}분)` : tt`${m.pausedBy} 님이 일시정지 (최대 ${Math.round(m.pauseLeftMs / 1000)}초)`, 'warn');
        return;
      case 'ended':
        // run every sealed tick first (a late joiner's whole replay, a player's last few ticks), then the result:
        // checkEnd, now and on every beat
        this.endPending = { m, at: Date.now() };
        this.checkEnd();
        return;
      case 'afk':
        this.log(t('자리 비움 경고: 15초 안에 행동하지 않으면 자리가 비워져요'), 'warn');
        return;
    }
  }

  /** A sealed turn. `from` = the room's sealed edge before it: a gap (a missed turn) means asking for the log again. */
  private turn(t: { from?: number; upTo: number; cmds: TurnCmd[]; ck?: [number, string] }) {
    const c = this.client;
    if (t.from !== undefined && c.netStarted && t.from > c.upTo) return this.resync('missing turns');
    c.netTurn(t.upTo, t.cmds, t.ck);
  }

  /** The game is over: the end shows once every sealed tick ran or my sim ended (30 s at most). */
  private checkEnd() {
    const p = this.endPending!;
    const c = this.client;
    const done = !this.held && (c.simEnded || c.sim.tick > c.upTo || !c.netStarted);
    if (!done && Date.now() - p.at < 30_000) return;
    this.endPending = null;
    this.finishEnd(p.m);
  }

  private finishEnd(m: Extract<ServerMsg, { t: 'ended' }>) {
    const c = this.client;
    c.netStarted = false;
    const why: Record<string, string> = {
      abandoned: t('플레이어가 모두 나가 게임이 끝났습니다'),
      surrender: tt`항복 (라운드 ${m.round})`,
      timeout: t('게임 시간이 80분을 넘어 종료되었습니다'),
      stuck: t('서버 진행이 멈춰 게임을 종료했습니다'),
    };
    this.log(m.reason ? why[m.reason] : m.conquered ? t('완전 정복!') : m.won ? tt`클리어! (라운드 ${m.round})` : tt`패배 (라운드 ${m.round})`, m.won ? 'good' : 'bad');
    this.hooks.onEnded?.(m.won, m.round, m.reason ?? '');
  }

  /** Catch-up stalled, a turn went missing or the replay ended a game the room still runs: the whole log again. */
  private resync(why: string) {
    const now = Date.now();
    if (now - this.lastResync < 10_000 || !this.link.open) return;
    this.lastResync = now;
    this.log(tt`동기화를 다시 받는 중 (${why})`, 'warn');
    this.link.send({ t: 'resync' }); // (the latest snapshot + the commands after it; the whole log if it cannot be used)
  }

  private onClose(reason: string) {
    this.hooks.onConnection?.(false);
    if (this.gaveUp || this.link.closed) return;
    if (this.retries >= 10) {
      this.hooks.onError?.('lost', t('서버 연결이 끊겼습니다'));
      return;
    }
    const wait = Math.min(8000, 500 * 2 ** this.retries++);
    this.log(tt`연결 끊김 (${reason}) — ${(wait / 1000).toFixed(1)}초 후 재접속`, 'warn');
    setTimeout(() => {
      if (!this.gaveUp) this.link.connect();
    }, wait);
  }
}
