// Team damage capacity per round: smart-bot games with enemies that cannot die (huge HP, castle immortal), so a
// team's damage in a round is its full throughput against that round's wave. Prints, per round, the median and
// the 10th / 90th percentile team capacity and the ratio to the current wave HP (one side), for fitting the
// enemy HP curve.   npx tsx scripts/balance-capacity.ts [games=40]

import { BALANCE } from '../config/balance';
import { createSim, enemyMaxHp, isBossRound, smartBotCommand, step, type Command, type Seat, type TeamId } from '../src/sim';

const games = Number(process.argv[2] ?? 40);
const BIG = 1e6;
const hpMult0 = BALANCE.enemies.hpMult;
(BALANCE.enemies as { hpMult: number }).hpMult = hpMult0 * BIG;
const seats: [TeamId, Seat][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
];
const cap: number[][] = [...Array(61)].map(() => []);
const waveHp: number[] = Array(61).fill(0);
for (let g = 0; g < games; g++) {
  const s = createSim(500_009 + g * 104_729);
  let round = 0;
  while (s.round <= 60 && s.phase !== 'won') {
    const cmds: Command[] = [];
    for (const [i, [team, seat]] of seats.entries()) if ((s.tick + i * 2) % 5 === 0) {
      const c = smartBotCommand(s, team, seat);
      if (c) cmds.push(c);
    }
    const before = [...s.dmg.round];
    step(s, cmds);
    s.castleHp = BALANCE.castle.hp;
    if ((s.phase as string) === 'lost') s.phase = 'running';
    if (s.round !== round) {
      if (round > 0) for (const t of [0, 1]) cap[round].push(before[t]);
      round = s.round;
      if (g === 0) waveHp[round] = s.wave.reduce((a, w) => a + w.hp, 0) / BIG; // one side, at the normal multiplier
    }
    if (s.round === 60 && s.roundTick >= BALANCE.rounds.seconds * BALANCE.ticksPerSecond - 1) {
      for (const t of [0, 1]) cap[60].push(s.dmg.round[t]);
      break;
    }
  }
}
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] ?? 0;
console.log('round  p10  median  p90  waveHp  median/wave' + '');
for (let r = 1; r <= 60; r++) {
  const m = q(cap[r], 0.5);
  console.log(`${String(r).padStart(2)}${isBossRound(r) ? 'B' : ' '} ${Math.round(q(cap[r], 0.1))} ${Math.round(m)} ${Math.round(q(cap[r], 0.9))} ${Math.round(waveHp[r])} ${(m / Math.max(1, waveHp[r])).toFixed(2)}`);
}
void enemyMaxHp;
