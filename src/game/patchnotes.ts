// "패치 내역" window on the start screen: the notes ship with the build (src/data/patchnotes.json, newest day first;
// every deploy adds that day's lines). A red NEW badge on the button while this browser has not seen the newest day.

import NOTES from '../data/patchnotes.json';
import { patchNotesEn, t, tt } from '../i18n';
import { APP_PLAY } from '../edition';

type Day = { date: string; summary?: boolean; items: [string, string][] };
const DAYS = NOTES as Day[];
// (the Play app: no lines about the other stores / editions)
const OTHER = /원스토어|ONE store|itch|플리키|Plicy|글로벌 버전|global edition/i;
const CATS: Record<string, string> = { graphics: t('🎨 그래픽'), new: t('🆕 새 기능'), map: t('🗺️ 맵·라운드'), fix: t('🐞 버그 수정'), music: t('🎵 음악'), buff: t('⬆️ 장수 상향'), nerf: t('⬇️ 장수 하향'), balance: t('⚖️ 밸런스 조정') }; // buff / nerf / balance: only when the user says to publish it
const KEY = 'samguk.patchSeen';
const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

const newest = () => DAYS[0]?.date ?? '';

/** True while there are notes newer than the last time this browser opened the window. */
export function hasNewNotes(): boolean {
  try {
    return (localStorage.getItem(KEY) ?? '') < newest();
  } catch {
    return false;
  }
}

function dayHtml(d: Day): string {
  const [, m, day] = d.date.split('-').map(Number);
  const groups = Object.keys(CATS)
    .map((c) => [c, d.items.map(([k, ko], i) => [k, patchNotesEn?.[d.date]?.[i] ?? ko, ko] as const).filter(([k, x, ko]) => k === c && !(APP_PLAY && (OTHER.test(ko) || OTHER.test(x)))).map(([, x]) => x)] as const)
    .filter(([, lines]) => lines.length);
  return tt`<section class="pnday${d.summary ? ' sum' : ''}"><h2>${m}월 ${day}일${d.summary ? t(' <small>요약</small>') : ''}</h2>${groups
    .map(([c, lines]) => `<h3>${CATS[c]}</h3><ul>${lines.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`)
    .join('')}</section>`;
}

export function showPatchNotes(onSeen?: () => void) {
  try {
    localStorage.setItem(KEY, newest());
  } catch {
    /* private mode: the badge just stays */
  }
  onSeen?.();
  const modal = document.createElement('div');
  modal.className = 'modal creditsmodal patchmodal';
  modal.innerHTML = tt`<div class="win hanji"><div class="winhead wood"><b>패치 내역</b><button class="icon">✕</button></div><div class="winbody">${DAYS.map(dayHtml).join('')}</div></div>`;
  const close = () => modal.remove();
  modal.querySelector('button')!.onclick = close;
  modal.onclick = (e) => {
    if (e.target === modal) close();
  };
  document.body.append(modal);
}
