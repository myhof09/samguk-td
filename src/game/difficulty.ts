import { tt } from '../i18n';
// 난이도 (어려움 / 쉬움): this player's choice, kept in this browser. It decides 1인 / 혼자 연습 games, the rooms they
// make and the quick-match queue they join (a room's own setting decides a room game: the host picks it there).
// 쉬움 = enemy HP x BALANCE.enemies.easyHp; only 어려움 games count for the rankings. DOM-free.

const KEY = 'samguk-diff';

export function isEasyPref(): boolean {
  try {
    return localStorage.getItem(KEY) === 'easy';
  } catch {
    return false;
  }
}

export function setEasyPref(easy: boolean) {
  try {
    if (easy) localStorage.setItem(KEY, 'easy');
    else localStorage.removeItem(KEY);
  } catch {
    /* blocked storage: this visit only */
  }
}

/** The two-chip picker (어려움 / 쉬움); `data-diff` on each chip, the one on has `on`. */
export const diffChips = (easy: boolean, cls = 'diffchips') =>
  tt`<div class="${cls}" role="group" aria-label="난이도"><button class="wbtn ${easy ? '' : 'on'}" data-diff="hard">어려움</button><button class="wbtn ${easy ? 'on' : ''}" data-diff="easy">쉬움</button></div>`;
