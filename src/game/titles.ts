// 칭호 next to a nickname (room list, room lobby, rankings, 기록지, spectating, game details): an achievement's title, or a
// seasonal one with its season ("S3 정복왕 (1인)"). DOM-free and light (no scene / Phaser), for every screen.

import { ACH_BY_ID, isRedTitle, SEASON_TITLES } from '../net/achieve';
import { seasonNo } from '../net/season';
import { td } from '../i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const MODE_NAME: Record<string, string> = { '1': '1인', '2': '2인 협동', '4': '4인' };

/** A title's text ('' for an unknown id). Seasonal ones carry the season: "S3 정복왕 (1인)". */
export function titleText(id: string | undefined): string {
  if (!id) return '';
  if (id.startsWith('a:')) {
    const a = ACH_BY_ID[id.slice(2)];
    return a?.title ? td(a.title) : '';
  }
  const s = SEASON_TITLES.find((x) => x.id === id);
  if (!s) return '';
  const no = seasonNo();
  return `${no > 0 ? `S${no} ` : ''}${td(s.name)}${s.mode ? ` (${td(MODE_NAME[s.mode])})` : ''}`;
}

/** THE title badge (docs/ui-kit.md "Title badges"): one shape, height, padding, border, flat fill and font everywhere a
 *  title shows; only the text and its colour (text + border) differ. tone: an achievement tier 0-4, 'gold' (a season's
 *  first place) or 'red' (오늘의 패자). */
export function titleBadge(text: string, tone: number | 'gold' | 'red'): string {
  return text ? `<span class="ptitle pt${tone}">${esc(text)}</span>` : '';
}

/** The title next to a nickname (HTML; '' = none). */
export function titleTag(id: string | undefined): string {
  const text = titleText(id);
  if (!text) return '';
  // (a first place: a season's in gold, 오늘의 패자 in red)
  const tone = isRedTitle(id) ? (id!.startsWith('s:') ? 'gold' : 'red') : id!.startsWith('a:') ? ACH_BY_ID[id!.slice(2)]?.tier ?? 0 : 4;
  return titleBadge(text, tone);
}
