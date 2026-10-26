// Node side of the determinism check: npx tsx scripts/hashgame.ts [seed]
// The browser side is the "결정성 검사" button on ?sandbox=1; both must print the same hash.
import { botGame } from '../src/sim';

const seed = Number(process.argv[2] ?? 12345);
const t0 = Date.now();
const r = botGame(seed);
console.log(JSON.stringify({ seed, ...r, ms: Date.now() - t0 }));
