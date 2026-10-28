// A spectator joins as the game is lost, end to end on a room server (default: local dev): two players sit, start at
// x2 and do nothing; when the castle is nearly gone a spectator joins. It must finish its replay at the loss tick and
// then get the result (no stuck 따라잡는 중, no refresh).  npx tsx scripts/joinend.ts [2|4] [--server ws://...]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { hashState } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const mode = a[0] === '4' ? 4 : 2;
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, what: string, ms = 30_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(10);
  }
};
const room = await makeRoom(server, mode);
const stamp = Date.now();
const join = (name: string, seat: number) => {
  const c = new Client(0);
  let ended = '';
  const s = new Session(c, { server, nick: name, pid: `${name}-${stamp}`, room } as never, { onEnded: (won, round) => (ended = `${won ? 'won' : 'lost'} r${round} tick ${c.sim.tick} ${c.sim.phase}`) });
  return { c, s, seat, ended: () => ended };
};
const ps = Array.from({ length: mode }, (_, i) => join(`끝봇${i + 1}`, i + 1));
for (const p of ps) {
  await until(() => p.s.link.open, 'open');
  p.s.link.send({ t: 'seat', seat: p.seat });
  await until(() => p.s.link.me?.seat === p.seat, 'seat');
  if (p.seat > 1) p.s.link.send({ t: 'ready', on: true });
}
await sleep(400);
ps[0].s.link.send({ t: 'start' });
await until(() => ps.every((p) => p.c.netStarted), 'start');
for (const p of ps) {
  p.c.start();
  p.s.link.send({ t: 'speed', x2: true });
}
const host = ps[0].c;
const here = setInterval(() => ps.forEach((p) => p.s.link.send({ t: 'afk_ok' })), 3000); // idle players keep their seats
console.log(`${mode}P room ${room}: nobody acts, waiting for the castle to fall…`);
await until(() => host.sim.castleHp <= 12, 'castle low', 600_000);
// the spectator joins now (the end comes during its replay)
const spec = join('끝관전', 0);
spec.c.start();
const t0 = Date.now();
await until(() => !!spec.ended(), 'spectator result', 60_000);
const lostAt = host.sim.tick;
console.log(`host: ${ps[0].ended()} · spectator: ${spec.ended()} after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
const ok = spec.c.sim.phase === 'lost' && spec.c.sim.tick === lostAt && hashState(spec.c.sim) === hashState(host.sim);
console.log(ok ? 'OK: the spectator replayed to the loss, same hash, then the result' : `FAIL: spectator tick ${spec.c.sim.tick} phase ${spec.c.sim.phase} vs host ${lostAt}`);
clearInterval(here);
for (const p of [...ps, spec]) p.s.leave();
process.exit(ok ? 0 : 1);
