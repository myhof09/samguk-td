// Input-to-execution latency on a room server (default: the live one): two bot players sit and start; player A
// sends probes (draw, merge, move, sell) and we time  send -> sealed (A got the turn with it) -> executed in A's sim
// -> executed in B's sim.  Bots keep the economy going between probes.
//   npx tsx scripts/latency.ts [probesPerType=8] [--server wss://...] [--room 2]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { barracksOf, botCommand, canStandOn, GEO, getDef, isCenterCell, mergeSets, seatTeam, unitAtCell, type Command, type Seat } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const per = Number(a[0] && !a[0].startsWith('--') ? a[0] : 8);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'wss://samguk-td.pages.dev/api'; // the Seoul edge (workers.dev goes through LAX)
const room = a.includes('--room') ? Number(a[a.indexOf('--room') + 1]) : await makeRoom(server, 2);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 30_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await sleep(2);
  }
};
const stamp = Date.now();
const join = (name: string) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}`, room } as never, {});
  return { c, s };
};
const p1 = join('지연봇A');
await until(() => p1.s.link.open);
p1.s.link.send({ t: 'seat', seat: 1 });
await until(() => p1.s.link.me?.seat === 1);
const p2 = join('지연봇B');
await until(() => p2.s.link.open);
p2.s.link.send({ t: 'seat', seat: 2 });
await until(() => p2.s.link.me?.seat === 2);
p2.s.link.send({ t: 'ready', on: true });
await sleep(500);
p1.s.link.send({ t: 'start' });
await until(() => p1.c.netStarted && p2.c.netStarted);
p1.c.start();
p2.c.start();
// 홍군 never runs out of coins for the probes (both sims get the same command, so they stay in step)
let botsOn = true;
const iv = setInterval(() => {
  if (!botsOn) return;
  const cmd = botCommand(p2.c.sim, seatTeam(2), 2);
  if (cmd) p2.c.send(cmd);
}, 300);

type Log = Map<number, Command[]>;
const logOf = (c: Client) => (c as unknown as { cmdLog: Log }).cmdLog;
const findTick = (c: Client, json: string, after: number) => {
  for (const [t, list] of logOf(c)) if (t >= after && list.some((x) => JSON.stringify(x) === json)) return t;
  return -1;
};

async function probe(cmd: Command) {
  const json = JSON.stringify(cmd);
  const after = p1.c.sim.tick;
  // an identical earlier command (e.g. draws) must not count: take the first new tick from now on
  const t0 = performance.now();
  p1.c.send(cmd);
  let sealed = -1;
  let tick = -1;
  const out = { sealed: NaN, execA: NaN, execB: NaN, aheadA: 0 };
  const deadline = t0 + 8000;
  while (performance.now() < deadline && (Number.isNaN(out.execA) || Number.isNaN(out.execB))) {
    if (tick < 0) {
      tick = findTick(p1.c, json, after);
      if (tick >= 0) {
        sealed = performance.now() - t0;
        out.sealed = sealed;
        out.aheadA = tick - p1.c.sim.tick; // how far ahead of A's sim the command landed
      }
    }
    if (tick >= 0 && Number.isNaN(out.execA) && p1.c.sim.tick > tick) out.execA = performance.now() - t0;
    if (tick >= 0 && Number.isNaN(out.execB) && p2.c.sim.tick > tick) out.execB = performance.now() - t0;
    await sleep(1);
  }
  return out;
}

const s = () => p1.c.sim;
const mine = () => s().units.filter((u) => u.team === 0);
function cmdFor(type: string): Command | null {
  if (type === 'draw') return { t: 'draw', seat: 1 };
  if (type === 'merge') {
    const tier = [...mergeSets(s(), 0)].find(([, sets]) => sets.length)?.[0] ?? -1;
    return tier >= 0 ? { t: 'mergeTier', seat: 1, tier } : null;
  }
  if (type === 'sell') {
    const u = mine().find((x) => !isCenterCell(x.cell));
    return u ? { t: 'sell', seat: 1, unit: u.id } : null;
  }
  // move: a barracks unit onto the board, or a board unit to another free cell
  const u = barracksOf(s(), 0).find((x) => x) ?? mine().find((x) => x.cell >= 0 && !isCenterCell(x.cell));
  if (!u) return null;
  const def = getDef(u.def);
  for (let c = 0; c < GEO.cellCount; c++) if (c !== u.cell && !isCenterCell(c) && !unitAtCell(s(), 0, c) && canStandOn(def, c)) return { t: 'place', seat: 1 as Seat, unit: u.id, cell: c };
  return null;
}

// stutter: the gap between two sim tick advances (ideal 50 ms); a gap over 100 ms is a visible hitch
const lastTick = [0, 0];
const lastAt = [0, 0];
const gaps: number[][] = [[], []];
const sampler = setInterval(() => {
  const now = performance.now();
  [p1, p2].forEach((p, i) => {
    if (p.c.sim.tick !== lastTick[i]) {
      if (lastAt[i]) gaps[i].push(now - lastAt[i]);
      lastTick[i] = p.c.sim.tick;
      lastAt[i] = now;
    }
  });
}, 2);
await sleep(3000);
const results: Record<string, ReturnType<typeof probe> extends Promise<infer R> ? R[] : never> = { draw: [], merge: [], move: [], sell: [] };
for (let i = 0; i < per; i++) {
  for (const type of ['draw', 'draw', 'draw', 'merge', 'move', 'sell'] as const) {
    const cmd = cmdFor(type);
    if (!cmd) continue;
    const r = await probe(cmd);
    if (results[type].length < per) results[type].push(r);
    await sleep(300 + Math.random() * 700); // probes at random phases of the heartbeat
  }
}
botsOn = false;
clearInterval(iv);
const q = (xs: number[], p: number) => {
  const v = xs.filter((x) => !Number.isNaN(x)).sort((x, y) => x - y);
  return v.length ? Math.round(v[Math.min(v.length - 1, Math.floor(p * v.length))]) : NaN;
};
console.log('type   n   sealed med/p90   A executes med/p90   B executes med/p90   (ms)');
const all: typeof results.draw = [];
for (const [type, rs] of Object.entries(results)) {
  all.push(...rs);
  const col = (k: 'sealed' | 'execA' | 'execB') => `${q(rs.map((r) => r[k]), 0.5)}/${q(rs.map((r) => r[k]), 0.9)}`.padEnd(19);
  console.log(`${type.padEnd(6)} ${String(rs.length).padEnd(3)} ${col('sealed')} ${col('execA')} ${col('execB')}`);
}
const col = (k: 'sealed' | 'execA' | 'execB') => `${q(all.map((r) => r[k]), 0.5)}/${q(all.map((r) => r[k]), 0.9)}`.padEnd(19);
console.log(`all    ${String(all.length).padEnd(3)} ${col('sealed')} ${col('execA')} ${col('execB')}`);
clearInterval(sampler);
const hitch = (g: number[]) => `${((100 * g.filter((x) => x > 100).length) / Math.max(1, g.length)).toFixed(1)}% of tick gaps > 100 ms, longest ${Math.round(Math.max(...g))} ms`;
console.log(`stutter: A ${hitch(gaps[0])} · B ${hitch(gaps[1])}`);
for (const p of [p1, p2]) p.s.link.send({ t: 'surrender', on: true });
await sleep(2000);
process.exit(0);
