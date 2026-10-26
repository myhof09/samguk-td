// Headless single-room test: 2 players + 2 spectators (one joining mid-game), real Client/Session
// code against a room server. Checks: spectators get the same state hash as the players (late join
// replays seed + command log), spectators cannot send commands, the queue order and the seat offers
// after the game.  npx tsx scripts/spectest.ts [--server wss://...] [--seconds 40]

import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, hashState, seatTeam, type Seat } from '../src/sim';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.indexOf(`--${k}`) >= 0 ? a[a.indexOf(`--${k}`) + 1] : d);
const server = arg('server', 'ws://127.0.0.1:8787');
const seconds = Number(arg('seconds', '40'));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (what: string, f: () => boolean, ms = 15000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(50);
  }
};
const stamp = Date.now();
const people: { name: string; c: Client; s: Session }[] = [];
let sent = 0;

function join(name: string) {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}` }, { onError: (code, msg) => console.log(`${name} error ${code} ${msg}`) });
  const send = s.link.send.bind(s.link);
  s.link.send = (m) => {
    sent++;
    send(m);
  };
  const p = { name, c, s };
  people.push(p);
  return p;
}

const p1 = join('P1');
const p2 = join('P2');
const s1 = join('S1');
await until('connected', () => [p1, p2, s1].every((p) => p.s.link.open && p.s.link.players.some((x) => x.pid === p.s.link.pid)));
if (p1.s.link.started) throw new Error('the room is already playing: wait until the current game ends');
p1.s.link.send({ t: 'seat', seat: 1 });
await until('p1 seated', () => p1.s.link.me?.seat === 1);
p2.s.link.send({ t: 'seat', seat: 3 });
await until('p2 seated', () => p2.s.link.me?.seat === 3);
p1.s.link.send({ t: 'ready', on: true });
p2.s.link.send({ t: 'ready', on: true });
await until('ready', () => p1.s.link.players.filter((p) => p.seat).every((p) => p.ready));
// 2 seated + all ready = ready vote passes: the game starts by itself
await until('started', () => [p1, p2, s1].every((p) => p.c.netStarted));
for (const p of [p1, p2, s1]) p.c.start();
console.log(`started; spectators: ${p1.s.link.spectators}`);

// S1 queues for the next game right away
s1.s.link.send({ t: 'queue', on: true });
// S1 tries a command: must be ignored (client drops it, the room would too)
s1.c.send({ t: 'draw', seat: 1 });

const bots = setInterval(() => {
  for (const [p, seat] of [[p1, 1], [p2, 3]] as [typeof p1, Seat][]) {
    const cmd = botCommand(p.c.sim, seatTeam(seat), seat);
    if (cmd) p.c.send(cmd);
  }
}, 200);

await sleep((seconds / 2) * 1000);
const s2 = join('S2'); // late join: seed + log, fast-forward
await until('s2 joined', () => s2.c.netStarted);
s2.c.start();
s2.s.link.send({ t: 'queue', on: true });
console.log(`S2 joined mid-game at room tick ~${p1.c.upTo}, catching up from ${s2.c.sim.tick}`);
await until('s2 caught up', () => s2.c.behind < 10, 30000);
console.log(`S2 caught up (tick ${s2.c.sim.tick})`);
// spectator chat (rate limit 1 / 3 s)
s2.s.link.send({ t: 'chat', text: '관전 중입니다', team: false });
s2.s.link.send({ t: 'chat', text: '두 번째 (막혀야 함)', team: false });

await sleep((seconds / 2) * 1000);
clearInterval(bots);
p1.s.link.send({ t: 'pause', on: true });
await sleep(1500);
await until('all at the same tick', () => people.every((p) => p.c.sim.tick === p.c.upTo + 1 && p.c.upTo === p1.c.upTo), 20000);
const rows = people.map((p) => ({ who: p.name, seat: p.s.link.me?.seat ?? 0, tick: p.c.sim.tick, round: p.c.sim.round, units: p.c.sim.units.length, hash: hashState(p.c.sim) }));
console.table(rows);
const same = new Set(rows.map((r) => r.hash)).size === 1;
const queue = p1.s.link.queue.map((q) => q.nick).join(',');
const specChat = p1.c.chat.filter((l) => l.spec && l.at >= stamp).map((l) => l.text);
console.log(`queue: ${queue}; spectator chat seen by P1: ${JSON.stringify(specChat)}`);

// end the game by surrender vote (2 of 2 connected players): the queue gets the seats (offers)
let endReason = '';
p1.s.link.onMessage = ((orig) => (m) => {
  if (m.t === 'ended') endReason = m.reason ?? '';
  orig(m);
})(p1.s.link.onMessage);
p1.s.link.send({ t: 'pause', on: false });
p1.s.link.send({ t: 'surrender', on: true });
await sleep(800);
if (!p1.c.netStarted) throw new Error('one vote of two must not end the game');
p2.s.link.send({ t: 'surrender', on: true });
await until('surrendered', () => endReason === 'surrender');
console.log('surrender vote passed (2/2) -> game over, room reset');
await until('offers', () => s1.s.link.myQueue?.offerUntil! > 0 && s2.s.link.myQueue?.offerUntil! > 0).catch((e) => {
  console.log(JSON.stringify({ queue: s1.s.link.queue, players: s1.s.link.players, started: s1.s.link.started, spectators: s1.s.link.spectators }));
  throw e;
});
s2.s.link.send({ t: 'accept', on: true });
s1.s.link.send({ t: 'accept', on: true });
await until('seated after accept', () => (s1.s.link.me?.seat ?? 0) > 0 && (s2.s.link.me?.seat ?? 0) > 0);
const seatsAfter = `S1=${s1.s.link.me?.seat} S2=${s2.s.link.me?.seat} (both offered; seat = order of accepting)`;
console.log(`after the game: ${seatsAfter}`);
console.log(`messages sent by clients: ${sent} (${(sent / 20).toFixed(1)} billed DO requests at 20:1)`);

const ok = same && queue === 'S1,S2' && specChat.length === 1 && (s1.s.link.me?.seat ?? 0) > 0 && (s2.s.link.me?.seat ?? 0) > 0;
console.log(ok ? 'OK: spectators match the players, queue order and offers correct' : 'FAIL');
people.forEach((p) => p.s.leave());
process.exit(ok ? 0 : 1);
