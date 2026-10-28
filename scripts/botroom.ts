// Two bot players in the room (default: local dev room) so a browser can watch a live game, e.g. for HUD
// screenshots of the spectator view: join, ready, play with bots for N seconds, chat a little, surrender.
//   npx tsx scripts/botroom.ts [seconds] [--server wss://...]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, seatTeam, type Seat } from '../src/sim';
import { makeRoom } from './makeroom';

const seconds = Number(process.argv[2] ?? 120);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean) => {
  while (!f()) await sleep(50);
};
const SERVER = process.argv.includes('--server') ? process.argv[process.argv.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const ROOM = await makeRoom(SERVER, 2);
const stamp = Date.now();
const join = (name: string) => {
  const c = new Client(0);
  const s = new Session(c, { server: SERVER, nick: name, pid: `${name}-${stamp}`, room: ROOM }, {});
  return { c, s };
};
const p1 = join('관우팬');
const p2 = join('조조군');
await until(() => p1.s.link.open && p2.s.link.open);
await sleep(300);
p1.s.link.send({ t: 'seat', seat: 1 });
await until(() => p1.s.link.me?.seat === 1);
p2.s.link.send({ t: 'seat', seat: 2 });
await until(() => p2.s.link.me?.seat === 2);
p2.s.link.send({ t: 'ready', on: true });
await sleep(400);
p1.s.link.send({ t: 'start' }); // the host starts once the other pressed 출진 준비
await until(() => p1.c.netStarted && p2.c.netStarted);
p1.c.start();
p2.c.start();
console.log('started');
const iv = setInterval(() => {
  for (const [p, seat] of [[p1, 1], [p2, 2]] as [typeof p1, Seat][]) {
    const cmd = botCommand(p.c.sim, seatTeam(seat), seat);
    if (cmd) p.c.send(cmd);
  }
}, 150);
await sleep(4000);
p1.s.link.send({ t: 'chat', text: '오른쪽 중앙 비었어요', team: false });
await sleep(1500);
p2.s.link.send({ t: 'chat', text: '기병 웨이브 조심', team: false });
await sleep(seconds * 1000);
clearInterval(iv);
for (const p of [p1, p2]) p.s.link.send({ t: 'surrender', on: true });
await sleep(2000);
console.log('done');
process.exit(0);
