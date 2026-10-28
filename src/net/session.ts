// Glue between a RoomLink and a Client: applies server messages to the lockstep client and
// reconnects on drops (resume = seed + every sealed command of the game, fast-forwarded locally).
// Single room: everyone joins the same room; without a seat you wait or spectate. DOM-free.

import { unpackState } from './snapshot';
import type { Client } from '../game/client';
import type { SimState } from '../sim';
import { RoomLink } from './link';
import { NET, type ServerMsg, type TurnCmd } from './protocol';

export interface SessionHooks {
  onLobby?: () => void;
  onStart?: () => void;
  onEnded?: (won: boolean, round: number, reason: string) => void;
  onError?: (code: string, msg: string) => void;
  onLog?: (text: string, cls: string) => void;
  onConnection?: (online: boolean) => void;
  onChat?: () => void;
}

export interface SessionOptions {
  server: string;
  nick: string;
  pid: string;
  uid?: string;
  token?: string;
  room?: number; // 방 1 / 방 2
}

export class Session {
  link: RoomLink;
  private retries = 0;
  private gaveUp = false;
  private beat: { stop: () => void } | null = null;
  private lastBeat = 0;
  private lastTurn = 0;
  private held: { upTo: number; cmds: TurnCmd[] }[] | null = null; // turns that came while a snapshot was unpacking // a turn came in: the backup beaters (non-host, spectators) wait while turns keep coming

  constructor(private client: Client, opt: SessionOptions, private hooks: SessionHooks = {}) {
    this.link = new RoomLink({ server: opt.server, nick: opt.nick, pid: opt.pid, uid: opt.uid, token: opt.token, room: opt.room });
    this.link.onMessage = (m) => this.onMessage(m);
    this.link.onClose = (reason) => this.onClose(reason);
    client.attach(this.link);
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
    const l = this.link;
    if (!this.client.netStarted || !l.open) return;
    const now = Date.now();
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
        c.notice = { text: m.text, until: Date.now() + 120_000 };
        this.log(m.text, 'warn');
        return;
      case 'err':
        this.gaveUp = true;
        this.hooks.onError?.(m.code, m.msg);
        return;
      case 'lobby': {
        const me = this.link.me;
        if (me && me.seat > 0) c.seat = me.seat as 1 | 2;
        // back after a drop, but the room has no game any more (it restarted: a deploy): the game is over, or the
        // view would wait for turns forever
        if (c.netStarted && !m.started && !this.held) {
          c.netStarted = false;
          this.log('서버가 다시 시작되어 게임이 끝났습니다', 'warn');
          this.hooks.onEnded?.(false, c.sim.round, 'restart');
          return;
        }
        this.hooks.onLobby?.();
        return;
      }
      case 'start':
        c.netStart(m.seed, m.mode === 4 ? 4 : 2);
        this.hooks.onStart?.();
        this.log(this.link.seated ? '게임 시작!' : '게임 시작 — 관전 중', 'round');
        return;
      case 'resume': {
        // late join (spectator) or reconnect: from the room's latest confirmed snapshot (+ the commands after it),
        // else replay the whole game from the seed. Turns arriving while the snapshot unpacks wait for it.
        const done = (state: SimState | null) => {
          c.netLoad(state, m.seed, m.cmds, m.upTo, m.mode === 4 ? 4 : 2);
          for (const t of this.held ?? []) c.netTurn(t.upTo, t.cmds);
          this.held = null;
          this.hooks.onStart?.();
          this.log(this.link.seated ? '재접속: 게임을 따라잡는 중' : '관전 입장: 게임을 따라잡는 중', 'good');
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
        if (this.held) return void this.held.push({ upTo: m.upTo, cmds: m.cmds });
        c.netTurn(m.upTo, m.cmds);
        return;
      case 'chat_log':
        c.chat = m.lines.slice(-NET.chatKeep);
        this.hooks.onChat?.();
        return;
      case 'chat':
        c.chat.push(m.line);
        if (c.chat.length > NET.chatKeep) c.chat.shift();
        this.hooks.onChat?.();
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
        this.log(`동기화 복구 (틱 ${m.tick})`, 'warn');
        return;
      case 'desync':
        c.desyncs++;
        this.log(`상태 불일치 감지 (틱 ${m.tick}) — 방장 상태로 맞춥니다`, 'warn');
        return;
      case 'reject':
        this.log(m.reason, 'warn');
        return;
      case 'status':
        if (m.paused) this.log(`${m.pausedBy} 님이 일시정지 (최대 ${Math.round(m.pauseLeftMs / 1000)}초)`, 'warn');
        return;
      case 'ended': {
        c.netStarted = false;
        const why: Record<string, string> = {
          abandoned: '플레이어가 모두 나가 게임이 끝났습니다',
          surrender: `항복 (라운드 ${m.round})`,
          timeout: '게임 시간이 80분을 넘어 종료되었습니다',
          stuck: '서버 진행이 멈춰 게임을 종료했습니다',
        };
        this.log(m.reason ? why[m.reason] : m.conquered ? '완전 정복!' : m.won ? `클리어! (라운드 ${m.round})` : `패배 (라운드 ${m.round})`, m.won ? 'good' : 'bad');
        this.hooks.onEnded?.(m.won, m.round, m.reason ?? '');
        return;
      }
      case 'afk':
        this.log('자리 비움 경고: 15초 안에 행동하지 않으면 자리가 비워져요', 'warn');
        return;
    }
  }

  private onClose(reason: string) {
    this.hooks.onConnection?.(false);
    if (this.gaveUp || this.link.closed) return;
    if (this.retries >= 10) {
      this.hooks.onError?.('lost', '서버 연결이 끊겼습니다');
      return;
    }
    const wait = Math.min(8000, 500 * 2 ** this.retries++);
    this.log(`연결 끊김 (${reason}) — ${(wait / 1000).toFixed(1)}초 후 재접속`, 'warn');
    setTimeout(() => {
      if (!this.gaveUp) this.link.connect();
    }, wait);
  }
}

/**
 * A steady callback, also in a background tab: browsers throttle page timers there (down to once a minute), not a
 * Web Worker's, so the beat comes from a tiny worker when there is one (Node scripts: a plain interval).
 */
function ticker(ms: number, fn: () => void): { stop: () => void } {
  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
    try {
      const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms});`], { type: 'text/javascript' }));
      const w = new Worker(url);
      w.onmessage = fn;
      return { stop: () => (w.terminate(), URL.revokeObjectURL(url)) };
    } catch {
      /* no workers (CSP): fall through */
    }
  }
  const iv = setInterval(fn, ms);
  return { stop: () => clearInterval(iv) };
}
