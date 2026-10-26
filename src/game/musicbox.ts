// Lobby music player (wood / hanji): the current track (title, author), previous / next, a track list to pick
// from, and shuffle. Per viewer only (shuffle kept in localStorage); nothing goes over the network.

import { audio } from './audio';
import { music } from './music';
import { prefs } from './prefs';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export class MusicBox {
  el = document.createElement('div');

  constructor() {
    this.el.className = 'lmusic';
    music.onChange(() => this.render());
    audio.onUnlock(() => this.render());
    this.render();
  }

  mount(parent: HTMLElement | null) {
    if (parent && this.el.parentElement !== parent) parent.append(this.el);
  }

  render() {
    const now = music.nowPlaying;
    const list = music.playlist('lobby');
    const live = !!audio.ctx;
    this.el.innerHTML = `
      <span class="mnote">♪</span>
      <span class="mtitle">${live ? (now ? `${esc(now.title)} <small>${esc(now.author)}</small>` : '…') : '화면을 누르면 음악이 나와요'}</span>
      <button class="mprev" title="이전 곡">⏮</button>
      <button class="mnext" title="다음 곡">⏭</button>
      <select class="mlist" title="곡 고르기">${list.map((id) => `<option value="${id}" ${now?.id === id ? 'selected' : ''}>${esc(music.info(id)?.title ?? id)}</option>`).join('')}</select>
      <button class="mshuf ${prefs.lobbyShuffle ? 'on' : ''}" title="셔플">셔플</button>`;
    this.el.querySelector<HTMLButtonElement>('.mprev')!.onclick = () => music.lobbyPrev();
    this.el.querySelector<HTMLButtonElement>('.mnext')!.onclick = () => music.lobbyNext();
    this.el.querySelector<HTMLButtonElement>('.mshuf')!.onclick = () => music.setLobbyShuffle(!prefs.lobbyShuffle);
    this.el.querySelector<HTMLSelectElement>('.mlist')!.onchange = (e) => music.lobbyPick((e.target as HTMLSelectElement).value);
  }
}
