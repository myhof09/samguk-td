// 축성 balance and speed: bot games on the hex field next to the same smart bot on the 1인 map (the same seeds).
//   npx tsx scripts/hexsim.ts [games=10] [--seal] [--nowalls] [--solo-only]
// Per game: the round reached; for 축성 also the blows on walls / units, walls and units lost, the most enemies at once
// and the sim's time per tick from round 40 on (the late, dense waves).
import { BALANCE } from '../config/balance';
import { createSim, smartBotCommand, step, type Command, type GameMode, type SimState } from '../src/sim';
import { HEXBOT, hexBotCommand } from '../src/sim/hexbot';

const args = process.argv.slice(2);
const games = Number(args.find((a) => /^\d+$/.test(a)) ?? 10);
if (args.includes('--seal')) HEXBOT.seal = true;
if (args.includes('--nowalls')) HEXBOT.buyWalls = false;
const TPS = BALANCE.ticksPerSecond;

interface Out { round: number; blows: number; wallsDown: number; unitsDown: number; maxEnemies: number; lateMs: number[]; leaks: number }

function play(seed: number, mode: GameMode): Out {
  const s: SimState = createSim(seed, mode);
  const o: Out = { round: 0, blows: 0, wallsDown: 0, unitsDown: 0, maxEnemies: 0, lateMs: [], leaks: 0 };
  while (s.phase !== 'lost' && s.phase !== 'won' && s.tick < 200 * 60 * TPS) {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) {
      const c = mode === 'hex' ? hexBotCommand(s, 0, 1) : smartBotCommand(s, 0, 1);
      if (c) cmds.push(c);
    }
    const a = performance.now();
    const ev = step(s, cmds);
    if (s.round >= 40) o.lateMs.push(performance.now() - a);
    for (const e of ev) {
      if (e.e === 'blow') o.blows++;
      else if (e.e === 'wallDown') o.wallsDown++;
      else if (e.e === 'unitDown') o.unitsDown++;
    }
    o.maxEnemies = Math.max(o.maxEnemies, s.enemies.length);
  }
  o.round = s.round;
  o.leaks = s.leaks;
  return o;
}

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))] ?? 0;
const rows: string[] = [];
const hexR: number[] = [];
const soloR: number[] = [];
const late: number[] = [];
for (let i = 0; i < games; i++) {
  const seed = 1000 + i * 7919;
  const solo = play(seed, 'solo');
  soloR.push(solo.round);
  if (args.includes('--solo-only')) {
    rows.push(`seed ${seed}: 1인 ${solo.round}`);
    continue;
  }
  const hex = play(seed, 'hex');
  hexR.push(hex.round);
  late.push(...hex.lateMs);
  rows.push(`seed ${seed}: 1인 ${solo.round} | 축성 ${hex.round} (leaks ${hex.leaks}, blows ${hex.blows}, walls down ${hex.wallsDown}, units down ${hex.unitsDown}, max enemies ${hex.maxEnemies}, late tick p50 ${pct(hex.lateMs, 0.5).toFixed(3)} / p99 ${pct(hex.lateMs, 0.99).toFixed(3)} ms)`);
}
console.log(rows.join('\n'));
const med = (xs: number[]) => pct(xs, 0.5);
console.log(`median round: 1인 ${med(soloR)}${hexR.length ? `, 축성 ${med(hexR)}` : ''}${late.length ? ` | 축성 tick from round 40: p50 ${pct(late, 0.5).toFixed(3)} ms, p99 ${pct(late, 0.99).toFixed(3)} ms, max ${late.reduce((a, b) => Math.max(a, b), 0).toFixed(2)} ms` : ''}`);
