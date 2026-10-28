// Deploys the game (Pages) and the room Worker together with one build id, so a client of another build is
// refused by the room ("새 버전이 있습니다"). The Worker deploy restarts the room and ends a running game, so this
// refuses while a game is playing unless --force.  node scripts/deploy-all.mjs [--force]
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';

// through the site's /api (Seoul edge): a request via workers.dev (LAX) could create a room object far away
const ROOM = 'wss://samguk-td.pages.dev/api/lobby';
const force = process.argv.includes('--force');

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
        done(busy.length ? { playing: true, seated: busy.reduce((a, r) => a + r.seated, 0), spectators: busy.reduce((a, r) => a + r.spectators, 0) } : { playing: false });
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

let room = await roomStatus();
const direct = (await roomsDirect()).filter((r) => r.playing);
if (direct.length && !room?.playing) room = { playing: true, seated: direct.reduce((a, r) => a + r.seated, 0), spectators: direct.reduce((a, r) => a + r.spectators, 0) };
if (room?.playing && !force) {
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
  if (r.status !== 0) process.exit(r.status ?? 1);
};

// Worker: a copy of the config with the build id as a compile-time define (removed afterwards)
const cfg = 'worker/wrangler.deploy.jsonc';
const base = readFileSync('worker/wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/[^"\n]*$/gm, '');
writeFileSync(cfg, JSON.stringify({ ...JSON.parse(base), define: { __BUILD_ID__: JSON.stringify(id) } }, null, 1));
try {
  const b = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, BUILD_ID: id } });
  if (b.status !== 0) process.exit(b.status ?? 1);
  run(['wrangler', 'deploy', '--config', cfg]);
  run(['wrangler', 'pages', 'deploy', 'dist', '--project-name', 'samguk-td', '--branch', 'main', '--commit-dirty=true']);
} finally {
  rmSync(cfg, { force: true });
}
console.log('deployed', id);
