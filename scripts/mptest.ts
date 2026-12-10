// Headless multiplayer test: 4 real clients (same Client/Session code as the browser) play
// through the room server with bots, then check that every client ended in the same state.
//   npm run mptest -- [--server ws://127.0.0.1:8787] [--seconds 60]
// Also exercises: x2 vote, pause/resume, a forced desync (repair by host snapshot) and a
// dropped connection (resume from snapshot + commands).

import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, hashState, seatTeam, type Seat } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.indexOf(`--${k}`) >= 0 ? a[a.indexOf(`--${k}`) + 1] : d);
const server = arg('server', 'ws://127.0.0.1:8787');
const room = await makeRoom(server, 4); // (4 players: a 4인용 room)
const seconds = Number(arg('seconds', '60'));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 10000, what = '') => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout ${what}`);
    await sleep(50);
  }
};

const clients: Client[] = [];
const sessions: Session[] = [];
let started = 0;
const msgCount = { sent: 0 };

function join(i: number) {
  const c = new Client(0);
  const s = new Session(c, { server, nick: `P${i + 1}`, pid: `pid-${i + 1}-${Date.now()}`, room }, {
    onStart: () => started++,
    onError: (code, msg) => console.log(`P${i + 1} error ${code} ${msg}`),
  });
  const send = s.link.send.bind(s.link);
  s.link.send = (m) => {
    msgCount.sent++;
    send(m);
  };
  clients[i] = c;
  sessions[i] = s;
}

for (let i = 0; i < 4; i++) join(i);
await until(() => sessions.every((s) => s.link.open), 10000, 'connected'); // (the player list has seated players only)
sessions.forEach((s, i) => s.link.send({ t: 'seat', seat: i + 1 }));
await until(() => sessions[0].link.players.length === 4 && sessions[0].link.players.every((p) => p.seat > 0), 10000, 'seated');
sessions.forEach((s) => s.link.send({ t: 'ready', on: true }));
await until(() => sessions[0].link.players.every((p) => p.ready), 10000, 'ready');
sessions[0].link.send({ t: 'start' });
await until(() => started === 4, 10000, 'started');
clients.forEach((c) => c.start());
sessions.forEach((s) => s.link.send({ t: 'speed', x2: true }));
console.log('started, all voted x2');

// one bot per team acts for its team, the teammate toggles auto-merge (shared team state)
const bots = setInterval(() => {
  for (const [i, seat] of [[0, 1], [2, 3]] as [number, Seat][]) {
    const c = clients[i];
    const cmd = botCommand(c.sim, seatTeam(seat), seat);
    if (cmd) c.send(cmd);
  }
}, 200);
setTimeout(() => clients[1].send({ t: 'mergeTier', seat: 2, tier: 0 }), 3000);
// a hostile command: seat 4 (team B) tries a team A seat -> the room rejects it
setTimeout(() => sessions[3].link.sendCmd({ t: 'draw', seat: 1 }, clients[3].sim.tick + 3), 4000);

const at = (s: number, f: () => void) => setTimeout(f, s * 1000);
at(seconds * 0.3, () => {
  console.log(`corrupting P4 state at tick ${clients[3].sim.tick}`);
  clients[3].sim.teams[1].coins += 77;
});
at(seconds * 0.5, () => {
  console.log(`dropping P3 connection at tick ${clients[2].sim.tick}`);
  sessions[2].link.ws?.close(4002, 'test drop');
});
at(seconds * 0.7, () => sessions[1].link.send({ t: 'pause', on: true }));
at(seconds * 0.7 + 3, () => sessions[1].link.send({ t: 'pause', on: false }));

await sleep(seconds * 1000);
clearInterval(bots);
sessions[0].link.send({ t: 'pause', on: true });
await sleep(1500);
// (every client at the room's sealed edge - or the game over: the bots lose a 4인 game within the minute, the sims stop at
// their last tick)
const over = (c: Client) => c.sim.phase === 'won' || c.sim.phase === 'lost';
await until(() => clients.every((c) => (over(c) ? clients.every(over) : c.sim.tick === c.upTo + 1 && c.upTo === clients[0].upTo)), 15000, 'same tick').catch((e) => {
  console.table(clients.map((c, i) => ({ tick: c.sim.tick, upTo: c.upTo, open: sessions[i].link.open, paused: sessions[i].link.paused, started: c.netStarted })));
  throw e;
});

const rows = clients.map((c, i) => ({
  player: `P${i + 1}`,
  tick: c.sim.tick,
  round: c.sim.round,
  hash: hashState(c.sim),
  coins: c.sim.teams.map((t) => t.coins).join('/'),
  units: c.sim.units.length,
  desyncs: c.desyncs,
}));
console.table(rows);
const same = new Set(rows.map((r) => r.hash)).size === 1;
console.log(`messages sent by clients: ${msgCount.sent} (${(msgCount.sent / 20).toFixed(1)} billed DO requests at 20:1)`);
console.log(same ? 'OK: all 4 clients identical' : 'FAIL: clients differ');
sessions.forEach((s) => s.leave());
process.exit(same ? 0 : 1);
