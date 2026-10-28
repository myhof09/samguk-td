// A room / the lobby restarting onto a newer deploy, end to end on a local room server started with a fixed old
// build id:  npx wrangler dev --config worker/wrangler.jsonc --port 8787 --ip 127.0.0.1 --define "__BUILD_ID__:\"old0000-202601010000\""
// then  npx tsx scripts/restartcheck.ts . Locally the code stays the old one after a restart, so the restarted
// (young) object answers a newer client with 'oldroom' instead of restarting again (no loop) - that is the check.
export {};
const server = 'ws://127.0.0.1:8787';
const OLD = 'old0000-202601010000';
const NEW = 'new0000-202601010100';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) fails++;
};
type Sock = { ws: WebSocket; msgs: { t: string; code?: string }[]; closed: boolean };
const connect = (room: number, v: string, pid: string): Sock => {
  const q = new URLSearchParams({ pid, nick: pid.slice(0, 8), v, u: '', t: '', room: String(room) });
  const s: Sock = { ws: new WebSocket(`${server}/room?${q}`), msgs: [], closed: false };
  s.ws.onmessage = (e) => s.msgs.push(JSON.parse(String(e.data)));
  s.ws.onclose = () => (s.closed = true);
  return s;
};
const until = async (f: () => boolean, ms = 8000) => {
  const t0 = Date.now();
  while (!f() && Date.now() - t0 < ms) await sleep(20);
  return f();
};
const make = async () => ((await (await fetch(`${server.replace(/^ws/, 'http')}/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 2 }) })).json()) as { room: number }).room;

// 1) a waiting room (no game): a newer client makes it restart; the restarted object does not restart again
const room = await make();
const a = connect(room, OLD, `a-${Date.now()}`);
await until(() => a.msgs.some((m) => m.t === 'hello'));
a.ws.send(JSON.stringify({ t: 'seat', seat: 1 }));
// busy (an idle object hibernates and wakes on the current code anyway): a message every 0.5 s
const busyA = setInterval(() => a.closed || a.ws.send(JSON.stringify({ t: 'afk_ok' })), 500);
console.log('waiting 11 s (an object restarts only when older than 10 s)…');
await sleep(11_000);
const b = connect(room, NEW, `b-${Date.now()}`);
check(await until(() => a.closed), 'waiting room: the old players are dropped (the object restarted)');
check(!b.msgs.some((m) => m.t === 'hello'), 'the newer client did not join the old code');
const b2 = connect(room, NEW, `b2-${Date.now()}`);
await until(() => b2.msgs.some((m) => m.t === 'hello' || m.t === 'err'));
check(b2.msgs.some((m) => m.t === 'err' && m.code === 'oldroom'), "the restarted (young) object: 'oldroom', no second restart");
const a2 = connect(room, OLD, `a2-${Date.now()}`);
check(await until(() => a2.msgs.some((m) => m.t === 'hello')), 'an old-build client still joins (the local code did not change)');
clearInterval(busyA);
a2.ws.close(1000, 'leave');
b2.ws.close();

// 2) a room with a game: a newer client is told the room plays an older build; the restart follows the game's end
const room2 = await make();
const h = connect(room2, OLD, `h-${Date.now()}`);
await until(() => h.msgs.some((m) => m.t === 'hello'));
h.ws.send(JSON.stringify({ t: 'seat', seat: 1 }));
await sleep(300);
h.ws.send(JSON.stringify({ t: 'start' }));
check(await until(() => h.msgs.some((m) => m.t === 'start')), 'game started (solo host)');
const beat = setInterval(() => h.closed || h.ws.send(JSON.stringify({ t: 'hb', r: 1 })), 150); // like the real host
console.log('waiting 11 s…');
await sleep(11_000);
const n = connect(room2, NEW, `n-${Date.now()}`);
await until(() => n.msgs.some((m) => m.t === 'err' || m.t === 'hello'));
check(n.msgs.some((m) => m.t === 'err' && m.code === 'oldroom'), "during the game: the newer client gets 'oldroom' (the game goes on)");
check(!h.closed, 'the player keeps playing');
// the host's sim reports the end (here by hand)
h.ws.send(JSON.stringify({ t: 'end', won: false, round: 1, castleHp: 0 }));
check(await until(() => h.msgs.some((m) => m.t === 'ended')), 'the game ends: the player gets the end message before the restart');
console.log('     host got:', [...new Set(h.msgs.map((m) => m.t))].join(','), 'closed', h.closed);
check(await until(() => h.closed, 10_000), 'after the end the object restarts (the player is dropped, reconnects onto the new code)');
clearInterval(beat);

// 3) the lobby: a start screen of a newer build makes it restart
const l1 = new WebSocket(`${server}/lobby?v=${OLD}`);
let l1closed = false;
l1.onclose = () => (l1closed = true);
const busyL = setInterval(() => l1closed || l1.readyState !== 1 || l1.send('x'), 500);
await sleep(11_000);
const l2 = new WebSocket(`${server}/lobby?v=${NEW}`);
check(await until(() => l1closed), 'lobby: a newer start screen restarts it (older feeds drop and reconnect)');
clearInterval(busyL);
l2.close();
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
