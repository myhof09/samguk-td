// The kingdoms' look, client only: one traditional hanja (by code point) and one muted flag color each, used wherever a
// kingdom shows (unit marks and cards, 진영 시너지 lines, the 진영 통일 banners and progress, the manual). A swallowtail
// flag with the big hanja (font 'KingdomHanja': art/fonts/subset.py, Noto Sans KR Black), so a kingdom never reads as
// a team marker (홍군 / 청군 / 황군 / 녹군 are plain chips and board colors). 이순신's 조선 keeps its own color.

import { LOOK } from '../../config/balance';

export interface KingdomLook {
  han: string; // traditional characters
  color: string; // the flag cloth (muted)
  edge: string; // its darker border
}

export const KINGDOM: Record<string, KingdomLook> = {
  위: { han: String.fromCodePoint(0x9b4f), color: '#3b5478', edge: '#22324a' }, // 魏 blue
  촉: { han: String.fromCodePoint(0x8700), color: '#4b7552', edge: '#2c4631' }, // 蜀 green
  오: { han: String.fromCodePoint(0x5433), color: '#8e3a2f', edge: '#55211b' }, // 吳 red (U+5433, not 吴 U+5434)
  군웅: { han: String.fromCodePoint(0x7fa4, 0x96c4), color: '#77746c', edge: '#47453f' }, // 群雄 grey
};

/** A kingdom's color (조선 and unknown: LOOK.generalFaction as before). */
export const kingdomColor = (k: string): string => KINGDOM[k]?.color ?? LOOK.generalFaction[k] ?? '#555555';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** A small swallowtail flag with the kingdom's hanja (`size`: s inline, m chips, l banners); 조선: a plain badge. */
export function flagHtml(k: string, size: 's' | 'm' | 'l' = 's', title = `${k} 진영`): string {
  const look = KINGDOM[k];
  if (!look) return `<span class="kflag kflag-${size} plain" title="${esc(title)}" style="--kc:${kingdomColor(k)};--ke:#00000088"><b>${esc(k.slice(0, 1))}</b></span>`;
  return `<span class="kflag kflag-${size}${look.han.length > 1 ? ' two' : ''}" title="${esc(title)}" style="--kc:${look.color};--ke:${look.edge}"><b>${look.han}</b></span>`;
}
