// Lobby music player (wood / hanji): the current track (title, author), previous / next, every track of the game to
// pick from (grouped by category: 로비, 블록 1~6, 보스, 추악, 몽고군, 징기스칸, 병마용, 진시황, 승리 · 패배), and shuffle.
// Prev / next / shuffle stay in the picked track's category. Per viewer only (localStorage); nothing goes over the
// network; a track is fetched only when it plays.

import { audio } from './audio';
import { MUSIC_CATEGORIES, music } from './music';
import { prefs } from './prefs';
import { t, td, tt } from '../i18n';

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
    const live = !!audio.ctx;
    const groups = MUSIC_CATEGORIES.map((c) => {
      const ids = music.categoryTracks(c.key);
      const opts = ids.map((id) => {
        const t = music.info(id);
        return `<option value="${id}" ${now?.id === id ? 'selected' : ''}>${esc(t ? `${td(t.title)} — ${t.author}` : id)}</option>`;
      });
      return `<optgroup label="${esc(c.label)}">${opts.join('')}</optgroup>`;
    });
    this.el.innerHTML = tt`
      <span class="mnote">♪</span>
      <span class="mtitle">${live ? (now ? `${esc(td(now.title))} <small>${esc(now.author)}</small>` : '…') : t('화면을 누르면 음악이 나와요')}</span>
      <button class="wbtn mprev" title="이전 곡"><svg class="micon" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button>
      <button class="wbtn mnext" title="다음 곡"><svg class="micon" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button>
      <select class="uisel mlist" title="곡 고르기 (이전 · 다음 · 셔플은 고른 곡의 분류 안에서)">${now ? '' : t('<option value="" selected>곡 고르기</option>')}${groups.join('')}</select>
      <button class="wbtn mshuf ${prefs.lobbyShuffle ? 'on' : ''}" title="셔플">셔플</button>`;
    this.el.querySelector<HTMLButtonElement>('.mprev')!.onclick = () => music.lobbyPrev();
    this.el.querySelector<HTMLButtonElement>('.mnext')!.onclick = () => music.lobbyNext();
    this.el.querySelector<HTMLButtonElement>('.mshuf')!.onclick = () => music.setLobbyShuffle(!prefs.lobbyShuffle);
    this.el.querySelector<HTMLSelectElement>('.mlist')!.onchange = (e) => music.lobbyPick((e.target as HTMLSelectElement).value);
  }
}
