// 2인 경쟁 through a room server (default: the local dev room, npm run dev:room): two players join a 경쟁 room, play
// with smart bots, player 2 gives up; both clients must see player 1 win at the same tick, a spectator may not sit, and
// the result lands in the 경쟁 record (승·패) only.
//   npx tsx scripts/vsroom.ts [--server ws://127.0.0.1:8787]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { hashState, seatTeam, smartBotCommand, type Seat } from '../src/sim';
import { pubId as recordPub, type Profile } from '../src/net/records';
import { makeRoom } from './makeroom';

const SERVER = process.argv.includes('--server') ? process.argv[process.argv.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const HTTP = SERVER.replace(/^ws/, 'http');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 15000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await sleep(50);
  }
};
const ROOM = await makeRoom(SERVER, 'vs');
const stamp = Date.now();
let rejected = '';
const join = (name: string) => {
  const c = new Client(0);
  const uid = `${name}-${stamp}`;
  const s = new Session(c, { server: SERVER, nick: name, pid: uid, uid, room: ROOM }, { onLog: (text) => (rejected ||= name === '구경꾼' ? text : '') });
  return { c, s, uid };
};
const p1 = join('홍장수');
const p2 = join('청장수');
const sp = join('구경꾼');
await until(() => p1.s.link.open && p2.s.link.open && sp.s.link.open);
await sleep(300);
p1.s.link.send({ t: 'seat', seat: 1 });
await until(() => p1.s.link.me?.seat === 1);
p2.s.link.send({ t: 'seat', seat: 2 });
await until(() => p2.s.link.me?.seat === 2);
console.log('room mode', p1.s.link.mode);
p2.s.link.send({ t: 'ready', on: true });
await sleep(400);
p1.s.link.send({ t: 'start' });
await until(() => p1.c.netStarted && p2.c.netStarted && sp.c.netStarted);
for (const p of [p1, p2, sp]) p.c.start();
console.log('started, sim mode', p1.c.sim.mode);
const iv = setInterval(() => {
  for (const [p, seat] of [[p1, 1], [p2, 2]] as [typeof p1, Seat][]) {
    const cmd = smartBotCommand(p.c.sim, seatTeam(seat), seat);
    if (cmd) p.c.send(cmd);
  }
}, 150);
await sleep(8000);
// a spectator may not sit in a running 경쟁 game
sp.s.link.send({ t: 'seat', seat: 2 });
await sleep(500);
console.log('spectator seat:', sp.s.link.me?.seat ?? 0, rejected ? `(refused: ${rejected})` : '');
// player 2 gives up: no vote, a loss at once
p2.s.link.send({ t: 'surrender', on: true });
await until(() => p1.c.sim.vsWinner !== undefined && p2.c.sim.vsWinner !== undefined, 10000);
await sleep(1500);
console.log('winner seen by p1/p2/spectator:', p1.c.sim.vsWinner, p2.c.sim.vsWinner, sp.c.sim.vsWinner, 'fell', p1.c.sim.fellAt, 'phase', p1.c.sim.phase);
const t = Math.min(p1.c.sim.tick, p2.c.sim.tick);
console.log('same state:', t > 0 && p1.c.sim.tick === p2.c.sim.tick ? hashState(p1.c.sim) === hashState(p2.c.sim) : `ticks ${p1.c.sim.tick}/${p2.c.sim.tick}`);
clearInterval(iv);
// the winner leaves: the game ends, the result is recorded
p2.s.link.send({ t: 'seat', seat: 0 });
p1.s.link.send({ t: 'seat', seat: 0 });
await sleep(4000);
for (const p of [p1, p2]) {
  const pub = await recordPub(p.uid);
  const pr = (await (await fetch(`${HTTP}/profile?p=${pub}`)).json()) as Profile | null;
  console.log(p.uid, '경쟁', pr?.vs, 'co-op games', pr?.games ?? 0);
}
const hof = await (await fetch(`${HTTP}/hof?mode=vs`)).json();
console.log('hof vs wins', JSON.stringify(hof.wins?.map((r: { nick: string; v: number; n: number }) => [r.nick, r.v, r.n])));
process.exit(0);
