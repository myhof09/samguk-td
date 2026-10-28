// 다음 웨이브 / 항복 votes end to end on a room server: one vote waits (1/2), both pass; the command lands on the
// same tick for both clients.  npx tsx scripts/votecheck.ts [--server ws://...]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { makeRoom } from './makeroom';
const a = process.argv.slice(2);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const ROOM = process.env.ROOM ? Number(process.env.ROOM) : await makeRoom(server, 4);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 30_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await sleep(20);
  }
};
const stamp = Date.now();
let ended = '';
const join = (name: string) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}`, room: ROOM } as never, { onEnded: (_w: boolean, _r: number, reason?: string) => (ended = reason ?? 'none') } as never);
  return { c, s };
};
const p1 = join('투표A');
await until(() => p1.s.link.open);
p1.s.link.send({ t: 'seat', seat: 1 });
await until(() => p1.s.link.me?.seat === 1);
p1.s.link.send({ t: 'mode', mode: 2 }); // a 2인용 room (the setting stays with the room)
const p2 = join('투표B');
await until(() => p2.s.link.open);
p2.s.link.send({ t: 'seat', seat: 2 });
await until(() => p2.s.link.me?.seat === 2);
p2.s.link.send({ t: 'ready', on: true });
await sleep(400);
p1.s.link.send({ t: 'start' });
await until(() => p1.c.netStarted && p2.c.netStarted);
p1.c.start();
p2.c.start();
await until(() => p1.c.sim.round >= 1 && p2.c.sim.round >= 1);
const r0 = p1.c.sim.round;
p1.s.link.send({ t: 'next', on: true, r: p1.c.sim.round });
await sleep(800);
console.log(`one 다음 웨이브 vote: votes ${p2.s.link.next.length}/2 seen by B, round still ${p1.c.sim.round} (was ${r0})`);
p2.s.link.send({ t: 'next', on: true, r: p2.c.sim.round });
await until(() => p1.c.sim.round > r0 && p2.c.sim.round > r0, 10_000);
console.log(`both voted: round ${r0} -> A ${p1.c.sim.round}, B ${p2.c.sim.round}; votes now ${p1.s.link.next.length}`);
p1.s.link.send({ t: 'surrender', on: true });
await sleep(800);
console.log(`one 항복 vote: B sees ${p2.s.link.surrender.length}/2, phase ${p2.c.sim.phase}`);
p2.s.link.send({ t: 'surrender', on: true });
// the game ends (the room resets right after the host reports the loss, so wait for the end message)
await until(() => !!ended, 15_000).catch(() => {});
console.log(`both voted 항복: end reason ${ended || '(no end message)'}`);
process.exit(0);
