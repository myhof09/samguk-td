// 증강 개인: the average reached round of smart-bot games (a before / after check of a sim change: same seeds, same
// generals).   npx tsx scripts/aug-reach.ts [--games 40] [--max 45] [--from 1000]
import { AUG_GENERALS } from '../config/augment';
import { playAug } from './aug-bal';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const N = Number(arg('--games', '40'));
const MAX = Number(arg('--max', '45'));
const FROM = Number(arg('--from', '1000'));
const gens = AUG_GENERALS.map((g) => g.name);
const r: number[] = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) r.push(playAug(FROM + i, gens[i % gens.length], { bot: 'smart', max: MAX }).round);
const mean = r.reduce((p, c) => p + c, 0) / r.length;
const sd = Math.sqrt(r.reduce((p, c) => p + (c - mean) ** 2, 0) / r.length);
console.log(`${N} games (max ${MAX}): reached round ${mean.toFixed(2)} (sd ${sd.toFixed(1)}, se ${(sd / Math.sqrt(N)).toFixed(2)}); at max ${r.filter((x) => x >= MAX).length}; ${((Date.now() - t0) / 1000).toFixed(0)} s`);
console.log(r.join(','));
