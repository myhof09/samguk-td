// 1인 (개인) room: a dropped connection is not a leave (2026-12-11). The player's connection drops (no 나가기) for 60 s
// -> the game waits (a spectator still sees it running), the player reconnects -> the same game resumes at the same
// state and plays on; then 나가기 -> the game ends at once.  npx tsx scripts/soloreconnect.ts [--server ws://127.0.0.1:8787] [--away 60]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import { hashState, smartBotCommand } from '../src/sim';
import { makeRoom } from './makeroom';

const a = process.argv.slice(2);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const away = Number(a.includes('--away') ? a[a.indexOf('--away') + 1] : 60);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, what: string, ms = 20_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(50);
  }
};
let fails = 0;
const check = (ok: boolean, what: string) => (console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`), ok || fails++);
const room = await makeRoom(server, 'solo');
const pid = `pid-recon-${Date.now()}`;
const mk = (name: string, id: string, ended?: () => void) => {
  const c = new Client(0);
  const s = new Session(c, { server, nick: name, pid: id, room }, { onStart: () => c.start(), onEnded: () => ended?.() } as never);
  return { c, s };
};
let ended = false;
const P = mk('재접속', pid);
const S = mk('관전', `pid-spec-${Date.now()}`, () => (ended = true));
await until(() => P.s.link.open && S.s.link.open, 'connect');
P.s.link.send({ t: 'seat', seat: 1 });
await until(() => P.s.link.players.length === 1, 'seated');
P.s.link.send({ t: 'start' });
await until(() => P.c.netStarted && S.c.netStarted, 'started');
const bot = setInterval(() => {
  const cmd = smartBotCommand(P.c.sim, 0, 1);
  if (cmd) P.c.send(cmd);
}, 250);
await until(() => P.c.sim.tick > 500, 'plays', 60_000);
clearInterval(bot);
// pause so the room has sealed everything the device ran, then the connection drops (not a 나가기)
P.s.link.send({ t: 'pause', on: true });
await until(() => P.s.link.paused, 'paused', 5_000);
await sleep(4000); // (a paused client still sends its tick every NET.leadProgPausedMs: the room has sealed it all)
const at = { tick: P.c.sim.tick, hash: hashState(P.c.sim) };
(P.s as unknown as { gaveUp: boolean }).gaveUp = true; // (no automatic reconnect: the phone is away)
P.s.link.ws?.close(4002, 'drop');
await sleep(away * 1000);
check(S.s.link.started && !ended, `dropped ${away} s: the game still runs (no end)`);
// back: a new connection of the same player resumes the game
const R = mk('재접속', pid);
await until(() => R.c.netStarted && R.c.sim.tick >= at.tick, 'resumed', 30_000).catch((e) => { console.log(JSON.stringify({ ns: R.c.netStarted, st: R.s.link.started, tick: R.c.sim.tick, upTo: R.c.upTo, seat: R.s.link.me?.seat, open: R.s.link.open, paused: R.s.link.paused })); throw e; });
check(R.c.sim.tick === at.tick && hashState(R.c.sim) === at.hash && R.s.link.me?.seat === 1, `reconnected: same game, same state at tick ${at.tick} (got ${R.c.sim.tick})`);
R.s.link.send({ t: 'pause', on: false });
await sleep(3000);
check(R.c.sim.tick > at.tick + 20, `plays on after the reconnect (tick ${R.c.sim.tick})`);
// 나가기: ends at once
const t0 = Date.now();
R.s.leave();
await until(() => ended || !S.s.link.started, '나가기 ends the game', 10_000).catch(() => {});
check(ended || !S.s.link.started, `나가기: the game ended in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
S.s.leave();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
