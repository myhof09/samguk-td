// Rooms on demand end to end on a room server (default: local dev): 방 만들기 x4 (the 5th refused), the maker sits in
// seat 1 as the host and switches 2인용 / 4인용, the start-screen feed gets a push per change, an empty room closes
// after 30 s, a closed room refuses newcomers ('gone').  npx tsx scripts/roomscheck.ts [--server ws://...]
import { Client } from '../src/game/client';
import { Session } from '../src/net/session';
import type { LobbyMsg } from '../src/net/protocol';
import { EMPTY_CLOSE_MS, MAX_ROOMS, ROOMS_FULL } from '../src/net/rooms';

const a = process.argv.slice(2);
const server = a.includes('--server') ? a[a.indexOf('--server') + 1] : 'ws://127.0.0.1:8787';
const http = server.replace(/^ws/, 'http');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, what: string, ms = 20_000) => {
  const t0 = Date.now();
  while (!f()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(20);
  }
};
const create = async (mode: 2 | 4) => (await (await fetch(`${http}/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode }) })).json()) as { room?: number; error?: string };
let fails = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) fails++;
};

// the start screen's feed
let feed: Extract<LobbyMsg, { t: 'rooms' }> | null = null;
let pushes = 0;
const ws = new WebSocket(`${server}/lobby`);
ws.onmessage = (e) => {
  const m = JSON.parse(String(e.data)) as LobbyMsg;
  if (m.t === 'rooms') feed = m;
  pushes++;
};
await until(() => !!feed, 'feed');
// old rooms (from before, or an earlier run) close when empty: start from none
if (feed!.rooms.length) {
  console.log(`waiting for ${feed!.rooms.length} old room(s) to close…`);
  await until(() => feed!.rooms.length === 0, 'old rooms closed', EMPTY_CLOSE_MS + 15_000);
}

const r1 = await create(2);
check(r1.room === 1, `방 만들기 2인용 -> 방 ${r1.room}`);
await until(() => feed!.rooms.length === 1, 'feed shows the new room');
check(feed!.rooms[0].mode === undefined && feed!.rooms[0].freeSeats === 2, 'feed: 방 1 2인용, 2 free seats');

// the maker enters and sits in seat 1 (host)
const stamp = Date.now();
const c = new Client(0);
const s = new Session(c, { server, nick: '방장봇', pid: `mk-${stamp}`, room: r1.room } as never, {});
let lobbyMsgs = 0;
const onMsg = s.link.onMessage;
s.link.onMessage = (m) => {
  if (m.t === 'lobby') lobbyMsgs++;
  onMsg(m);
};
await until(() => lobbyMsgs > 0, 'joined');
s.link.send({ t: 'seat', seat: 1 });
await until(() => s.link.me?.seat === 1, 'seat 1');
check(s.link.isHost, 'the maker is the host');
await until(() => feed!.rooms[0]?.seated === 1, 'feed: seated 1');
check(feed!.rooms[0].names?.[0] === '방장봇', 'feed card shows the name in seat 1');
s.link.send({ t: 'mode', mode: 4 });
await until(() => s.link.mode === 4, 'mode 4');
await until(() => feed!.rooms[0]?.mode === 4, 'feed: 4인용');
check(feed!.rooms[0].freeSeats === 3, 'host switched to 4인용: 3 free seats');
s.link.send({ t: 'mode', mode: 2 });
await until(() => feed!.rooms[0]?.mode === undefined, 'feed: back to 2인용');

const more = [await create(4), await create(2), await create(2)];
check(more.map((r) => r.room).join(',') === '2,3,4', `rooms 2-4 made (${more.map((r) => r.room).join(',')})`);
const fifth = await create(2);
check(!fifth.room && fifth.error === ROOMS_FULL, `5th refused: ${fifth.error}`);
await until(() => feed!.rooms.length === MAX_ROOMS, 'feed: 4 rooms');
check(feed!.rooms[1].mode === 4, 'feed: 방 2 is 4인용');

// nobody ever entered rooms 2-4; the maker leaves room 1: all close 30 s later
const before = pushes;
s.leave();
const t0 = Date.now();
await until(() => feed!.rooms.length === 0, 'every room closed', EMPTY_CLOSE_MS + 20_000);
console.log(`     closed after ${((Date.now() - t0) / 1000).toFixed(1)} s, ${pushes - before} feed pushes meanwhile`);
check(Date.now() - t0 >= EMPTY_CLOSE_MS - 2000, 'not before ~30 s');

// a closed room refuses newcomers
const c2 = new Client(0);
let err = '';
const s2 = new Session(c2, { server, nick: '늦은봇', pid: `late-${stamp}`, room: 3 } as never, { onError: (code) => (err = code) });
await until(() => !!err, 'gone');
check(err === 'gone', `closed room: err ${err}`);
s2.leave();
ws.close();
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
