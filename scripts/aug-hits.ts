// 증강 개인: the biggest single hit (업적 일격필살 tiers) over bot games: the max hit so far when rounds 20 / 40 / 60 begin
// and at the game's end. The bot of scripts/aug-bal.ts (best rarity mostly, rerolls on silver).
//   npx tsx scripts/aug-hits.ts [--games 4] [--gens 황충,하후연,...]
import { AUG_GENERALS } from '../config/augment';
import { AUG_CARD } from '../src/sim/aug';
import { createSim, step, type Command } from '../src/sim';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const GAMES = Number(arg('--games', '4'));
const GENS = arg('--gens', 'all') === 'all' ? AUG_GENERALS.map((g) => g.name) : arg('--gens', '').split(',');
const RANK = { silver: 0, gold: 1, prism: 2 } as const;
const AT = [20, 30, 40, 50, 60];
const by: Record<number, number[]> = Object.fromEntries(AT.map((r) => [r, []]));
const ends: number[] = [];
for (const gen of GENS)
  for (let i = 0; i < GAMES; i++) {
    const seed = 1000 + i;
    let x = (seed * 7919 + gen.length) >>> 0 || 1;
    const r = () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296);
    const s = createSim(seed, 'solo', false, false, true);
    step(s, [{ t: 'augGen', seat: 1, gen }]);
    let last = s.round;
    while (s.phase !== 'lost' && s.phase !== 'won' && s.round < 120) {
      const cmds: Command[] = [];
      const ag = s.ag!;
      if (ag.off && s.tick - ag.off.at === 40) {
        const c = ag.off.c.map((id) => AUG_CARD[id]);
        const best = Math.max(...c.map((y) => RANK[y.r]));
        if (best === 0 && ag.rr > 0 && r() < 0.7) cmds.push({ t: 'augReroll', seat: 1, i: Math.floor(r() * c.length) });
        else {
          const top = c.map((y, j) => [y, j] as const).filter(([y]) => RANK[y.r] === best);
          cmds.push({ t: 'augPick', seat: 1, i: r() < 0.65 ? top[Math.floor(r() * top.length)][1] : Math.floor(r() * c.length) });
        }
      }
      step(s, cmds);
      if (s.round !== last) {
        last = s.round;
        if (AT.includes(s.round)) by[s.round].push(s.ag!.q.maxHit ?? 0);
      }
    }
    ends.push(s.ag!.q.maxHit ?? 0);
    console.log(`${gen} #${i}: round ${s.round}, max hit ${Math.round(s.ag!.q.maxHit ?? 0).toLocaleString()}`);
  }
const q = (v: number[], p: number) => (v.length ? [...v].sort((m, n) => m - n)[Math.min(v.length - 1, Math.floor(p * v.length))] : 0);
const f = (n: number) => Math.round(n).toLocaleString();
for (const r of AT) console.log(`round ${r}: ${by[r].length} games, max hit median ${f(q(by[r], 0.5))}, p90 ${f(q(by[r], 0.9))}, max ${f(q(by[r], 1))}`);
console.log(`game end: median ${f(q(ends, 0.5))}, p90 ${f(q(ends, 0.9))}, max ${f(q(ends, 1))}`);
