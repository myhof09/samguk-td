// Room status for the start screen: one WebSocket to the Lobby DO, push-only (the server sends the
// status when the single room changes). DOM-free.

import type { LobbyMsg, RoomInfo } from './protocol';

export class LobbyFeed {
  room: RoomInfo | null = null;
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
      if (m.t === 'room') {
        this.room = m.room;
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
