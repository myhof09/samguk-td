// Incoming room messages per game-minute by type (what Cloudflare bills), plus input latency and stutter.
// N players sit in a new 2인용 / 4인용 room on a local room server; each sends a bot command every `cmdEveryMs` (human-like pace).
//   npx tsx scripts/msgrate.ts <players 2|4> <seconds> [cmdEveryMs=2500] [--server ws://127.0.0.1:8787]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { botCommand, seatTeam, smartBotCommand, type Command } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const players = Number(a[0] ?? 2);
const seconds = Number(a[1] ?? 60);
const cmdEvery = Number(a[2] && !a[2].startsWith('--') ? a[2] : 2500);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const room = await makeRoom(server, players === 4 ? 4 : 2);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 30_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await sleep(2);
  }
};
const stamp = Date.now();
const counts: Record<string, number> = {};
let counting = false;
const ps = [] as { c: Client; s: Session }[];
for (let i = 1; i <= players; i++) {
  const c = new Client(0);
  const s = new Session(c, { server, nick: `율봇${i}`, pid: `rate${i}-${stamp}`, room } as never, {});
  const send = s.link.send.bind(s.link);
  s.link.send = ((m: { t: string }) => {
    if (counting) counts[m.t] = (counts[m.t] ?? 0) + 1;
    return send(m as never);
  }) as never;
  await until(() => s.link.open);
  ps.push({ c, s });
}
for (let i = 0; i < players; i++) {
  ps[i].s.link.send({ t: 'seat', seat: i + 1 });
  await until(() => ps[i].s.link.me?.seat === i + 1);
  if (i) ps[i].s.link.send({ t: 'ready', on: true });
}
await sleep(500);
ps[0].s.link.send({ t: 'start' });
await until(() => ps.every((p) => p.c.netStarted));
for (const p of ps) p.c.start();
// keep the castle alive: commands from the bots at a human pace, phase-shifted per player
const ivs = ps.map((p, i) =>
  setTimeout(
    () =>
      ivs.push(
        setInterval(() => {
          const cmd: Command | null | undefined = players === 4 ? smartBotCommand(p.c.sim, i, i + 1) : botCommand(p.c.sim, seatTeam(i + 1), (i + 1) as 1 | 2);
          if (cmd) p.c.send(cmd);
        }, cmdEvery) as never,
      ),
    (i * cmdEvery) / players,
  ),
);
// latency probes: player 1 draws, time send -> executed in its own sim and in player 2's
const lat: { a: number; b: number }[] = [];
const logOf = (c: Client) => (c as unknown as { cmdLog: Map<number, Command[]> }).cmdLog;
async function probe() {
  const p1 = ps[0].c;
  const before = new Set([...logOf(p1).keys()]);
  const t0 = performance.now();
  p1.send({ t: 'draw', seat: 1 });
  let tick = -1;
  let ea = NaN;
  let eb = NaN;
  while (performance.now() - t0 < 5000 && (Number.isNaN(ea) || Number.isNaN(eb))) {
    if (tick < 0) for (const [t, l] of logOf(p1)) if (!before.has(t) || l.length > 1) if (l.some((x) => x.t === 'draw' && x.seat === 1) && t > p1.sim.tick - 1) tick = t;
    if (tick >= 0 && Number.isNaN(ea) && p1.sim.tick > tick) ea = performance.now() - t0;
    if (tick >= 0 && Number.isNaN(eb) && ps[1].c.sim.tick > tick) eb = performance.now() - t0;
    await sleep(1);
  }
  lat.push({ a: ea, b: eb });
}
const lastTick = ps.map(() => 0);
const lastAt = ps.map(() => 0);
const gaps: number[] = [];
const sampler = setInterval(() => {
  const now = performance.now();
  ps.forEach((p, i) => {
    if (p.c.sim.tick !== lastTick[i]) {
      if (lastAt[i]) gaps.push(now - lastAt[i]);
      lastTick[i] = p.c.sim.tick;
      lastAt[i] = now;
    }
  });
}, 2);
await sleep(3000);
counting = true;
const t0 = Date.now();
while (Date.now() - t0 < seconds * 1000) {
  await probe();
  await sleep(700 + Math.random() * 1600);
}
counting = false;
const mins = (Date.now() - t0) / 60_000;
clearInterval(sampler);
const total = Object.values(counts).reduce((x, y) => x + y, 0);
const q = (xs: number[], p: number) => {
  const v = xs.filter((x) => !Number.isNaN(x)).sort((x, y) => x - y);
  return v.length ? Math.round(v[Math.min(v.length - 1, Math.floor(p * v.length))]) : NaN;
};
console.log(`${players}P, ${mins.toFixed(2)} min, round ${ps[0].c.sim.round}, desyncs ${ps.map((p) => p.c.desyncs).join(',')}`);
console.log(`per minute: total ${(total / mins).toFixed(0)}  ` + Object.entries(counts).map(([k, v]) => `${k} ${(v / mins).toFixed(1)}`).join('  '));
console.log(`per game-hour: ${Math.round((total / mins) * 60)} raw, ${Math.round((total / mins) * 3)} billed (20:1)`);
console.log(`latency (draw, n=${lat.length}): own sim med/p90 ${q(lat.map((x) => x.a), 0.5)}/${q(lat.map((x) => x.a), 0.9)} ms, other player ${q(lat.map((x) => x.b), 0.5)}/${q(lat.map((x) => x.b), 0.9)} ms`);
console.log(`stutter: ${((100 * gaps.filter((x) => x > 100).length) / Math.max(1, gaps.length)).toFixed(1)}% of tick gaps > 100 ms, longest ${Math.round(Math.max(...gaps))} ms; ticks/s per client ${(gaps.length / ps.length / (mins * 60 + 0)).toFixed(1)}`);
for (const p of ps) p.s.link.send({ t: 'surrender', on: true });
await sleep(1500);
process.exit(0);
