// Glue between a RoomLink and a Client: applies server messages to the lockstep client
// and reconnects on drops (resume = latest snapshot + commands since). DOM-free.

import type { Client } from '../game/client';
import type { SimState } from '../sim';
import { RoomLink, randomCode } from './link';
import { NET, type ServerMsg } from './protocol';

export interface SessionHooks {
  onLobby?: () => void;
  onStart?: () => void;
  onError?: (code: string, msg: string) => void;
  onLog?: (text: string, cls: string) => void;
  onConnection?: (online: boolean) => void;
  askPassword?: () => string | null; // locked room joined by code without a password
  onChat?: () => void;
}

export interface SessionOptions {
  server: string;
  nick: string;
  pid: string;
  code?: string; // join this room; omit to create a new one
  title?: string; // create: room title in the public list
  pw?: string; // create: optional password; join: password of a locked room
}

export class Session {
  link: RoomLink;
  private retries = 0;
  private gaveUp = false;
  private setupSent = false;

  constructor(private client: Client, private opt: SessionOptions, private hooks: SessionHooks = {}) {
    this.link = this.makeLink(opt.code ?? randomCode(), !opt.code);
    client.attach(this.link);
    this.link.connect();
  }

  private makeLink(code: string, create: boolean): RoomLink {
    const link = new RoomLink({ server: this.opt.server, code, nick: this.opt.nick, pid: this.opt.pid, create });
    link.onMessage = (m) => this.onMessage(m);
    link.onClose = (reason) => this.onClose(reason);
    return link;
  }

  leave() {
    this.gaveUp = true;
    this.link.close();
    this.client.stop();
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
        if (!this.opt.code && !this.setupSent) {
          // creator: name the room (and lock it) -> it shows up in the public room list
          this.setupSent = true;
          this.link.send({ t: 'setup', title: this.opt.title ?? '', pw: this.opt.pw ?? '' });
        }
        return;
      case 'need_pw': {
        const pw = this.opt.pw ?? this.hooks.askPassword?.() ?? null;
        if (pw === null) {
          this.gaveUp = true;
          this.link.close();
          this.hooks.onError?.('badpw', '비밀번호가 필요합니다');
          return;
        }
        this.opt.pw = pw;
        this.link.send({ t: 'auth', pw });
        return;
      }
      case 'err':
        if (m.code === 'exists') {
          // random code collided: try another one
          this.setupSent = false;
          const link = this.makeLink(randomCode(), true);
          this.link = link;
          c.attach(link);
          link.connect();
          return;
        }
        this.gaveUp = true;
        this.hooks.onError?.(m.code, m.msg);
        return;
      case 'lobby': {
        const me = this.link.me;
        if (me && me.seat > 0) c.seat = me.seat as 1 | 2 | 3 | 4;
        this.hooks.onLobby?.();
        return;
      }
      case 'start':
        c.netStart(m.seed);
        this.hooks.onStart?.();
        this.log('게임 시작!', 'round');
        return;
      case 'resume':
        c.netLoad(m.snap ? (JSON.parse(m.snap.state) as SimState) : null, m.seed, m.cmds, m.upTo);
        this.hooks.onStart?.();
        this.log('재접속: 게임 상태를 받았습니다', 'good');
        return;
      case 'turn':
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
      case 'ended':
        this.log(m.won ? '승리! 기록이 저장되었습니다' : `패배 (라운드 ${m.round}) — 기록이 저장되었습니다`, m.won ? 'good' : 'bad');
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
      if (!this.gaveUp) this.link.connect(false);
    }, wait);
  }
}
