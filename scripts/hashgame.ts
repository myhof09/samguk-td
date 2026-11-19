// Node side of the determinism check: npx tsx scripts/hashgame.ts [seed]
// The browser side is the "결정성 검사" button on ?sandbox=1; both must print the same hash.
import { botGame, duelGame, mythGame } from '../src/sim';

const seed = Number(process.argv[2] ?? 12345);
const t0 = Date.now();
const r = botGame(seed);
console.log(JSON.stringify({ seed, ...r, ms: Date.now() - t0 }));
const t1 = Date.now();
console.log(JSON.stringify({ duel: duelGame(seed), ms: Date.now() - t1 }));
const t2 = Date.now();
console.log(JSON.stringify({ myth: mythGame(seed), ms: Date.now() - t2 }));
