// Regenerates the generated parts of docs/generals.md (boss rules and the skill tables) from config/balance.ts
// and config/generalText.ts.   npx tsx scripts/gen-generals-doc.ts [--check]   (--check: exit 1 if stale)

import { readFileSync, writeFileSync } from 'node:fs';
import { generalsDoc } from '../config/generalsDoc';

const path = 'docs/generals.md';
const old = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const next = generalsDoc(old);
if (process.argv.includes('--check')) {
  if (next !== old) {
    console.error('docs/generals.md is stale: run npx tsx scripts/gen-generals-doc.ts');
    process.exit(1);
  }
} else {
  writeFileSync(path, next);
  console.log(next === old ? 'up to date' : 'docs/generals.md updated');
}
