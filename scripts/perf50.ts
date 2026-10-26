// Dense-wave numbers: sim tick time at the densest waves, state (snapshot) size and hash time, and the CPU
// time a late joiner needs to replay a game up to round 50.  npx tsx scripts/perf50.ts [--flat]
// --flat: the same with WAVE_DENSITY = 1 (the numbers before dense waves).
import { BALANCE } from '../config/balance';
import { botCommand, createSim, hashState, step, type Command, type SimState } from '../src/sim';

if (process.argv.includes('--flat')) (BALANCE.rounds as { waveDensity: number[] }).waveDensity = [1];
const TPS = BALANCE.ticksPerSecond;
const toRound = 50;
const s: SimState = createSim(2026);
const log: [number, Command][] = [];
const tickMs: number[] = [];
let maxEnemies = 0;
const t0 = performance.now();
while (s.round < toRound || s.roundTick < BALANCE.rounds.seconds * TPS - 1) {
  const cmds: Command[] = [];
  if (s.tick % 5 === 0) {
    for (const team of [0, 1] as const) {
      const c = botCommand(s, team);
      if (c) cmds.push(c);
    }
  }
  for (const c of cmds) log.push([s.tick, c]);
  const a = performance.now();
  step(s, cmds);
  if (s.round >= 40) tickMs.push(performance.now() - a);
  maxEnemies = Math.max(maxEnemies, s.enemies.length);
  s.castleHp = BALANCE.castle.hp; // keep playing to round 50
  if (s.phase === 'lost') s.phase = 'running';
}
const playMs = performance.now() - t0;
// replay = what a spectator joining now does: seed + every command, no bots
const r = createSim(2026);
const byTick = new Map<number, Command[]>();
for (const [t, c] of log) byTick.set(t, [...(byTick.get(t) ?? []), c]);
const t1 = performance.now();
while (r.tick < s.tick) {
  step(r, byTick.get(r.tick) ?? []);
  r.castleHp = BALANCE.castle.hp;
  if (r.phase === 'lost') r.phase = 'running';
}
const replayMs = performance.now() - t1;
const snap = JSON.stringify(s);
const h0 = performance.now();
for (let i = 0; i < 20; i++) hashState(s);
const hashMs = (performance.now() - h0) / 20;
tickMs.sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      density: BALANCE.rounds.waveDensity.join(','),
      round: s.round,
      ticks: s.tick,
      units: s.units.length,
      maxEnemiesAlive: maxEnemies,
      tickMsAvg_r40to50: +(tickMs.reduce((a, b) => a + b, 0) / tickMs.length).toFixed(3),
      tickMsP99: +tickMs[Math.floor(tickMs.length * 0.99)].toFixed(3),
      tickMsMax: +tickMs[tickMs.length - 1].toFixed(2),
      replayToRound50Ms: Math.round(replayMs),
      replayMatches: hashState(r) === hashState(s),
      snapshotKB: +(snap.length / 1024).toFixed(1),
      hashMs: +hashMs.toFixed(2),
      commands: log.length,
      playMs: Math.round(playMs),
    },
    null,
    1,
  ),
);
