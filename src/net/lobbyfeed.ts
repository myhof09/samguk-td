// Room status for the start screen: one WebSocket to the Lobby DO, push-only (the server sends every room's
// status when one changes). DOM-free.

import { setSeason } from './season';
import type { LobbyMsg, RoomInfo } from './protocol';

export class LobbyFeed {
  rooms: RoomInfo[] = [];
  open2 = true; // room 2 takes new games today (daily duration budget)
  maint = ''; // 서버 패치 중 (message)
  open = false;
  private ws: WebSocket | null = null;
  onChange: () => void = () => {};

  constructor(private server: string) {}

  connect() {
    if (this.ws) return;
    const ws = new WebSocket(`${this.server}/lobby`);
    this.ws = ws;
    ws.onopen = () => {
      this.open = true;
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
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.open = false;
      this.onChange();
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
