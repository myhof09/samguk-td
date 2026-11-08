// 축성 room end to end on a room server (default: local dev): 방 만들기 (축성) -> one seat, the host starts alone, the
// hex bot plays a few rounds, a spectator stays in sync, the player gives up -> the game goes into the 축성 records
// (and not into 1인's).  npx tsx scripts/hexroomtest.ts [--server ws://127.0.0.1:8787]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { hashState } from '../src/sim';
import { hexBotCommand } from '../src/sim/hexbot';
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
const room = await makeRoom(server, 'hex');
const nick = `축성${Date.now() % 10000}`;
const mk = (name: string, events: { start?: () => void; ended?: () => void } = {}) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: `pid-${name}-${Date.now()}`, room }, { onStart: () => events.start?.(), onError: (code: string, msg: string) => console.log(`${name} error ${code} ${msg}`), onEnded: () => events.ended?.() } as never);
  return { c, s };
};
let started = 0;
let ended = false;
const P = mk(nick, { start: () => started++, ended: () => (ended = true) });
const S = mk('관전자', { start: () => started++ });
await until(() => P.s.link.open && S.s.link.open, 'connect');
console.log(`room ${room}: mode ${P.s.link.mode}`);
P.s.link.send({ t: 'seat', seat: 1 });
await until(() => P.s.link.players.length === 1, 'seat 1');
P.s.link.send({ t: 'start' });
await until(() => started >= 2, 'start (player + spectator)');
P.c.start();
S.c.start();
P.s.link.send({ t: 'speed', x2: true });
console.log(`started: player mode ${P.c.mode}, spectator mode ${S.c.mode}`);
const bot = setInterval(() => {
  const cmd = hexBotCommand(P.c.sim, 0, 1);
  if (cmd) P.c.send(cmd);
}, 100);
await until(() => P.c.sim.round >= 3, 'round 3', 180_000);
clearInterval(bot);
P.s.link.send({ t: 'pause', on: true });
await until(() => P.s.link.paused, 'paused', 5_000);
await until(() => S.c.sim.tick === P.c.sim.tick, 'spectator catches up', 10_000);
console.log(`round ${P.c.sim.round}, walls ${P.c.sim.walls?.length}, units ${P.c.sim.units.filter((u) => u.cell >= 0).length}; spectator in step: ${hashState(S.c.sim) === hashState(P.c.sim)}`);
if (hashState(S.c.sim) !== hashState(P.c.sim)) {
  // where they differ (first few paths)
  const diff: string[] = [];
  const walk = (x: unknown, y: unknown, path: string) => {
    if (diff.length > 8) return;
    if (typeof x !== 'object' || x === null || typeof y !== 'object' || y === null) {
      if (JSON.stringify(x) !== JSON.stringify(y)) diff.push(`${path}: ${JSON.stringify(x)?.slice(0, 80)} vs ${JSON.stringify(y)?.slice(0, 80)}`);
      return;
    }
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${path}.${k}`);
  };
  walk(JSON.parse(JSON.stringify(P.c.sim)), JSON.parse(JSON.stringify(S.c.sim)), 's');
  console.log(diff.join(' | '));
}
P.s.link.send({ t: 'pause', on: false });
P.c.send({ t: 'surrender', seat: 1 });
await until(() => ended, 'game ends', 20_000).catch((e) => console.log(String(e)));
await sleep(2500);
const inHex = JSON.stringify(await (await fetch(`${http}/hof?mode=3&tab=avg&me=`)).json()).includes(nick);
const inSolo = JSON.stringify(await (await fetch(`${http}/hof?mode=1&tab=avg&me=`)).json()).includes(nick);
const pr = (await (await fetch(`${http}/find?n=${encodeURIComponent(nick)}`)).json().catch(() => null)) as { hex?: { games: number; bestRound: number }; one?: { games: number } } | null;
console.log(`축성 record: ${pr?.hex?.games ?? 0} game(s) (best round ${pr?.hex?.bestRound ?? '-'}), 1인 record: ${pr?.one?.games ?? 0}; in the 축성 avg ranking: ${inHex} (needs 10 games), in 1인's: ${inSolo}`);
for (const x of [P, S]) x.s.leave?.();
process.exit(0);
