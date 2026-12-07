// 증강 개인: honest bot games must never be cut by dailyPlausibleRound(mode 5): checked at the start of every round and
// at the end. Prints the worst margin (kills / dmg vs the floors) and any round that would be cut.
//   npx tsx scripts/aug-plaus.ts [--from 100] [--games 12] [--bot smart|random|avg]
import { AUG_GENERALS } from '../config/augment';
import { dailyPlausibleRound } from '../src/net/daily';
import { createSim, step, type Command, type SimState } from '../src/sim';
import { AUG_CARD } from '../src/sim/aug';
import { smartChoice } from './aug-bal';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const bot = arg('--bot', 'smart');
let cut = 0;
for (let i = 0; i < Number(arg('--games', '12')); i++) {
  const seed = Number(arg('--from', '100')) + i;
  const s: SimState = createSim(seed, 'solo', false, false, true);
  step(s, [{ t: 'augGen', seat: 1, gen: AUG_GENERALS[seed % 20].name }]);
  let last = 0;
  let worst = 1e9;
  while (s.phase !== 'lost' && s.phase !== 'won' && s.round < 115) {
    const cmds: Command[] = [];
    const ag = s.ag!;
    if (ag.off && s.tick - ag.off.at === 40) {
      const c = ag.off.c.map((id) => AUG_CARD[id]);
      if (bot === 'smart') {
        const ch = smartChoice(ag);
        cmds.push('pick' in ch ? { t: 'augPick', seat: 1, i: ch.pick } : { t: 'augReroll', seat: 1, i: ch.reroll });
      } else cmds.push({ t: 'augPick', seat: 1, i: (seed + s.tick) % c.length });
    }
    step(s, cmds);
    if (s.round !== last) {
      last = s.round;
      const p = dailyPlausibleRound(s.round, s.kills[0], s.dmg.total[0], 5);
      worst = Math.min(worst, p - s.round);
      if (p < s.round) (cut++, console.log(`CUT seed ${seed} round ${s.round} -> ${p} kills ${s.kills[0]} dmg ${s.dmg.total[0].toExponential(2)}`));
    }
  }
  const p = dailyPlausibleRound(s.round, s.kills[0], s.dmg.total[0], 5);
  if (p < s.round) (cut++, console.log(`CUT END seed ${seed} round ${s.round} -> ${p} kills ${s.kills[0]} dmg ${s.dmg.total[0].toExponential(2)}`));
  console.log(`seed ${seed} ${bot} round ${s.round} plausible ${p}`);
}
console.log('cut', cut);
