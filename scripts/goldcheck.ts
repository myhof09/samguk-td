// Gold patch check: smart bots (one per team), seeds 0..N-1: clear rate, losses by 5-round bucket, and the coins a
// team gains during rounds 10 / 30 / 50 (all sources, in whole coins incl. fractions).  npx tsx scripts/goldcheck.ts [N]
import { createSim, smartBotCommand, step, type Command, type SimState } from '../src/sim';
const N = Number(process.argv[2] ?? 200);
const money = (s: SimState, t: 0 | 1) => s.teams[t].coins + ((s.teams[t] as { coinFrac?: number }).coinFrac ?? 0) / 100;
let clears = 0;
let ticks = 0;
const lost = new Map<number, number>();
const inc = new Map<number, { sum: number; n: number }>();
for (let i = 0; i < N; i++) {
  const s = createSim(i);
  let round = 0;
  let got = [0, 0];
  while (s.phase !== 'lost' && s.phase !== 'won') {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) for (const t of [0, 1] as const) { const c = smartBotCommand(s, t, t === 0 ? 1 : 2); if (c) cmds.push(c); }
    const before = [money(s, 0), money(s, 1)];
    const r0 = s.round;
    step(s, cmds);
    for (const t of [0, 1] as const) {
      const d = money(s, t) - before[t];
      if (d > 0) got[t] += d; // income only (spending lowers it)
    }
    if (s.round !== r0) {
      // the round that just ended: record its income
      if ([10, 30, 50].includes(round)) {
        const a = inc.get(round) ?? { sum: 0, n: 0 };
        a.sum += got[0] + got[1];
        a.n += 2;
        inc.set(round, a);
      }
      round = s.round;
      got = [0, 0];
    }
  }
  ticks += s.tick;
  if (s.phase === 'won') clears++;
  else lost.set(Math.floor((s.round - 1) / 5) * 5 + 1, (lost.get(Math.floor((s.round - 1) / 5) * 5 + 1) ?? 0) + 1);
}
console.log(`clears ${clears}/${N} (${((100 * clears) / N).toFixed(1)}%) · average game ${(ticks / N / 20 / 60).toFixed(1)} min (${Math.round(ticks / N)} ticks)`);
console.log('losses by round: ' + [...lost.entries()].sort((a, b) => a[0] - b[0]).map(([r, n]) => `${r}-${r + 4}: ${n}`).join(' · '));
console.log('coins per team in the round: ' + [10, 30, 50].map((r) => { const a = inc.get(r); return `r${r} ${a ? (a.sum / a.n).toFixed(1) : '-'} (${a ? a.n / 2 : 0} games)`; }).join(' · '));
