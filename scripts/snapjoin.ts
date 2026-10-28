// npx tsx scripts/snapjoin.ts — end to end on a room server: two bots play (x2) until round 6, then a spectator joins: it must get a confirmed
// snapshot (not the whole log) and reach the players' hash.  npx tsx scripts/snapjoin.ts [--server ws://...]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, hashState, seatTeam, step, type Seat } from '../src/sim';
import { makeRoom } from './makeroom';
const a = process.argv.slice(2);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const room = await makeRoom(server, 4);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 60_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await sleep(20);
  }
};
const stamp = Date.now();
let snapsSent = 0;
let snapBytes = 0;
const join = (name: string) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}`, room } as never, {});
  const send = s.link.send.bind(s.link);
  s.link.send = (m) => {
    if (m.t === 'snapshot') (snapsSent++, (snapBytes = m.data.length));
    send(m);
  };
  return { c, s };
};
const p1 = join('스냅A');
await until(() => p1.s.link.open);
p1.s.link.send({ t: 'seat', seat: 1 });
await until(() => p1.s.link.me?.seat === 1);
const p2 = join('스냅B');
await until(() => p2.s.link.open);
p2.s.link.send({ t: 'seat', seat: 2 });
await until(() => p2.s.link.me?.seat === 2);
p2.s.link.send({ t: 'ready', on: true });
await sleep(500);
p1.s.link.send({ t: 'start' });
await until(() => p1.c.netStarted && p2.c.netStarted);
p1.c.start();
p2.c.start();
p1.s.link.send({ t: 'speed', x2: true });
const iv = setInterval(() => {
  for (const [p, seat] of [[p1, 1], [p2, 2]] as [typeof p1, Seat][]) {
    const cmd = botCommand(p.c.sim, seatTeam(seat), seat);
    if (cmd) p.c.send(cmd);
  }
}, 300);
await until(() => p1.c.sim.round >= 6 && p1.c.sim.tick % 600 > 100, 400_000);
console.log('players at round', p1.c.sim.round, 'tick', p1.c.sim.tick, `· snapshots sent ${snapsSent} (last ${snapBytes} chars)`);
// the spectator
const c3 = new Client(0);
const s3 = new Session(c3, { server, nick: '관전봇', pid: `spec-${stamp}`, room } as never, {});
let resume: { snap?: { tick: number }; cmds: unknown[] } | null = null;
const onMsg = s3.link.onMessage!;
s3.link.onMessage = (m) => {
  if (m.t === 'resume') resume = m as never;
  onMsg(m);
};
await until(() => !!resume && c3.netStarted, 30_000);
const t0 = Date.now();
c3.start();
await until(() => c3.sim.tick >= p1.c.sim.tick - 30, 60_000);
console.log(`spectator resume: ${resume!.snap ? `snapshot at tick ${resume!.snap.tick}` : 'NO snapshot (whole log)'}, ${resume!.cmds.length} commands; caught up in ${Date.now() - t0} ms`);
// same tick on all three: stop the timers, then run each sim by hand to the same sealed tick
clearInterval(iv);
await sleep(800);
for (const c of [p1.c, p2.c, c3]) c.stop();
const T = Math.min(p1.c.upTo, p2.c.upTo, c3.upTo);
for (const c of [p1.c, p2.c, c3]) {
  const log = (c as unknown as { cmdLog: Map<number, never[]> }).cmdLog;
  while (c.sim.tick <= T) step(c.sim, log.get(c.sim.tick) ?? []);
}
console.log('tick', p1.c.sim.tick, p2.c.sim.tick, c3.sim.tick, 'hashes', hashState(p1.c.sim), hashState(p2.c.sim), hashState(c3.sim), hashState(c3.sim) === hashState(p1.c.sim) ? 'joiner = players' : 'MISMATCH');
for (const p of [p1, p2]) p.s.link.send({ t: 'surrender', on: true });
await sleep(1500);
process.exit(0);
