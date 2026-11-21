// The kingdoms' look, client only: one Korean letter (위 촉 오 군; since 2026-10-30, the hanja before) and one muted flag
// color each, used wherever a kingdom shows (unit marks and cards, 진영 시너지 lines, the 진영 통일 banners and progress,
// the 도감, the manual). A swallowtail flag with the big letter (font 'KingdomHanja': art/fonts/subset.py, Noto Sans KR
// Black, bold at tile size), so a kingdom never reads as a team marker (홍군 / 청군 / 황군 / 녹군 are plain chips and board
// colors). 이순신's 조선 keeps its own color. `han` (the traditional characters) stays for titles and tooltips.

import { LOOK } from '../../config/balance';
import { lang, t, tt } from '../i18n';
import { GLOBAL } from '../edition';

export interface KingdomLook {
  ko: string; // the flag's letter
  han: string; // traditional characters (titles, tooltips)
  color: string; // the flag cloth (muted)
  edge: string; // its darker border
}

export const KINGDOM: Record<string, KingdomLook> = {
  위: { ko: '위', han: String.fromCodePoint(0x9b4f), color: '#3b5478', edge: '#22324a' }, // 魏 blue
  촉: { ko: '촉', han: String.fromCodePoint(0x8700), color: '#4b7552', edge: '#2c4631' }, // 蜀 green
  오: { ko: '오', han: String.fromCodePoint(0x5433), color: '#8e3a2f', edge: '#55211b' }, // 吳 red (U+5433, not 吴 U+5434)
  군웅: { ko: '군', han: String.fromCodePoint(0x7fa4, 0x96c4), color: '#77746c', edge: '#47453f' }, // 群雄 grey
  조선: { ko: '조', han: String.fromCodePoint(0x671d, 0x9bae), color: '#1f8f9f', edge: '#0f525c' }, // 朝鮮 teal (2026-11-01: a kingdom of its own)
  일본: { ko: '일', han: String.fromCodePoint(0x65e5, 0x672c), color: '#9b3b4e', edge: '#5c1f2b' }, // 日本 crimson
};

/** A kingdom's color (조선 and unknown: LOOK.generalFaction as before). */
export const kingdomColor = (k: string): string => KINGDOM[k]?.color ?? LOOK.generalFaction[k] ?? '#555555';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** A small swallowtail flag with the kingdom's letter (`size`: s inline, m chips, l banners); 조선: a plain badge. */
export function flagHtml(k: string, size: 'xs' | 's' | 'm' | 'l' = 's', title = tt`${t(k)} 진영`): string {
  const look = KINGDOM[k];
  if (!look) return `<span class="kflag kflag-${size} plain" title="${esc(title)}" style="--kc:${kingdomColor(k)};--ke:#00000088"><b>${esc(k.slice(0, 1))}</b></span>`;
  return `<span class="kflag kflag-${size}" title="${esc(title)}" style="--kc:${look.color};--ke:${look.edge}"><b>${GLOBAL && lang !== 'ko' ? [...look.han][0] : look.ko}</b></span>`;
}
