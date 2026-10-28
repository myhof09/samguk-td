// A measured bot game on a room server (default: the live one): two bot players sit (홍군, 청군), the host starts,
// they play for N seconds, then both surrender. For DO duration (GB-s) before/after checks with scripts/dousage.mjs.
//   npx tsx scripts/gbsgame.ts [seconds=180] [--server wss://...] [--room 1]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, seatTeam, type Seat } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const seconds = Number(a[0] && !a[0].startsWith('--') ? a[0] : 180);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'wss://samguk-td.pages.dev/api'; // the Seoul edge (workers.dev goes through LAX)
const room = a.includes('--room') ? Number(a[a.indexOf('--room') + 1]) : await makeRoom(server, 2);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 30_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await sleep(50);
  }
};
const stamp = Date.now();
const join = (name: string) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}`, room } as never, {});
  return { c, s };
};
const p1 = join('측정봇A');
await until(() => p1.s.link.open);
p1.s.link.send({ t: 'seat', seat: 1 });
await until(() => p1.s.link.me?.seat === 1);
const p2 = join('측정봇B');
await until(() => p2.s.link.open);
p2.s.link.send({ t: 'seat', seat: 2 });
await until(() => p2.s.link.me?.seat === 2);
p2.s.link.send({ t: 'ready', on: true });
await sleep(500);
p1.s.link.send({ t: 'start' });
await until(() => p1.c.netStarted && p2.c.netStarted);
p1.c.start();
p2.c.start();
const t0 = Date.now();
console.log('started', new Date(t0).toISOString());
const iv = setInterval(() => {
  for (const [p, seat] of [[p1, 1], [p2, 2]] as [typeof p1, Seat][]) {
    const cmd = botCommand(p.c.sim, seatTeam(seat), seat);
    if (cmd) p.c.send(cmd);
  }
}, 250);
await sleep(seconds * 1000);
clearInterval(iv);
console.log('round', p1.c.sim.round, 'tick', p1.c.sim.tick);
for (const p of [p1, p2]) p.s.link.send({ t: 'surrender', on: true });
await sleep(3000);
console.log('ended', new Date().toISOString(), `(${Math.round((Date.now() - t0) / 1000)} s)`);
process.exit(0);
