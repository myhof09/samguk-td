// The list of what needs translating: npx tsx scripts/i18n-plan.ts <keys-all.json>  ->  JSON [[key, kind]] (kind: full | text)
import { readFileSync } from 'node:fs';
import { htmlTexts, isFlow, isHtml } from '../src/i18n/segment';

const all = JSON.parse(readFileSync(process.argv[2], 'utf8')) as [string, string][];
const out: [string, string][] = [];
const seen = new Set<string>();
const push = (k: string, kind: string) => !seen.has(k) && (seen.add(k), out.push([k, kind]));
for (const [k] of all) {
  if (!isHtml(k)) push(k, 'full');
  else if (isFlow(k)) push(k, 'full');
}
for (const [k] of all) if (isHtml(k) && !isFlow(k)) for (const s of htmlTexts(k)) push(s, 'text');
console.log(JSON.stringify(out));
