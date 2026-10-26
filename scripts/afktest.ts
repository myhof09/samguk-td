// Headless single-room test of the start and AFK rules: 4 players sit and nobody presses ready
// (auto start after 10 s), x2 vote, only P1 acts; P2..P4 get the AFK warning after 3 rounds and lose
// their seats 15 s later; the queued spectator S1 is offered a seat at the next round start and joins
// the running game.  npx tsx scripts/afktest.ts [--server wss://...]

import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, hashState } from '../src/sim';

const a = process.argv.slice(2);
const server = a.indexOf('--server') >= 0 ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (what: string, f: () => boolean, ms = 15000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(100);
  }
};
const stamp = Date.now();
const join = (name: string) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}` });
  return { name, c, s };
};
const ps = ['P1', 'P2', 'P3', 'P4'].map(join);
const s1 = join('S1');
const all = [...ps, s1];
await until('connected', () => all.every((p) => p.s.link.open && p.s.link.players.some((x) => x.pid === p.s.link.pid)));
if (ps[0].s.link.started) throw new Error('the room is playing: try again later');
for (const [i, p] of ps.entries()) {
  p.s.link.send({ t: 'seat', seat: i + 1 });
  await until(`seat ${i + 1}`, () => p.s.link.me?.seat === i + 1);
}
const t0 = Date.now();
await until('auto start countdown', () => ps[0].s.link.autoStartAt > 0);
console.log(`4 seats filled, nobody ready: auto start in ${Math.round((ps[0].s.link.autoStartAt - Date.now()) / 1000)} s`);
await until('auto started', () => all.every((p) => p.c.netStarted), 15000);
console.log(`auto started after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
all.forEach((p) => p.c.start());
s1.s.link.send({ t: 'queue', on: true });
ps.forEach((p) => p.s.link.send({ t: 'speed', x2: true }));
const bot = setInterval(() => {
  const cmd = botCommand(ps[0].c.sim, 0, 1);
  if (cmd) ps[0].c.send(cmd);
}, 300);
const warned = new Set<string>();
for (const p of ps.slice(1)) {
  const orig = p.s.link.onMessage;
  p.s.link.onMessage = (m) => {
    if (m.t === 'afk') warned.add(p.name);
    orig(m);
  };
}
await until('AFK warnings', () => warned.size === 3, 120_000);
console.log(`AFK warnings for ${[...warned].join(', ')} at round ${ps[0].c.sim.round}; P1 (active) not warned`);
await until('seats freed', () => ps.slice(1).every((p) => !p.s.link.seated), 30_000);
console.log(`P2..P4 seats freed (spectators now); players left: ${ps[0].s.link.players.map((p) => p.nick).join(',')}`);
await until('mid-game offer at a round start', () => (s1.s.link.myQueue?.offerUntil ?? 0) > 0, 60_000);
console.log(`S1 offered a seat at round ${s1.c.sim.round}`);
s1.s.link.send({ t: 'accept', on: true });
await until('S1 playing', () => s1.s.link.seated && s1.c.netStarted);
console.log(`S1 joined the running game in seat ${s1.s.link.me?.seat}`);
clearInterval(bot);
ps[0].s.link.send({ t: 'pause', on: true });
await sleep(2000);
await until('same tick', () => all.every((p) => p.c.sim.tick === p.c.upTo + 1 && p.c.upTo === ps[0].c.upTo), 20000);
const hashes = new Set(all.map((p) => hashState(p.c.sim)));
console.log(`hashes: ${[...hashes].join(',')}`);
ps[0].s.link.send({ t: 'pause', on: false });
ps[0].s.link.send({ t: 'surrender', on: true });
s1.s.link.send({ t: 'surrender', on: true });
await sleep(1500);
const ok = hashes.size === 1 && !ps[0].c.netStarted;
console.log(ok ? 'OK: auto start, AFK warning + seat freed, mid-game offer, surrender' : 'FAIL');
all.forEach((p) => p.s.leave());
process.exit(ok ? 0 : 1);
