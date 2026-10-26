// Number formatting for damage (Korean units): 12,345 -> 1.2만, 340,000 -> 34만, 123,456,789 -> 1.2억.

export function fmtDmg(n: number): string {
  if (n >= 1e8) return `${+(n / 1e8).toFixed(n >= 1e9 ? 0 : 1)}억`;
  if (n >= 1e4) return `${+(n / 1e4).toFixed(n >= 1e5 ? 0 : 1)}만`;
  return Math.round(n).toLocaleString('ko-KR');
}
