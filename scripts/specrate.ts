// Spectating: messages per minute (into the room, and to one spectator) and how smoothly the spectator's game moves.
// A 1인 room (one leading player) or a 2인 협동 room (two players) on a local room server, bots playing at a human
// pace, one spectator watching from the start.
//   npx tsx scripts/specrate.ts <solo|2> <seconds> [--server ws://127.0.0.1:8787]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, seatTeam } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const solo = a[0] === 'solo';
const seconds = Number(a[1] ?? 60);
const late = a.includes('--late') ? Number(a[a.indexOf('--late') + 1]) * 1000 : 0; // the spectator comes in this late
const breakAt = a.includes('--break') ? Number(a[a.indexOf('--break') + 1]) * 1000 : 0; // corrupt the spectator's state then (desync check)
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const room = await makeRoom(server, solo ? 'solo' : 2);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 30_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await sleep(2);
  }
};
const stamp = Date.now();
const sent: Record<string, number> = {}; // players -> room (billed)
const got: Record<string, number> = {}; // room -> the spectator
let counting = false;
const join = async (i: number) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: `관전봇${i}`, pid: `spec${i}-${stamp}`, room } as never, {});
  const send = s.link.send.bind(s.link);
  s.link.send = ((m: { t: string }) => {
    if (counting) sent[m.t] = (sent[m.t] ?? 0) + 1;
    return send(m as never);
  }) as never;
  await until(() => s.link.open);
  return { c, s };
};
const players = solo ? 1 : 2;
const ps = [] as Awaited<ReturnType<typeof join>>[];
for (let i = 1; i <= players; i++) ps.push(await join(i));
for (let i = 0; i < players; i++) {
  ps[i].s.link.send({ t: 'seat', seat: i + 1 });
  await until(() => ps[i].s.link.me?.seat === i + 1);
  if (i) ps[i].s.link.send({ t: 'ready', on: true });
}
await sleep(500);
ps[0].s.link.send({ t: 'start' });
await until(() => ps.every((p) => p.c.netStarted));
for (const p of ps) p.c.start();
// the spectator: counts what the room sends it
if (late) await sleep(late);
const sp = await join(9);
const onMsg = sp.s.link.onMessage!;
sp.s.link.onMessage = (m) => {
  if (counting) got[m.t] = (got[m.t] ?? 0) + 1;
  onMsg(m);
};
await until(() => sp.c.netStarted);
sp.c.start();
const ivs = ps.map((p, i) => setInterval(() => {
  const cmd = botCommand(p.c.sim, seatTeam(i + 1), (i + 1) as 1 | 2);
  if (cmd) p.c.send(cmd);
}, 2500));
// smoothness: the spectator's ticks per 100 ms window (x1.3 = 2.6 a window) and the gaps between tick changes
let lastTick = 0;
let lastAt = 0;
const gaps: number[] = [];
const sampler = setInterval(() => {
  const now = performance.now();
  if (sp.c.sim.tick !== lastTick) {
    if (lastAt && counting) gaps.push(now - lastAt);
    lastTick = sp.c.sim.tick;
    lastAt = now;
  }
}, 2);
const lag: number[] = [];
await sleep(8000); // (the spectator is live)
if (breakAt) setTimeout(() => (sp.c.sim.teams[0].coins += 7), breakAt);
counting = true;
const t0 = Date.now();
while (Date.now() - t0 < seconds * 1000) {
  await sleep(250);
  lag.push(ps[0].c.sim.tick - sp.c.sim.tick);
}
counting = false;
clearInterval(sampler);
ivs.forEach(clearInterval);
const mins = (Date.now() - t0) / 60_000;
const fmt = (o: Record<string, number>) => `total ${(Object.values(o).reduce((x, y) => x + y, 0) / mins).toFixed(0)}  ` + Object.entries(o).map(([k, v]) => `${k} ${(v / mins).toFixed(1)}`).join('  ');
const q = (xs: number[], p: number) => [...xs].sort((x, y) => x - y)[Math.min(xs.length - 1, Math.floor(p * xs.length))] ?? NaN;
console.log(`${solo ? '1인' : '2인'} room, ${mins.toFixed(2)} min, round ${ps[0].c.sim.round}; spectator: hashes checked ${sp.c.checked}, desyncs ${sp.c.desyncs}, in step at the end ${sp.c.sim.tick <= ps[0].c.sim.tick}`);
console.log(`players -> room per minute: ${fmt(sent)}`);
console.log(`room -> spectator per minute: ${fmt(got)}`);
console.log(`spectator stutter: ${((100 * gaps.filter((x) => x > 100).length) / Math.max(1, gaps.length)).toFixed(1)}% of tick gaps > 100 ms, p99 gap ${Math.round(q(gaps, 0.99))} ms, longest ${Math.round(Math.max(...gaps))} ms; behind the player: median ${q(lag, 0.5)} ticks`);
for (const p of ps) p.s.link.send({ t: 'surrender', on: true });
await sleep(1500);
process.exit(0);
