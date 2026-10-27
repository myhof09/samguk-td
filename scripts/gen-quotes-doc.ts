// docs/generals-quotes.md from config/generalQuotes.ts (test/announce.test.ts fails when the doc is stale).
//   npx tsx scripts/gen-quotes-doc.ts
import { writeFileSync } from 'node:fs';
import { quotesDoc } from '../src/game/announcePlan';

writeFileSync(new URL('../docs/generals-quotes.md', import.meta.url), quotesDoc());
console.log('docs/generals-quotes.md written');
