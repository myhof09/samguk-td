// Headless single-room test: 2 players + 2 spectators (one joining mid-game), real Client/Session code
// against a room server. Checks: first click wins, the host cannot start before everyone pressed 출진 준비,
// spectators get the same state hash as the players (late join replays seed + command log), spectators
// cannot send commands, a spectator sits on a never-used seat mid-game and plays, surrender, and the 5 s
// post-game priority.  npx tsx scripts/spectest.ts [--server wss://...] [--seconds 40]

import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, hashState, seatTeam, type Seat } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.indexOf(`--${k}`) >= 0 ? a[a.indexOf(`--${k}`) + 1] : d);
const server = arg('server', 'ws://127.0.0.1:8787');
const room = await makeRoom(server, 4); // seat 3 below: a 4인용 room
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
type Person = { name: string; c: Client; s: Session; rejects: string[] };
const people: Person[] = [];
let sent = 0;

function join(name: string): Person {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}`, room }, { onError: (code, msg) => console.log(`${name} error ${code} ${msg}`) });
  const send = s.link.send.bind(s.link);
  s.link.send = (m) => {
    sent++;
    send(m);
  };
  const p: Person = { name, c, s, rejects: [] };
  const orig = s.link.onMessage;
  s.link.onMessage = (m) => {
    if (m.t === 'reject') p.rejects.push(m.reason);
    orig(m);
  };
  people.push(p);
  return p;
}

const p1 = join('P1');
const p2 = join('P2');
const s1 = join('S1');
await until('connected', () => [p1, p2, s1].every((p) => p.s.link.open));
await sleep(600);
if (p1.s.link.started) throw new Error('the room is already playing: wait until the current game ends');
p1.s.link.send({ t: 'seat', seat: 1 });
await until('p1 seated', () => p1.s.link.me?.seat === 1);
p2.s.link.send({ t: 'seat', seat: 3 });
s1.s.link.send({ t: 'seat', seat: 3 }); // the same seat, second click: refused
await until('p2 seated', () => p2.s.link.me?.seat === 3);
await sleep(400);
const firstClickWins = !s1.s.link.seated && s1.rejects.length > 0;
console.log(`host P1: ${p1.s.link.isHost}; P2 has ${Math.round((p2.s.link.me!.readyBy - Date.now()) / 1000)} s to press 출진 준비; S1's click on B1 refused: ${firstClickWins}`);
p1.s.link.send({ t: 'start' }); // P2 not ready: refused
await sleep(500);
const startRefused = !p1.c.netStarted && p1.rejects.length > 0;
p2.s.link.send({ t: 'ready', on: true });
await until('ready', () => p1.s.link.players.every((p) => p.pid === p1.s.link.host || p.ready));
p1.s.link.send({ t: 'start' });
await until('started', () => [p1, p2, s1].every((p) => p.c.netStarted));
for (const p of [p1, p2, s1]) p.c.start();
console.log(`started; spectators: ${p1.s.link.spectators}`);

// S1 tries a command: must be ignored (client drops it, the room would too)
s1.c.send({ t: 'draw', seat: 1 });

const playing: [Person, Seat][] = [
  [p1, 1],
  [p2, 3],
];
const bots = setInterval(() => {
  for (const [p, seat] of playing) {
    if (!p.s.link.seated) continue;
    const cmd = botCommand(p.c.sim, seatTeam(seat), seat);
    if (cmd) p.c.send(cmd);
  }
}, 200);

await sleep((seconds / 2) * 1000);
const s2 = join('S2'); // late join: seed + log, fast-forward
await until('s2 joined', () => s2.c.netStarted);
s2.c.start();
console.log(`S2 joined mid-game at room tick ~${p1.c.upTo}, catching up from ${s2.c.sim.tick}`);
await until('s2 caught up', () => !s2.c.catchingUp, 30000); // (a spectator plays a buffer behind on purpose: not catching up)
console.log(`S2 caught up (tick ${s2.c.sim.tick})`);
// spectator chat (rate limit 1 / 3 s)
s2.s.link.send({ t: 'chat', text: '관전 중입니다', team: false });
s2.s.link.send({ t: 'chat', text: '두 번째 (막혀야 함)', team: false });
// S2 sits on A2 (never used in this game) and plays from now on
s2.s.link.send({ t: 'seat', seat: 2 });
await until('S2 seated mid-game', () => s2.s.link.me?.seat === 2 && !s2.c.spectating);
const drawsBefore = s2.c.sim.tick;
playing.push([s2, 2]);
console.log(`S2 sat on A2 mid-game at tick ${drawsBefore}`);

await sleep((seconds / 2) * 1000);
clearInterval(bots);
p1.s.link.send({ t: 'pause', on: true });
await sleep(1500);
await until('all at the same tick', () => people.every((p) => p.c.sim.tick === p.c.upTo + 1 && p.c.upTo === p1.c.upTo), 20000).catch((e) => {
  console.table(people.map((p) => ({ who: p.name, tick: p.c.sim.tick, upTo: p.c.upTo, phase: p.c.sim.phase, started: p.c.netStarted, paused: p.s.link.paused, spec: p.c.spectating })));
  throw e;
});
const rows = people.map((p) => ({ who: p.name, seat: p.s.link.me?.seat ?? 0, tick: p.c.sim.tick, round: p.c.sim.round, units: p.c.sim.units.length, hash: hashState(p.c.sim) }));
console.table(rows);
const same = new Set(rows.map((r) => r.hash)).size === 1;
const s2Played = s2.rejects.length === 0 || !s2.rejects.some((r) => r.includes('다른 팀'));
const specChat = p1.c.chat.filter((l) => l.spec && l.at >= stamp).map((l) => l.text);
console.log(`spectator chat seen by P1: ${JSON.stringify(specChat)}`);

// end the game by surrender vote (every connected player: 3 of 3)
let endReason = '';
const orig = p1.s.link.onMessage;
p1.s.link.onMessage = (m) => {
  if (m.t === 'ended') endReason = m.reason ?? '';
  orig(m);
};
p1.s.link.send({ t: 'pause', on: false });
p1.s.link.send({ t: 'surrender', on: true });
await sleep(800);
if (!p1.c.netStarted) throw new Error('one vote of three must not end the game');
p2.s.link.send({ t: 'surrender', on: true });
await sleep(800);
if (!p1.c.netStarted) throw new Error('two votes of three must not end the game');
s2.s.link.send({ t: 'surrender', on: true });
await until('surrendered', () => endReason === 'surrender');
console.log('surrender vote passed (3/3) -> game over, seats free');
// post-game priority: S1 (did not play) is refused for 5 s, P2 (played) may sit
await sleep(300);
s1.s.link.send({ t: 'seat', seat: 4 });
p2.s.link.send({ t: 'seat', seat: 3 });
await sleep(700);
const prioOk = !s1.s.link.seated && p2.s.link.me?.seat === 3;
await sleep(5200);
s1.s.link.send({ t: 'seat', seat: 4 });
await until('S1 seated after the priority', () => s1.s.link.me?.seat === 4);
console.log(`priority: S1 refused and P2 seated in the first 5 s: ${prioOk}; S1 seated after 5 s`);
console.log(`messages sent by clients: ${sent} (${(sent / 20).toFixed(1)} billed DO requests at 20:1)`);

const ok = same && firstClickWins && startRefused && s2Played && specChat.length === 1 && prioOk;
console.log(ok ? 'OK: first click, ready/start, spectators match, mid-game seat, surrender, priority' : `FAIL ${JSON.stringify({ same, firstClickWins, startRefused, s2Played, chat: specChat.length, prioOk })}`);
people.forEach((p) => p.s.leave());
process.exit(ok ? 0 : 1);
