// How many general draws (the real rollDrawDef) it takes to hold a kingdom's roster: before (the 4 old kingdoms, the old pool,
// all 13) and after (6 kingdoms, the new pool, 12 of 13 and, for comparison, 13 of 13). Draws only: no merges or sales, which
// the kingdom's own count does not change. Prints the median / mean number of generals drawn and of 5-coin draws (generals
// are 10% of draws: 8 + 1.5 + 0.5).    npx tsx scripts/realm-odds.ts [trials=4000]
import { BALANCE, GENERALS } from '../config/balance';
import { createSim, GENERALS_BY_TIER, rollDrawDef, getDef } from '../src/sim';

const trials = Number(process.argv[2] ?? 4000);
const NEWF = new Set(['조선', '일본']);
const NEW_IDS = new Set(Object.values(GENERALS).flat().filter((g) => g.faction && NEWF.has(g.faction) && g.id !== 'yisunsin').map((g) => g.name));
const fullPool = GENERALS_BY_TIER.map((l) => [...l]);

function setPool(old: boolean) {
  GENERALS_BY_TIER.forEach((l, i) => {
    l.length = 0;
    l.push(...fullPool[i].filter((d) => !(old && (NEW_IDS.has(d.name) || d.name === '이순신'))));
  });
}
function draws(kingdom: string, need: number, seed: number): { gens: number; draws: number } {
  const s = createSim(seed);
  const roster = new Set(Object.values(GENERALS).flat().filter((g) => g.faction === kingdom).map((g) => `g:${g.name}`));
  const have = new Set<string>();
  let n = 0;
  let d = 0;
  while (have.size < need) {
    const def = rollDrawDef(s);
    d++;
    if (getDef(def).tier >= 3) n++;
    if (roster.has(def)) have.add(def);
    if (d > 1e6) throw new Error('never');
  }
  return { gens: n, draws: d };
}
function stat(kingdom: string, need: number) {
  const a = Array.from({ length: trials }, (_, i) => draws(kingdom, need, 1000 + i));
  const med = (f: (x: (typeof a)[number]) => number) => [...a].map(f).sort((x, y) => x - y)[trials >> 1];
  const mean = (f: (x: (typeof a)[number]) => number) => a.reduce((t, x) => t + f(x), 0) / trials;
  return `generals drawn: median ${med((x) => x.gens)}, mean ${mean((x) => x.gens).toFixed(0)} | draws: median ${med((x) => x.draws)}, mean ${mean((x) => x.draws).toFixed(0)}`;
}
const old = ['위', '촉', '오', '군웅'];
setPool(true);
console.log('BEFORE (old pool, 13 of 13)');
for (const k of old) console.log(k.padEnd(3), stat(k, 13));
setPool(false);
console.log(`AFTER (new pool, ${BALANCE.realm.need} of 13)`);
for (const k of BALANCE.realm.kingdoms) console.log(k.padEnd(3), stat(k, BALANCE.realm.need));
console.log('AFTER, 13 of 13 for comparison');
for (const k of BALANCE.realm.kingdoms) console.log(k.padEnd(3), stat(k, 13));
