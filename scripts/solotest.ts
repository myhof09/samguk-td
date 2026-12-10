// 개인 (1인) room end to end on a room server (default: local dev): 방 만들기 (개인) -> the host starts alone, a
// spectator watches in sync, a second player cannot sit in the running game, the player leaves mid-game -> the game ends and still goes
// into the 1인 records (the summary rode on the hashes).  npx tsx scripts/solotest.ts [--server ws://127.0.0.1:8787]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { hashState, smartBotCommand } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const http = server.replace(/^ws/, 'http');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, what: string, ms = 20_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(50);
  }
};
const room = await makeRoom(server, 'solo');
const nick = `솔로${Date.now() % 10000}`;
const mk = (name: string, events: { start?: () => void; ended?: () => void } = {}) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `pid-${name}-${Date.now()}`, room }, { onStart: () => events.start?.(), onError: (code: string, msg: string) => console.log(`${name} error ${code} ${msg}`), onEnded: () => events.ended?.() } as never);
  return { c, s };
};
let sent = 0;
let started = 0;
let ended = false;
const P = mk(nick, { start: () => started++ });
const send = P.s.link.send.bind(P.s.link);
P.s.link.send = (m) => (sent++, send(m));
const S = mk('관전자', { start: () => started++, ended: () => (ended = true) });
const Q = mk('끼어들기');
await until(() => P.s.link.open && S.s.link.open && Q.s.link.open, 'connect');
console.log(`room ${room}: mode ${P.s.link.mode}, free seats ${P.s.link.freeSeats?.() ?? '-'}`);
P.s.link.send({ t: 'seat', seat: 1 });
await until(() => P.s.link.players.length === 1, 'seat 1');
P.s.link.send({ t: 'start' });
await until(() => started >= 2, 'start (player + spectator)');
Q.s.link.send({ t: 'seat', seat: 2 }); // 개인 모드: up to 4 sit before the game, nobody joins a running one
await sleep(500);
console.log('players after a seat-2 try in the running game:', P.s.link.players.length, '(want 1)');
P.c.start();
S.c.start();
P.s.link.send({ t: 'speed', x2: true });
console.log(`started: player mode ${P.c.mode}, spectator mode ${S.c.mode}`);
const bot = setInterval(() => {
  const cmd = smartBotCommand(P.c.sim, 0, 1);
  if (cmd) P.c.send(cmd);
}, 200);
await until(() => P.c.sim.tick >= 2 * 780 + 40, 'two hashes', 120_000);
// (the player's client leads: the spectator trails by up to a progress message; pause, then both stop at one tick)
P.s.link.send({ t: 'pause', on: true });
await until(() => P.s.link.paused, 'paused', 5_000);
await until(() => S.c.sim.tick === P.c.sim.tick, 'spectator catches up', 10_000);
const t = Math.min(P.c.sim.tick, S.c.sim.tick);
console.log(`tick ${P.c.sim.tick} round ${P.c.sim.round}; spectator tick ${S.c.sim.tick}; same state at the spectator: ${S.c.sim.tick === P.c.sim.tick ? hashState(S.c.sim) === hashState(P.c.sim) : '(ticks differ: ' + t + ')'}`);
console.log(`player messages sent: ${sent} in ${(P.c.sim.tick / 26).toFixed(0)} s of game`);
clearInterval(bot);
P.s.link.send({ t: 'pause', on: false });
const round = P.c.sim.round;
P.s.link.send({ t: 'seat', seat: 0 }); // leave mid-game
await until(() => ended || !S.s.link.started, 'game ends when the player leaves', 15_000).catch((e) => console.log(String(e)));
await sleep(2500);
// (the player's own 1인 record: the ranking's top rows may all be better games)
const pr = (await (await fetch(`${http}/find?n=${encodeURIComponent(nick)}`)).json()) as { one?: { games: number; bestRound: number } } | null;
const row = pr?.one?.games === 1 && pr.one.bestRound === round;
console.log(`left at round ${round}; in the 1인 records: ${row} (games ${pr?.one?.games ?? 0}, best round ${pr?.one?.bestRound ?? 0})`);
for (const x of [P, S, Q]) x.s.leave?.();
process.exit(0);
