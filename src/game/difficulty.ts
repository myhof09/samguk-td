import { BALANCE } from '../../config/balance';
import { EDITION } from '../edition';
import { t, tt } from '../i18n';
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

/** OneStore / global (2026-11-02): the difficulty shown loud everywhere (the picker filled with a ✓ and a line under
 *  it, a badge on rooms, the room, the top bar, the result, my records). The web edition stays as it was. */
export const DIFF_UI = EDITION !== 'web';
if (DIFF_UI && typeof document !== 'undefined') document.documentElement.classList.add('diffui'); // (src/style.css: the picker look)

/** The two-chip picker (어려움 / 쉬움); `data-diff` on each chip, the one on has `on`. OneStore / global: the chosen one
 *  filled with a ✓ (CSS), the other dimmed, and what it means under it (the line follows the chips: CSS :has). */
export const diffChips = (easy: boolean, cls = 'diffchips') =>
  DIFF_UI
    ? `<div class="diffpick">${tt`<div class="${cls} diffbold" role="group" aria-label="난이도"><button class="wbtn diffhard ${easy ? '' : 'on'}" data-diff="hard">어려움</button><button class="wbtn diffeasy ${easy ? 'on' : ''}" data-diff="easy">쉬움</button></div>`}<span class="diffdesc"><span class="dd-hard">${t('랭킹에 들어가요')}</span><span class="dd-easy">${tt`적 체력 ${Math.round(BALANCE.enemies.easyHp * 100)}% · 랭킹 제외`}</span></span></div>`
    : tt`<div class="${cls}" role="group" aria-label="난이도"><button class="wbtn ${easy ? '' : 'on'}" data-diff="hard">어려움</button><button class="wbtn ${easy ? 'on' : ''}" data-diff="easy">쉬움</button></div>`;

/** A small difficulty badge (OneStore / global; '' on the web): red 어려움, green 쉬움. */
export const diffBadge = (easy: boolean | undefined) => (DIFF_UI ? `<span class="diffbadge ${easy ? 'easy' : 'hard'}">${easy ? t('쉬움') : t('어려움')}</span>` : '');
