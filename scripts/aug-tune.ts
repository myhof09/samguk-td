// 증강 개인: the late HP curve (AUG.hp.flatFrom / late) by real bot games: one part of a parallel run, JSON lines.
//   npx tsx scripts/aug-tune.ts --flat 50 --late 1.08 --from 3000 --games 25 [--bot smart|random] [--max 115]
import { AUG, AUG_GENERALS } from '../config/augment';
import { playAug } from './aug-bal';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
(AUG.hp as { flatFrom: number }).flatFrom = Number(arg('--flat', String(AUG.hp.flatFrom)));
(AUG.hp as { late: number }).late = Number(arg('--late', String(AUG.hp.late)));
if (a.includes('--twin')) (AUG.hp as { twin: number }).twin = Number(arg('--twin', '2'));
if (a.includes('--growth')) (AUG.hp as { growth: number }).growth = Number(arg('--growth', '1.29'));
if (a.includes('--late2')) (AUG.hp as { late2: number }).late2 = Number(arg('--late2', '1.12'));
if (a.includes('--from2')) (AUG.hp as { late2From: number }).late2From = Number(arg('--from2', '9999'));
if (a.includes('--floor')) (AUG.cc as { floor: number }).floor = Number(arg('--floor', '0.25'));
if (a.includes('--bossfloor')) (AUG.cc as { bossFloor: number }).bossFloor = Number(arg('--bossfloor', '0.15'));
if (a.includes('--ccmax')) (AUG.cc as { max: number }).max = Number(arg('--ccmax', '5'));
if (a.includes('--ccw')) (AUG.cc as { window: number }).window = Number(arg('--ccw', '4'));
if (a.includes('--ccstep')) (AUG.cc as { step: number }).step = Number(arg('--ccstep', '0.5'));
if (a.includes('--mult')) (AUG.hp as { mult: number }).mult = Number(arg('--mult', '1'));
if (a.includes('--flat2')) (AUG.hp as { flatFrom: number }).flatFrom = Number(arg('--flat2', '40'));
const bot = arg('--bot', 'smart') as 'smart' | 'random';
const from = Number(arg('--from', '3000'));
const gens = AUG_GENERALS.map((g) => g.name);
for (let i = 0; i < Number(arg('--games', '25')); i++) {
  const seed = from + i;
  const t = Date.now();
  const g = playAug(seed, gens[seed % gens.length], { bot, max: Number(arg('--max', '115')) });
  console.log(JSON.stringify({ seed, round: g.round, rush: g.rush, held: g.held, syn: g.syn, picks: g.picks, s: Math.round((Date.now() - t) / 1000) }));
}
