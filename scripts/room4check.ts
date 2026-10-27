// 4인용 room end to end on a room server: the host's mode switch (4 -> 2 sends seats 3-4 to spectating), four players
// start a 4-player game, 창고 commands, the 다음 웨이브 vote needs all four, a late spectator resumes the same game,
// no desync.  npx tsx scripts/room4check.ts [--server ws://...]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { hashState } from '../src/sim';

const a = process.argv.slice(2);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, what: string, ms = 30_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(20);
  }
};
const stamp = Date.now();
const notices: string[] = [];
const join = (name: string) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}`, room: 2 } as never, {} as never);
  const orig = s.link.onMessage;
  s.link.onMessage = (m) => {
    if (m.t === 'notice') notices.push(`${name}: ${m.text}`);
    orig(m);
  };
  return { c, s, name };
};
const ps = ['사홍', '사청', '사황', '사녹'].map(join);
for (const p of ps) await until(() => p.s.link.open, 'open');
const [h] = ps;
// the host sits first, picks 4인용; everyone sits
h.s.link.send({ t: 'seat', seat: 1 });
await until(() => h.s.link.me?.seat === 1, 'host seat');
h.s.link.send({ t: 'mode', mode: 4 });
await until(() => ps.every((p) => p.s.link.mode === 4), 'mode 4 seen');
for (let k = 1; k < 4; k++) ps[k].s.link.send({ t: 'seat', seat: k + 1 });
await until(() => ps.every((p, k) => p.s.link.me?.seat === k + 1), 'four seated');
console.log(`4인용: seats ${h.s.link.players.map((p) => p.seat).join(',')}`);
// back to 2인용: seats 3-4 go to spectating (with a notice), then 4인용 again
h.s.link.send({ t: 'mode', mode: 2 });
await until(() => h.s.link.players.length === 2 && ps[2].s.link.me === undefined, '4 -> 2');
await sleep(300);
console.log(`2인용: seats ${h.s.link.players.map((p) => p.seat).join(',')} · notices: ${notices.join(' / ')}`);
h.s.link.send({ t: 'mode', mode: 4 });
await until(() => ps.every((p) => p.s.link.mode === 4), 'mode 4 again');
ps[2].s.link.send({ t: 'seat', seat: 3 });
ps[3].s.link.send({ t: 'seat', seat: 4 });
await until(() => h.s.link.players.length === 4, 'four again');
for (const p of ps.slice(1)) p.s.link.send({ t: 'ready', on: true });
await sleep(500);
h.s.link.send({ t: 'start' });
await until(() => ps.every((p) => p.c.netStarted), 'started');
for (const p of ps) p.c.start();
console.log(`started: modes ${ps.map((p) => p.c.sim.mode ?? 2).join(',')} · teams ${ps.map((p) => p.c.sim.teams.length).join(',')}`);
await until(() => ps.every((p) => p.c.sim.round >= 1), 'round 1', 20_000);
// 창고: 홍군 puts 6, 황군 takes 4
for (const p of ps) p.c.sim.teams; // (state is per client; commands go through the room)
ps[0].c.send({ t: 'draw', seat: 1 });
ps[0].c.send({ t: 'deposit', seat: 1, amount: 6 });
await sleep(1200);
ps[2].c.send({ t: 'withdraw', seat: 3, amount: 4 });
await until(() => ps.every((p) => (p.c.sim.storage?.log.length ?? 0) >= 2), 'storage log', 10_000);
console.log(`창고: ${JSON.stringify(ps[1].c.sim.storage!.log)} held ${ps[3].c.sim.storage!.held}`);
// 다음 웨이브: three votes wait, the fourth passes
const r0 = h.c.sim.round;
for (const p of ps.slice(0, 3)) p.s.link.send({ t: 'next', on: true, r: p.c.sim.round });
await sleep(1000);
console.log(`3/4 votes: round ${h.c.sim.round} (was ${r0}), votes ${h.s.link.next.length}`);
ps[3].s.link.send({ t: 'next', on: true, r: ps[3].c.sim.round });
await until(() => ps.every((p) => p.c.sim.round > r0), 'vote passes', 10_000);
console.log(`4/4 votes: round ${r0} -> ${ps.map((p) => p.c.sim.round).join(',')}`);
// a late spectator resumes the 4-player game
const spec = join('관전자');
await until(() => spec.s.link.open, 'spec open');
await until(() => spec.c.netStarted && (spec.c.sim.mode ?? 2) === 4, 'spec resumed', 20_000);
spec.c.start();
await sleep(4000);
// same state: compare at a tick everyone has passed (replay a copy forward is not possible here; compare the host
// and the spectator once both sit on the same tick)
let same = '';
for (let k = 0; k < 200 && !same; k++) {
  await sleep(25);
  if (h.c.sim.tick === spec.c.sim.tick) same = hashState(h.c.sim) === hashState(spec.c.sim) ? 'same' : 'DIFFERENT';
}
console.log(`spectator: mode ${spec.c.sim.mode} tick ${spec.c.sim.tick} vs host ${h.c.sim.tick} · hash at an equal tick: ${same || '(never on the same tick)'} · desyncs ${ps.map((p) => p.c.desyncs).join(',')}`);
process.exit(0);
