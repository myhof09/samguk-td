// Deploys the game (Pages) and the room Worker together with one build id, so a client of another build is
// refused by the room ("새 버전이 있습니다"). Refuses while a game is playing unless --force.
// Cloudflare keeps a room object that is in use on the code it started with: a game started between the check and
// the deploy would stay on the old build. So: the patch screen goes on for the deploy (no new game can start; a
// patch screen that was already on stays on), the rooms are checked again under it, and after the deploy every
// listed room is asked with the new build id (a room without a game restarts itself onto it; one still playing an
// older build's game is reported - it restarts when that game is over).  node scripts/deploy-all.mjs [--force]
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';

// through the site's /api (Seoul edge): a request via workers.dev (LAX) could create a room object far away
const API = 'https://samguk-td.pages.dev/api';
const ROOM = 'wss://samguk-td.pages.dev/api/lobby';
const force = process.argv.includes('--force');
const secret = readFileSync(new URL('../.admin_secret.txt', import.meta.url), 'utf8').trim(); // never printed
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 서버 패치 중 on (message) / off (''): the rooms take no new game while it is on. */
async function maintenance(msg) {
  const r = await fetch(`${API}/admin/maintenance`, { method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ on: !!msg, msg }) });
  if (!r.ok) throw new Error(`maintenance ${msg ? 'on' : 'off'} failed: ${r.status}`);
}

/** Ask a room with the new build id: 'ok' (joined: it runs the new code, or restarted onto it), 'oldroom' / 'version'
 * (still an older build's game), 'gone' / 'maintenance' / 'none'. Leaves at once. */
function probe(room, id) {
  return new Promise((done) => {
    const q = new URLSearchParams({ pid: `deploycheck-${Date.now()}-${room}`, nick: '배포확인', v: id, u: '', t: '', room: String(room) });
    let ws;
    let tries = 0;
    const open = () => {
      ws = new WebSocket(`${ROOM.replace(/\/lobby$/, '')}/room?${q}`);
      const t = setTimeout(() => (ws.close(), done('none')), 6000);
      ws.onmessage = (m) => {
        const msg = JSON.parse(String(m.data));
        if (msg.t === 'hello' || msg.t === 'err') {
          clearTimeout(t);
          ws.close(1000, 'leave');
          done(msg.t === 'hello' ? 'ok' : msg.code);
        }
      };
      // the room restarted itself onto the new code mid-handshake: once more
      ws.onclose = () => {
        clearTimeout(t);
        if (tries++ < 2) setTimeout(open, 800);
        else done('none');
      };
    };
    open();
  });
}

/** Every room's status from the lobby feed (push socket: the first message is the status). */
function roomStatus() {
  return new Promise((done) => {
    const ws = new WebSocket(ROOM);
    const t = setTimeout(() => (ws.close(), done(null)), 8000);
    ws.onmessage = (m) => {
      clearTimeout(t);
      ws.close();
      try {
        const msg = JSON.parse(String(m.data));
        // this build: { rooms: [...] }; the previous one: { room }
        const rooms = msg.rooms ?? (msg.room ? [msg.room] : []);
        const busy = rooms.filter((r) => r.playing);
        const all = rooms.map((r) => r.room);
        done(busy.length ? { playing: true, seated: busy.reduce((a, r) => a + r.seated, 0), spectators: busy.reduce((a, r) => a + r.spectators, 0), maint: msg.maint ?? '', rooms: all } : { playing: false, maint: msg.maint ?? '', rooms: all });
      } catch {
        done(null);
      }
    };
    ws.onerror = () => (clearTimeout(t), done(null));
  });
}

/** Each room's own word (authoritative): is a game running? */
async function roomsDirect() {
  const out = [];
  for (const n of [1, 2, 3, 4]) { // 방 1-4 (rooms on demand)
    try {
      const r = await fetch(`https://samguk-td.pages.dev/api/room?where=1&room=${n}`);
      const j = await r.json();
      if (typeof j.started === 'boolean') out.push({ room: n, playing: j.started, seated: j.seated ?? 0, spectators: Math.max(0, (j.sockets ?? 0) - (j.seated ?? 0)) });
    } catch {
      /* older build or offline: the feed decides */
    }
  }
  return out;
}

async function playing() {
  let room = await roomStatus();
  const direct = (await roomsDirect()).filter((r) => r.playing);
  if (direct.length && !room?.playing) room = { ...room, playing: true, seated: direct.reduce((a, r) => a + r.seated, 0), spectators: direct.reduce((a, r) => a + r.spectators, 0) };
  return room;
}

let room = await playing();
if (room?.playing && !force) {
  console.error(`a game is playing (${room.seated} players, ${room.spectators} spectators): deploying the room would end it. Retry later or use --force.`);
  process.exit(2);
}
// the patch screen for the deploy window (kept if it was already on: 서버 내려 stays down until 올려)
const ownMaint = !room?.maint;
if (ownMaint) await maintenance('서버를 잠깐 업데이트하고 있어요. 1~2분 뒤 새로고침해 주세요');
const endMaint = async () => {
  if (ownMaint) await maintenance('').catch((e) => console.error(String(e)));
};
// a game that started before the patch screen went on
room = await playing();
if (room?.playing && !force) {
  await endMaint();
  console.error(`a game is playing (${room.seated} players, ${room.spectators} spectators): deploying the room would end it. Retry later or use --force.`);
  process.exit(2);
}

const hash = execSync('git rev-parse --short HEAD').toString().trim();
const d = new Date();
const p = (n) => String(n).padStart(2, '0');
const id = `${hash}-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
console.log('build id', id);

const run = (args) => {
  const r = spawnSync('node', ['scripts/cf.mjs', ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw Object.assign(new Error(`${args[1]} failed`), { code: r.status ?? 1 });
};

// Worker: a copy of the config with the build id as a compile-time define (removed afterwards)
const cfg = 'worker/wrangler.deploy.jsonc';
const base = readFileSync('worker/wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/[^"\n]*$/gm, '');
writeFileSync(cfg, JSON.stringify({ ...JSON.parse(base), define: { __BUILD_ID__: JSON.stringify(id) } }, null, 1));
try {
  const b = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, BUILD_ID: id } });
  if (b.status !== 0) throw Object.assign(new Error('vite build failed'), { code: b.status ?? 1 });
  run(['wrangler', 'deploy', '--config', cfg]);
  run(['wrangler', 'pages', 'deploy', 'dist', '--project-name', 'samguk-td', '--branch', 'main', '--commit-dirty=true']);
} catch (e) {
  console.error(String(e));
  rmSync(cfg, { force: true }); // (process.exit skips the finally)
  await endMaint(); // a failed deploy must not leave the patch screen on
  process.exit(e.code ?? 1);
} finally {
  rmSync(cfg, { force: true });
}
console.log('deployed', id);

// every listed room on the new build? (a few seconds for the new version to reach every edge first)
await sleep(5000);
await endMaint();
const after = await roomStatus();
const stale = [];
for (const n of after?.rooms ?? []) {
  const r = await probe(n, id);
  console.log(`room ${n}: ${r}`);
  if (r === 'oldroom' || r === 'version') stale.push(n);
}
if (stale.length) console.log(`still on an older build (a game started before this deploy): room ${stale.join(', ')} - it switches when that game is over`);
