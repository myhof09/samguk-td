// Keys that are HTML templates (a screen's markup with Korean text between the tags) are translated text node by text node:
// the catalog holds the short texts ('공격력', '초당 피해'), the markup stays as written. A key with its own catalog entry
// (the whole template) wins; those are the sentences a tag cuts in two ('멤버가 <b>한 플레이어의 필드</b>에 모두 있으면 ...').
const SPLIT = /(<[^>]*>|\{\d+\})/;
const ATTR = /\b(title|placeholder|aria-label|alt)="([^"]*[가-힣][^"]*)"/g;
const HANGUL = /[가-힣]/;
const BLOCK = /^<\/?(div|p|li|ul|ol|h[1-6]|button|section|header|label|option|optgroup|select|table|tr|td|th|br|img|input)\b/i;

export const isHtml = (k: string) => /<[a-z/][^>]*>/i.test(k);

/** Translate every Korean text node and attribute of an HTML key with `tr` (null = no entry: kept as is). */
export function mapHtml(key: string, tr: (s: string) => string | undefined): string {
  return key
    .split(SPLIT)
    .map((tok, i) => {
      if (i % 2) {
        if (!tok.startsWith('<') || !HANGUL.test(tok)) return tok;
        return tok.replace(ATTR, (_m, a: string, v: string) => `${a}="${tr(v) ?? v}"`);
      }
      if (!HANGUL.test(tok)) return tok;
      const core = tok.trim();
      const hit = tr(core);
      return hit === undefined ? tok : tok.slice(0, tok.indexOf(core)) + hit + tok.slice(tok.indexOf(core) + core.length);
    })
    .join('');
}

/** The Korean texts of an HTML key (what `mapHtml` looks up). */
export function htmlTexts(key: string): string[] {
  const out: string[] = [];
  mapHtml(key, (s) => (out.push(s), undefined));
  return out;
}

/** A sentence cut by inline tags / placeholders (needs the whole template translated, not its pieces). */
export function isFlow(key: string): boolean {
  let pending = false; // a Korean text node seen, no block boundary since
  let prev = ''; // the last token (a closing tag straight before an opening one: two siblings, not one sentence)
  for (const [i, tok] of key.split(SPLIT).entries()) {
    if (i % 2) {
      if (BLOCK.test(tok) || (/^<[a-z]/i.test(tok) && /^<\//.test(prev))) pending = false;
      prev = tok;
      continue;
    }
    if (tok !== '') prev = tok;
    if (!HANGUL.test(tok)) continue;
    if (pending) return true;
    pending = true;
  }
  return false;
}
