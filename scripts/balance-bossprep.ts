// Boss preparation check: smart-bot games; when each boss spawns, the power-weighted counter multiplier of each
// team's field against it (1 = neutral), with and without the bot's boss preparation (SMART.bossPrep).
//   npx tsx scripts/balance-bossprep.ts [games=40]

import { BALANCE } from '../config/balance';
import { counterMultiplier, createSim, isBossRound, SMART, smartBotCommand, step, unitDef, type Command, type Seat, type TeamId } from '../src/sim';

const games = Number(process.argv[2] ?? 40);
const seats: [TeamId, Seat][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [1, 4],
];
for (const prep of [0, 1, 2]) {
  SMART.bossPrep = prep;
  const at: Record<number, { sum: number; n: number; swaps: number }> = {};
  for (let g = 0; g < games; g++) {
    const s = createSim(100_003 + g * 7919);
    let swaps = 0;
    while (s.phase !== 'won' && s.phase !== 'lost') {
      const cmds: Command[] = [];
      for (const [i, [team, seat]] of seats.entries()) if ((s.tick + i * 2) % 5 === 0) {
        const c = smartBotCommand(s, team, seat);
        if (c) cmds.push(c);
        if (c?.t === 'place' && isBossRound(s.round + 1) && s.units.some((u) => u.team === team && u.cell === c.cell)) swaps++;
      }
      const round = s.round;
      step(s, cmds);
      if (s.round !== round && isBossRound(s.round)) {
        const x = (at[s.round] ??= { sum: 0, n: 0, swaps: 0 });
        for (const t of [0, 1] as const) {
          let p = 0;
          let w = 0;
          for (const u of s.units) {
            if (u.team !== t || u.cell < 0) continue;
            const d = unitDef(u);
            const a = BALANCE.units.attackByTier[d.tier];
            p += a * counterMultiplier(d.category, s.waveCategory, true);
            w += a;
          }
          x.sum += w ? p / w : 0;
          x.n++;
        }
        x.swaps += swaps;
        swaps = 0;
      }
    }
  }
  console.log(`bossPrep=${prep}`, Object.entries(at).map(([r, v]) => `${r}: counter x${(v.sum / v.n).toFixed(2)} swaps/game ${(v.swaps / (v.n / 2)).toFixed(1)}`).join(' | '));
}
