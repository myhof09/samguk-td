// Public room list: one WebSocket to the Lobby DO, push-only (the server sends the full
// list when a room changes). DOM-free.

import type { LobbyMsg, RoomInfo } from './protocol';

export class LobbyFeed {
  rooms: RoomInfo[] = [];
  gamesLeft = -1; // today's remaining full games (server duration budget), -1 = unknown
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
        this.gamesLeft = m.gamesLeft;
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
