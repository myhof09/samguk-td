// 개인 모드 together, end to end on a room server (default: local dev): 3 players (증강 개인: 2) sit in one room, the host starts
// -> the other two are sent to rooms of their own (they sit and start there, as the lobby does), every game has its own
// seed, every room knows the party (넘겨 보기), a stranger cannot sit in a running 개인 game or a member's room, a
// member's game is watched in step by a spectator connection (the 넘겨 보기 way), one member leaves mid-game -> only
// their game ends (in the 개인 records), the others play on.  npx tsx scripts/partytest.ts [--server ws://127.0.0.1:8787]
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
let fails = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) fails++;
};

const tag = Date.now() % 10000;
interface P { name: string; pid: string; c: Client; s: Session; room: number; seed: number; started: boolean; ended: boolean; rejects: string[] }
function join(p: Omit<P, 'c' | 's'> & Partial<P>, room: number, onParty?: (go: number) => void): P {
  p.s?.leave();
  const c = new Client(0);
  const me = p as P;
  me.c = c;
  me.room = room;
  me.started = false;
  me.s = new Session(c, { server, nick: p.name, pid: p.pid, room }, {
    onStart: () => ((me.started = true), (me.seed = (c.sim as unknown as { seed?: number }).seed ?? c.sim.rng), c.start()),
    onEnded: () => (me.ended = true),
    onParty: (go) => onParty?.(go),
    onLog: (text, cls) => cls === 'warn' && me.rejects.push(text),
  });
  return me;
}
const mkP = (name: string): Omit<P, 'c' | 's'> => ({ name: `${name}${tag}`, pid: `pid-${name}-${tag}`, room: 0, seed: 0, started: false, ended: false, rejects: [] });

const MODE = (a.includes('--mode') ? a[a.indexOf('--mode') + 1] : 'solo') as 'solo' | 'aug';
const room = await makeRoom(server, MODE);
const host = join(mkP('방장'), room);
const players = [host];
// the lobby's onParty: go to my room, sit on seat 1, start once seated
const goOwn = (p: P) => (go: number) => {
  join(p, go);
  const tick = setInterval(() => {
    const l = p.s.link;
    if (!l.open) return;
    if (!l.me) l.send({ t: 'seat', seat: 1 });
    else if (l.isHost && !l.started) (l.send({ t: 'start' }), clearInterval(tick));
  }, 200);
};
// (증강 개인 is a 2-player mode: the host and 둘째; 개인: three)
const N = MODE === 'aug' ? 2 : 3;
const b = mkP('둘째') as P;
const c = (N === 3 ? mkP('셋째') : b) as P;
join(b, room, (go) => goOwn(b)(go));
if (N === 3) join(c, room, (go) => goOwn(c)(go));
players.push(...(N === 3 ? [b, c] : [b]));
await until(() => players.every((p) => p.s.link.open), 'connect');
check(host.s.link.mode === MODE, `room ${room} is a ${MODE} room`);
host.s.link.send({ t: 'seat', seat: 2 }); // (the host on seat 2: the game must still be seat 1's)
await until(() => host.s.link.players.length === 1, 'host seated');
b.s.link.send({ t: 'seat', seat: 1 });
if (N === 3) c.s.link.send({ t: 'seat', seat: 4 });
await until(() => host.s.link.players.length === N, `${N} seated`);
check(true, `${N} players sit in one ${MODE} room (${N === 3 ? 4 : 2} seats)`);
if (MODE === 'aug') {
  // (the 3rd seat of a 증강 개인 room does not exist)
  const x3 = join(mkP('셋째'), room);
  await until(() => x3.s.link.open, '3rd connects');
  x3.s.link.send({ t: 'seat', seat: 3 });
  await sleep(800);
  check(host.s.link.players.length === 2, `a 3rd player cannot sit in a 증강 개인 room (${x3.rejects.join(' / ') || 'no seat'})`);
  x3.s.leave();
}
b.s.link.send({ t: 'ready', on: true });
if (N === 3) c.s.link.send({ t: 'ready', on: true });
await until(() => host.s.link.players.every((p) => p.pid === host.s.link.host || p.ready), 'ready');
host.s.link.send({ t: 'start' });
await until(() => players.every((p) => p.started), 'all games started', 30_000);
const rooms = players.map((p) => p.room);
check(new Set(rooms).size === N && rooms[0] === room, `${N} rooms: ${rooms.join(', ')} (the host stays in ${room})`);
check(new Set(players.map((p) => hashState(p.c.sim))).size === N, `${N} different games (own seeds)`);
await until(() => players.every((p) => p.s.link.party.length === N), 'party known everywhere', 10_000).catch(() => {});
const parties = players.map((p) => JSON.stringify(p.s.link.party));
check(new Set(parties).size === 1 && players.every((p) => p.s.link.party.length === N), `every room knows the party: ${parties[0]}`);
check(host.s.link.me?.seat === 1 && players.every((p) => p.s.link.players.length === 1 && p.s.link.me?.seat === 1), 'each plays alone on seat 1');

// a stranger: cannot sit in the host's running game, nor in a member's room
const x = join(mkP('남'), room);
await until(() => x.s.link.open, 'stranger connects');
x.s.link.send({ t: 'seat', seat: 2 });
await sleep(800);
check(host.s.link.players.length === 1, `a stranger cannot sit in a running 개인 game (${x.rejects.join(' / ') || 'no reason'})`);

// bots play every game; 넘겨 보기: the host watches 둘째's game through a spectator connection
const bots = players.map((p) => setInterval(() => {
  const cmd = smartBotCommand(p.c.sim, 0, 1);
  if (cmd) p.c.send(cmd);
}, 250));
const w = join({ ...mkP('넘겨보기'), pid: host.pid }, b.room); // (the same player, another room: as the game client does)
await until(() => w.s.link.open, 'watch connects');
await until(() => w.c.netStarted, 'watch gets the game', 15_000);
w.c.start();
await until(() => b.c.sim.tick > 1600, '둘째 plays on', 120_000);
b.s.link.send({ t: 'pause', on: true });
await until(() => b.s.link.paused, 'paused', 5_000);
await until(() => w.c.sim.tick === b.c.sim.tick, 'watcher catches up', 15_000).catch(() => {});
check(w.c.sim.tick === b.c.sim.tick && hashState(w.c.sim) === hashState(b.c.sim), `넘겨 보기: the watcher has 둘째's game in step (tick ${w.c.sim.tick} / ${b.c.sim.tick})`);
check(w.s.link.party.length === N, 'the watched room knows the party too');
b.s.link.send({ t: 'pause', on: false });
w.s.leave();

// the last member (셋째; 증강 개인: 둘째) leaves mid-game: only that game ends; the others play on
const r3 = c.c.sim.round;
c.s.link.send({ t: 'seat', seat: 0 });
await sleep(4000);
const t0 = [host.c.sim.tick, b.c.sim.tick];
await sleep(3000);
if (N === 3) check(host.c.sim.tick > t0[0] && b.c.sim.tick > t0[1] && host.s.link.started && b.s.link.started, 'the host and 둘째 play on after 셋째 left');
else check(host.c.sim.tick > t0[0] && host.s.link.started, 'the host plays on after 둘째 left');
const pr = (await (await fetch(`${http}/find?n=${encodeURIComponent(c.name)}`)).json()) as { one?: { games: number; bestRound: number }; aug?: { games: number; bestRound: number } } | null;
if (MODE === 'aug') check((pr?.aug?.games ?? 0) === 1 && !pr?.one, `${c === b ? '둘째' : '셋째'}'s 증강 개인 game is only in the 증강 개인 records (aug ${pr?.aug?.games ?? 0}, 개인 ${pr?.one?.games ?? 0})`);
else check((pr?.one?.games ?? 0) === 1, `셋째's game (left at round ${r3}) is in the 개인 records (games ${pr?.one?.games ?? 0}, best round ${pr?.one?.bestRound ?? 0})`);
bots.forEach(clearInterval);
for (const p of [...players, x]) p.s.leave();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
