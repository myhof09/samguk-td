// 개인 모드 alone on every seat (홍 청 황 녹), on a room server (default: local dev): sit on seat N alone, start, the
// player has the 1인 game's gold and a 뽑기 goes through.  npx tsx scripts/soloseat.ts [--server ws://127.0.0.1:8787]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, what: string, ms = 20_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(50);
  }
};
let fails = 0;
for (const seat of [1, 2, 3, 4]) {
  const room = await makeRoom(server, 'solo');
  const c = new Client(0);
  let started = false;
  const s = new Session(c, { server, nick: `자리${seat}`, pid: `pid-seat${seat}-${Date.now()}`, room }, { onStart: () => ((started = true), c.start()) });
  await until(() => s.link.open, 'connect');
  s.link.send({ t: 'seat', seat });
  await until(() => s.link.me?.seat === seat, `seat ${seat}`);
  s.link.send({ t: 'start' });
  await until(() => started, 'start');
  await sleep(1500);
  const coins0 = c.sim.teams[c.team]?.coins;
  const units0 = c.sim.units.filter((u) => u.team === c.team).length;
  c.send({ t: 'draw', seat: c.seat });
  await sleep(2500);
  const units1 = c.sim.units.filter((u) => u.team === c.team).length;
  const ok = c.seat === 1 && (coins0 ?? 0) > 0 && units1 > units0;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'} seat ${seat}: plays as seat ${c.seat}, gold ${coins0 ?? 'none'}, units ${units0} -> ${units1} after a 뽑기`);
  s.leave();
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
