// Late-join catch-up: a spectator gets seed + every command up to round 50 and the real Client replays it with
// its own timer (the same code as in the browser, without rendering).  npx tsx scripts/catchup.ts [round]
import { BALANCE } from '../config/balance';
import { Client } from '../src/game/client';
import type { RoomLink } from '../src/net/link';
import { botCommand, createSim, hashState, step, type Command } from '../src/sim';

const toRound = Number(process.argv[2] ?? 50);
// the players' game must reach round 50: castle damage off for both runs (does not change the work per tick)
for (const k in BALANCE.castle.damageByEnemyTier) (BALANCE.castle.damageByEnemyTier as Record<string, number>)[k] = 0;
const s = createSim(2026);
const log: [number, Command][] = [];
while (s.round < toRound) {
  const cmds: Command[] = [];
  if (s.tick % 5 === 0) for (const t of [0, 1] as const) {
    const c = botCommand(s, t);
    if (c) cmds.push(c);
  }
  for (const c of cmds) log.push([s.tick, c]);
  step(s, cmds);
}
const upTo = s.tick - 1;
const c = new Client(1);
c.attach({ paused: false, speed: 1, seated: false, isHost: false, send: () => {} } as unknown as RoomLink);
c.netLoad(null, 2026, log, upTo);
const t0 = performance.now();
c.start();
await new Promise<void>((done) => {
  const iv = setInterval(() => {
    if (c.sim.tick > upTo) {
      clearInterval(iv);
      done();
    }
  }, 5);
});
c.stop();
console.log(JSON.stringify({ round: toRound, ticks: upTo + 1, commands: log.length, catchUpMs: Math.round(performance.now() - t0), sameHash: hashState(c.sim) === hashState(s) }));
