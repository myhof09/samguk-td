// Small room chat panel (DOM). One element, moved between the room screen and the in-game
// side panel so it never covers the map. Messages go over the existing room WebSocket.

import { NET, SEAT_NAMES, type ChatLine } from '../net/protocol';
import type { Client } from './client';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export class ChatPanel {
  el: HTMLDivElement;
  private list: HTMLDivElement;
  private input: HTMLInputElement;
  private teamBtn: HTMLButtonElement;
  private teamOnly = false;

  constructor(private client: Client) {
    this.el = document.createElement('div');
    this.el.className = 'chat';
    this.el.innerHTML = `
      <div class="chatlist"></div>
      <div class="chatrow">
        <button class="chatteam" title="팀 채팅 / 전체 채팅">전체</button>
        <input class="chatin" maxlength="${NET.chatMax}" placeholder="채팅 (Enter)">
        <button class="chatsend">보내기</button>
      </div>`;
    this.list = this.el.querySelector('.chatlist')!;
    this.input = this.el.querySelector('.chatin')!;
    this.teamBtn = this.el.querySelector('.chatteam')!;
    this.teamBtn.onclick = () => {
      this.teamOnly = !this.teamOnly;
      this.render();
    };
    this.el.querySelector<HTMLButtonElement>('.chatsend')!.onclick = () => this.send();
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // game hotkeys must not fire while typing
      if (e.key === 'Enter') this.send();
    });
  }

  private send() {
    const text = this.input.value.trim();
    if (!text || !this.client.net) return;
    this.client.net.send({ t: 'chat', text: text.slice(0, NET.chatMax), team: this.teamOnly });
    this.input.value = '';
  }

  /** Put the panel inside `parent` (room screen or game side panel). */
  mount(parent: HTMLElement) {
    if (this.el.parentElement !== parent) parent.appendChild(this.el);
    this.render();
  }

  render() {
    const net = this.client.net;
    this.el.style.display = net ? '' : 'none';
    const seat = net?.me?.seat ?? 0;
    const team = seat ? (seat <= 2 ? 'A' : 'B') : '';
    this.teamBtn.textContent = this.teamOnly && team ? `${team}팀` : '전체';
    this.teamBtn.classList.toggle('on', this.teamOnly && !!team);
    this.teamBtn.disabled = !team;
    const atBottom = this.list.scrollTop + this.list.clientHeight >= this.list.scrollHeight - 4;
    this.list.innerHTML = this.client.chat
      .map((l: ChatLine) => {
        const tag = l.team < 0 ? '' : `<b class="team${l.team === 0 ? 'A' : 'B'}">[${l.team === 0 ? 'A' : 'B'}팀]</b> `;
        const who = `${esc(l.nick)}${l.seat ? `(${SEAT_NAMES[l.seat]})` : ''}`;
        return `<div>${tag}<span class="dim">${who}:</span> ${esc(l.text)}</div>`;
      })
      .join('');
    if (atBottom) this.list.scrollTop = this.list.scrollHeight;
  }
}
