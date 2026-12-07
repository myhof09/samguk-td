import { lang, tt } from '../i18n';
// Number formatting for damage (Korean units): 12,345 -> 1.2만, 340,000 -> 34만, 123,456,789 -> 1.2억, 2.3e15 -> 2334조, past 1e16 경.
// (The global edition: 万 / 亿 / 億 in 中文 and 日本語, K / M / B / T / Q in English.)

export function fmtDmg(n: number): string {
  if (lang === 'en') {
    if (n >= 1e15) return `${+(n / 1e15).toFixed(n >= 1e16 ? 0 : 1)}Q`;
    if (n >= 1e12) return `${+(n / 1e12).toFixed(n >= 1e13 ? 0 : 1)}T`;
    if (n >= 1e9) return `${+(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
    if (n >= 1e6) return `${+(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
    if (n >= 1e3) return `${+(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K`;
    return Math.round(n).toLocaleString('en-US');
  }
  if (n >= 1e16) return tt`${+(n / 1e16).toFixed(n >= 1e17 ? 0 : 1)}경`;
  if (n >= 1e12) return tt`${+(n / 1e12).toFixed(n >= 1e13 ? 0 : 1)}조`;
  if (n >= 1e8) return tt`${+(n / 1e8).toFixed(n >= 1e9 ? 0 : 1)}억`;
  if (n >= 1e4) return tt`${+(n / 1e4).toFixed(n >= 1e5 ? 0 : 1)}만`;
  return Math.round(n).toLocaleString('ko-KR');
}
