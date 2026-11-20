// Room status for the start screen: one WebSocket to the Lobby DO, push-only (the server sends every room's
// status when one changes). DOM-free.

import { setSeason } from './season';
import type { LobbyMsg, RoomInfo } from './protocol';
import type { DailyStatus } from './daily';
import { BUILD_ID } from './version';

export class LobbyFeed {
  rooms: RoomInfo[] = [];
  open2 = true; // room 2 takes new games today (daily duration budget)
  maint = ''; // 서버 패치 중 (message)
  open = false;
  day = ''; // 오늘의 도전's day (from the room list)
  daily: DailyStatus | null = null; // this player's 오늘의 도전 (sent once on connect when `who` is known)
  who: { p: string; d: string } | null = null; // profile id and device id for the status
  private ws: WebSocket | null = null;
  private retries = 0;
  /** The room server could not be reached (no answer within a few seconds, or the retries ran out): the lobby says so
   *  with 다시 시도 instead of loading forever. */
  failed = false;
  onChange: () => void = () => {};

  constructor(private server: string) {}

  connect() {
    if (this.ws) return;
    const me = this.who ? `&p=${this.who.p}&d=${encodeURIComponent(this.who.d)}` : '';
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${this.server}/lobby?v=${encodeURIComponent(BUILD_ID)}${me}`);
    } catch {
      this.failed = true;
      return void this.onChange();
    }
    this.ws = ws;
    this.failed = false;
    const slow = setTimeout(() => {
      if (this.ws !== ws || this.open) return;
      this.failed = true; // (still trying in the background; the lobby shows the message and 다시 시도)
      this.onChange();
    }, 8000);
    ws.onopen = () => {
      clearTimeout(slow);
      this.open = true;
      this.failed = false;
      this.retries = 0;
      this.onChange();
    };
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data)) as LobbyMsg;
      if (m.t === 'rooms') {
        this.rooms = m.rooms;
        this.open2 = m.open2;
        if (m.season) setSeason(m.season);
        this.maint = m.maint ?? '';
        if (m.day) this.day = m.day;
        this.onChange();
      } else if (m.t === 'daily') {
        const { t: _t, ...st } = m;
        this.daily = st;
        this.day = st.day;
        this.onChange();
      }
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.open = false;
      this.onChange();
      // dropped (the lobby restarted onto a new deploy, a network blip): back in a moment, a few times
      if (e.code !== 1000 && this.retries < 3) setTimeout(() => this.ws || this.connect(), 1000 * ++this.retries);
      else if (e.code !== 1000) {
        clearTimeout(slow);
        this.failed = true;
        this.onChange();
      }
    };
  }

  /** 다시 시도 (the lobby, after a failure): a fresh connection, the retries counted again. */
  retry() {
    this.retries = 0;
    this.failed = false;
    this.close();
    this.connect();
  }

  /** Who I am (오늘의 도전 status): a socket already open or opening asks again with it. */
  setWho(who: { p: string; d: string }) {
    this.who = who;
    if (this.ws && !this.daily) {
      this.close();
      this.connect();
    }
  }

  /** Ask again for my status (오늘의 도전 just ended): a fresh connection brings it. */
  recheck() {
    if (!this.ws) return;
    this.daily = null;
    this.close();
    this.connect();
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    this.open = false;
    ws?.close(1000, 'bye');
    this.onChange();
  }
}
