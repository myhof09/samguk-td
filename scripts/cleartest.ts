// 정복 시간 anti-cheat end to end on a room server (default: local dev): a 1인 room, a few seconds of play, then the
// host claims a round-100 clear. The room must not count it (no 100R row), and the admin flag list must have it.
//   npx tsx scripts/cleartest.ts [--server ws://127.0.0.1:8787]   (local: worker/.dev.vars ADMIN_SECRET for the flags)
import { readFileSync } from 'node:fs';
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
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
const room = await makeRoom(server, 'solo');
const nick = `속도${Date.now() % 10000}`;
let started = false;
let ended = false;
const c = new Client(0);
const s = new Session(c, { server, nick, pid: `pid-${nick}`, room }, { onStart: () => (started = true), onEnded: () => (ended = true), onError: () => {} } as never);
await until(() => s.link.open, 'connect');
s.link.send({ t: 'seat', seat: 1 });
await until(() => s.link.players.length === 1, 'seat');
s.link.send({ t: 'start' });
await until(() => started, 'start');
c.start();
await until(() => c.sim.round >= 1, 'round 1', 30_000);
await sleep(3000);
console.log(`claiming a round-100 clear at round ${c.sim.round}, tick ${c.sim.tick}`);
s.link.send({ t: 'end', won: true, conquered: true, round: 100, castleHp: 1, sum: c.summary() } as never);
await until(() => ended || !s.link.started, 'ended', 15_000).catch((e) => console.log(String(e)));
await sleep(2500);
const c100 = JSON.stringify(await (await fetch(`${http}/hof?mode=1&tab=c100&me=`)).json());
const time = JSON.stringify(await (await fetch(`${http}/hof?mode=1&tab=time&me=`)).json());
console.log(`in 100R 클리어: ${c100.includes(nick)} (want false); in 정복 시간: ${time.includes(nick)} (want false)`);
const secret = /ADMIN_SECRET\s*=\s*"?([^"\r\n]+)/.exec(readFileSync(new URL('../worker/.dev.vars', import.meta.url), 'utf8'))?.[1];
const flags = (await (await fetch(`${http}/admin/flags`, { headers: { Authorization: `Bearer ${secret}` } })).json()) as { players: string[]; why: string; counted: boolean }[];
const f = flags.find((x) => x.players.some((p) => p.startsWith(nick)));
console.log(`flagged: ${!!f}${f ? ` (counted ${f.counted}, ${f.why})` : ''}`);
s.leave?.();
process.exit(0);
