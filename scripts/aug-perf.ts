// 증강 개인 sim speed: a smart-bot game (scripts/aug-bal.ts smartChoice) with the castle kept standing, time per round
// and hashState checkpoints (before / after a change: the same seed + commands -> the same hashes).
//   npx tsx scripts/aug-perf.ts [--to 80] [--seed 1001] [--gen 황충] [--save 60,70] [--from drafts/perf-r60.json]
//   --real: no held castle (a real game: find seeds / generals that reach a round on their own with aug-reach.ts).
//   --ticks N: only N ticks. --jump N: from a saved state straight to round N (see below).
//   --save: write the state at those rounds' start (drafts/perf-rN.json); --from: start from such a state (time a few
//   late rounds without replaying the whole game). node --cpu-prof --import tsx scripts/aug-perf.ts --from ... --to 62
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BALANCE } from '../config/balance';
import { createSim, hashState, step, type Command, type SimState } from '../src/sim';
import { botBuys, smartChoice } from './aug-bal';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const TO = Number(arg('--to', '80'));
const seed = Number(arg('--seed', '1001'));
const save = arg('--save', '').split(',').filter(Boolean).map(Number);
const from = arg('--from', '');
const TICKS = Number(arg('--ticks', '0'));
const REAL = a.includes('--real'); // (the castle falls: a real game, a build strong enough on its own) // (stop after this many ticks: a partial round)
let s: SimState;
if (from) {
  s = createSim(seed, 'solo', false, false, true); // (module set-up: the aug api)
  s = JSON.parse(readFileSync(from, 'utf8'));
} else {
  s = createSim(seed, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: arg('--gen', '황충') }]);
}
// --jump N (dev): the next round is N (round 60 has no time limit: with the castle held its wave never clears, so the
// late rounds are reached by a jump; the pile of enemies stays)
const JUMP = Number(arg('--jump', '0'));
if (JUMP) ((s.round = JUMP - 1), (s.advanceAt = s.tick));
const t0 = performance.now();
let cur = { r: s.round, ms: 0, ticks: 0, maxE: 0, maxSh: 0 };
const done = () => console.log(`round ${cur.r}: ${cur.ms.toFixed(0)} ms (${cur.ticks} ticks, ${(cur.ms / cur.ticks).toFixed(2)} ms/tick, enemies<=${cur.maxE}, shots<=${cur.maxSh}) hash ${hashState(s)}`);
let n = 0;
while (s.round <= TO && (!TICKS || n++ < TICKS)) {
  const cmds: Command[] = [];
  const ag = s.ag!;
  if (ag.off && s.tick - ag.off.at === 40) {
    const ch = smartChoice(ag);
    cmds.push('pick' in ch ? { t: 'augPick', seat: 1, i: ch.pick } : { t: 'augReroll', seat: 1, i: ch.reroll });
  }
  if (s.tick % 20 === 5) cmds.push(...botBuys(ag, 'smart', Math.random));
  const t = performance.now();
  step(s, cmds);
  if (s.round !== cur.r) {
    done();
    cur = { r: s.round, ms: 0, ticks: 0, maxE: 0, maxSh: 0 };
    if (save.includes(s.round)) (mkdirSync('drafts', { recursive: true }), writeFileSync(`drafts/perf-${arg('--tag', '')}r${s.round}.json`, JSON.stringify(s)));
  }
  cur.ms += performance.now() - t;
  cur.ticks++;
  cur.maxE = Math.max(cur.maxE, s.enemies.length);
  cur.maxSh = Math.max(cur.maxSh, s.ag!.sh.length);
  if (REAL) {
    if (s.phase === 'lost' || s.phase === 'won') break; // (--real: the castle falls as in a game)
  } else {
    s.castleHp = BALANCE.castle.hp; // keep playing
    if (s.phase === 'lost') s.phase = 'running';
  }
}
if (TICKS) done();
console.log(`cards ${s.ag!.cards.length}: ${s.ag!.cards.join(',')}`);
console.log(`total ${(total()).toFixed(1)} s`);
function total() { return (performance.now() - t0) / 1000; }
