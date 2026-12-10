// Live records test: 2 bot players (x2 speed) play past round 10, then surrender (the room asks a player for
// the summary), and both profiles and the hall of fame are read back over HTTP.
//   npx tsx scripts/rectest.ts [--server ws://127.0.0.1:8787] [--rounds 11]

import { Client } from '../src/game/client';
import { pubId, type Hof, type Profile } from '../src/net/records';
import { Session } from '../src/net/session';
import { botCommand, seatTeam, type Seat } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.indexOf(`--${k}`) >= 0 ? a[a.indexOf(`--${k}`) + 1] : d);
const server = arg('server', 'ws://127.0.0.1:8787');
const room = await makeRoom(server, 2);
const rounds = Number(arg('rounds', '11'));
const http = server.replace(/^ws/, 'http');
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
  const uid = `rectest-${name}-${stamp}`;
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}`, uid, room });
  return { name, c, s, uid };
};
const p1 = join('기록A');
const p2 = join('기록B');
await until('connected', () => p1.s.link.open && p2.s.link.open);
await sleep(500);
if (p1.s.link.started) throw new Error('the room is playing');
p1.s.link.send({ t: 'seat', seat: 1 });
await until('p1', () => p1.s.link.me?.seat === 1);
p2.s.link.send({ t: 'seat', seat: 2 }); // (a 2인 room: seats 1 and 2)
await until('p2', () => p2.s.link.me?.seat === 2);
p2.s.link.send({ t: 'ready', on: true });
await until('ready', () => p1.s.link.players.every((p) => p.pid === p1.s.link.host || p.ready));
p1.s.link.send({ t: 'start' });
await until('started', () => p1.c.netStarted && p2.c.netStarted);
p1.c.start();
p2.c.start();
for (const p of [p1, p2]) p.s.link.send({ t: 'speed', x2: true });
const bots = setInterval(() => {
  for (const [p, seat] of [[p1, 1], [p2, 2]] as [typeof p1, Seat][]) {
    const cmd = botCommand(p.c.sim, seatTeam(seat), seat);
    if (cmd) p.c.send(cmd);
  }
}, 150);
await until(`round ${rounds}`, () => p1.c.sim.round >= rounds || !p1.c.netStarted, 15 * 60_000);
clearInterval(bots);
const reached = p1.c.sim.round;
const dmg = [...p1.c.sim.dmg.total];
console.log(`round ${reached}, team damage ${dmg.join(' / ')}; surrendering`);
if (p1.c.netStarted) {
  p1.s.link.send({ t: 'surrender', on: true });
  p2.s.link.send({ t: 'surrender', on: true });
}
await until("ended", () => !p1.c.netStarted, 20000);
const final = [...p1.c.sim.dmg.total]; // the game ran on until the surrender passed
await sleep(4500); // the room waits up to 3 s for the summary, then the Lobby DO writes
const prof = async (uid: string) => (await (await fetch(`${http}/profile?p=${await pubId(uid)}`)).json()) as Profile | null;
const [r1, r2] = [await prof(p1.uid), await prof(p2.uid)];
// the ranking: my rank in the 최고 라운드 list, in the same response as the list (평균 needs RECORDS.rankMinGames games)
const hof = (await (await fetch(`${http}/hof?mode=2&tab=round&me=${await pubId(p1.uid)}`)).json()) as { rows: Hof['round']; me?: { v: number; rank: number } };
console.log(JSON.stringify({ p1: r1 && { games: r1.games, bestRound: r1.bestRound, bestDmg: r1.bestDmg, side: r1.side, last: r1.last[0] }, p2: r2 && { games: r2.games, side: r2.side, dmg: r2.last[0]?.dmg } }));
console.log(`hof round: ${hof.rows.length} rows, my rank ${hof.me?.rank} (round ${hof.me?.v})`);
const ok = !!r1 && !!r2 && r1.games === 1 && r1.last[0].dmg === final[0] && r2.last[0].dmg === final[1] && r2.side[1] === 1 && hof.me?.v === r1.bestRound && (hof.me?.rank ?? 0) > 0;
console.log(ok ? 'OK: records written once per player, hall of fame updated' : 'FAIL');
p1.s.leave();
p2.s.leave();
process.exit(ok ? 0 : 1);
