// Small room chat panel (DOM). One element, moved between the room screen and the in-game
// side panel so it never covers the map. Messages go over the existing room WebSocket.

import { NET, SEAT_NAMES, type ChatLine } from '../net/protocol';
import type { Client } from './client';
import { prefs, savePrefs } from './prefs';
import { t, td, tt } from '../i18n';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export class ChatPanel {
  el: HTMLDivElement;
  private list: HTMLDivElement;
  private input: HTMLInputElement;
  private teamBtn: HTMLButtonElement;
  private specBtn: HTMLButtonElement;
  private teamOnly = false;

  constructor(private client: Client) {
    this.el = document.createElement('div');
    this.el.className = 'chat';
    this.el.innerHTML = tt`
      <div class="chatlist"></div>
      <div class="chatrow">
        <button class="wbtn sm chatteam" title="팀 채팅 / 전체 채팅">전체</button>
        <button class="wbtn sm chatspec" title="관전자 채팅 보기 / 숨기기">관전 채팅</button>
        <input class="chatin" maxlength="${NET.chatMax}" placeholder="채팅 (Enter)">
        <button class="wbtn sm chatsend">보내기</button>
      </div>`;
    this.list = this.el.querySelector('.chatlist')!;
    this.input = this.el.querySelector('.chatin')!;
    this.teamBtn = this.el.querySelector('.chatteam')!;
    this.specBtn = this.el.querySelector('.chatspec')!;
    this.specBtn.onclick = () => {
      prefs.specChat = !prefs.specChat;
      savePrefs();
      this.render();
    };
    this.teamBtn.onclick = () => {
      this.teamOnly = !this.teamOnly;
      this.render();
    };
    this.el.querySelector<HTMLButtonElement>('.chatsend')!.onclick = () => this.send();
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // game hotkeys must not fire while typing
      if (e.key === 'Enter' && !e.isComposing) this.send(); // not the Enter that ends a Korean (IME) syllable
      else if (e.key === 'Escape') this.input.blur(); // back to the hotkeys
    });
  }

  private send() {
    const text = this.input.value.trim();
    if (!text || !this.client.net) return;
    const max = this.client.net.seated ? NET.chatMax : NET.specChatMax;
    this.client.net.send({ t: 'chat', text: text.slice(0, max), team: this.teamOnly });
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
    const team = seat ? (seat === 1 ? 'A' : 'B') : '';
    this.teamBtn.textContent = this.teamOnly && team ? tt`${team}팀` : t('전체');
    this.teamBtn.classList.toggle('on', this.teamOnly && !!team);
    this.teamBtn.disabled = !team;
    // players may hide the spectators' chat; spectators always see it (it is their channel)
    const seated = !!net?.seated;
    this.specBtn.style.display = seated ? '' : 'none';
    this.specBtn.classList.toggle('on', prefs.specChat);
    this.input.maxLength = seated ? NET.chatMax : NET.specChatMax;
    this.input.placeholder = seated ? t('채팅 (Enter)') : tt`관전자 채팅 (Enter, ${NET.specChatEveryMs / 1000}초에 1번)`;
    const atBottom = this.list.scrollTop + this.list.clientHeight >= this.list.scrollHeight - 4;
    this.list.innerHTML = this.client.chat
      .filter((l: ChatLine) => !l.spec || !seated || prefs.specChat)
      .map((l: ChatLine) => {
        const tag = l.spec ? t('<b class="spec">[관전]</b> ') : l.team < 0 ? '' : tt`<b class="team${l.team === 0 ? 'A' : 'B'}">[${l.team === 0 ? 'A' : 'B'}팀]</b> `;
        const who = `${esc(l.nick)}${l.seat ? `(${td(SEAT_NAMES[l.seat])})` : ''}`;
        return `<div>${tag}<span class="dim">${who}:</span> ${esc(l.text)}</div>`;
      })
      .join('');
    if (atBottom) this.list.scrollTop = this.list.scrollHeight;
  }
}
