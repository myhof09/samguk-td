// Room status for the start screen: one WebSocket to the Lobby DO, push-only (the server sends every room's
// status when one changes). DOM-free.

import { setSeason } from './season';
import type { LobbyMsg, RoomInfo } from './protocol';
import { BUILD_ID } from './version';

export class LobbyFeed {
  rooms: RoomInfo[] = [];
  open2 = true; // room 2 takes new games today (daily duration budget)
  maint = ''; // 서버 패치 중 (message)
  open = false;
  private ws: WebSocket | null = null;
  private retries = 0;
  onChange: () => void = () => {};

  constructor(private server: string) {}

  connect() {
    if (this.ws) return;
    const ws = new WebSocket(`${this.server}/lobby?v=${encodeURIComponent(BUILD_ID)}`);
    this.ws = ws;
    ws.onopen = () => {
      this.open = true;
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
    };
  }

  close() {
    const ws = this.ws;
    this.ws = null;
    this.open = false;
    ws?.close(1000, 'bye');
    this.onChange();
  }
}
