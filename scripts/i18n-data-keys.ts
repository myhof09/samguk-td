// Lists the Korean data strings of the config that the global edition translates at display time (td()): general /
// combo / boss / weapon names, quotes, the skill text templates. Used to build src/i18n/lang/*.json:
//   npx tsx scripts/i18n-data-keys.ts > keys-data.json
import * as balance from '../config/balance';
import * as bosses from '../config/bosses';
import * as weapons from '../config/weapons';
import * as quotes from '../config/generalQuotes';
import * as kits from '../config/kits';
import * as text from '../config/generalText';
import { RENDERED } from '../config/k';

const H = /[가-힣]/;
const SKIP_KEYS = new Set(['en', 'fx', 'look', 'lookEn', 'han', 'src', 'made', 'short']);
const out = new Map<string, string>(); // key -> where
const seen = new Set<unknown>();
function walk(v: unknown, where: string, key = '') {
  if (typeof v === 'string') {
    if (H.test(v) && !SKIP_KEYS.has(key) && !/^g:/.test(v)) out.set(v, where);
    return;
  }
  if (!v || typeof v !== 'object' || seen.has(v)) return;
  seen.add(v);
  for (const [k, x] of Object.entries(v)) walk(x, where, k);
}
for (const [n, m] of Object.entries({ balance, bosses, weapons, quotes, kits, text })) {
  for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
    if (k === 'GENERAL_TEXT') {
      // the skill text: only .ko (templates come through RENDERED)
      for (const g of Object.values(v as Record<string, { ko: string }>)) out.set(g.ko, 'skill');
      continue;
    }
    walk(v, `${n}.${k}`);
  }
}
const tpl: Record<string, string> = {};
for (const [r, { key }] of RENDERED) {
  if (out.get(r) === 'skill' || out.has(r)) out.delete(r); // the template key replaces the rendered text
  tpl[key] = 'tpl';
}
const res: Record<string, string> = { ...Object.fromEntries(out), ...tpl };
console.log(JSON.stringify(res, null, 1));
