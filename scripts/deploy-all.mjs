// Deploys the editions from this codebase, each as its game (Pages) + room Worker with one build id, so a client of
// another build is refused by its room ("새 버전이 있습니다"):
//   web      - samguk-td.pages.dev        + samguk-td-room         (dist)
//   onestore - samguk-td-one.pages.dev    + samguk-td-one-room     (dist-one; its own rooms, matchmaking, records)
//   global   - samguk-td-global.pages.dev + samguk-td-global-room  (dist-global; language menu, its own rooms / records;
//              OPT-IN: only with --only=global or --with-global - a plain run still deploys web + onestore only)
// Refuses while a game is playing on EITHER server unless --force.
// Cloudflare keeps a room object that is in use on the code it started with: a game started between the check and
// the deploy would stay on the old build. So: the patch screen goes on for the deploy on both (no new game can start; a
// patch screen that was already on stays on), the rooms are checked again under it, and after the deploy every
// listed room is asked with the new build id (a room without a game restarts itself onto it; one still playing an
// older build's game is reported - it restarts when that game is over).
//   node scripts/deploy-all.mjs [--force] [--only=web|onestore|global] [--with-global]
import { execSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { cfAccount } from './cfaccount.mjs';
import { scanBundle } from './check-bundles.mjs';
const force = process.argv.includes('--force');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const secret = readFileSync(new URL('../.admin_secret.txt', import.meta.url), 'utf8').trim(); // never printed
const cfMjs = fileURLToPath(new URL('./cf.mjs', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// through each site's /api (Seoul edge): a request via workers.dev (LAX) could create a room object far away
const TARGETS = [
  { edition: 'web', pages: 'samguk-td', worker: 'samguk-td-room', dist: 'dist' },
  { edition: 'onestore', pages: 'samguk-td-one', worker: 'samguk-td-one-room', dist: 'dist-one' },
  { edition: 'global', pages: 'samguk-td-global', worker: 'samguk-td-global-room', dist: 'dist-global' },
]
  .filter((t) => (only ? t.edition === only : t.edition !== 'global' || process.argv.includes('--with-global')))
  .map((t) => ({ ...t, api: `https://${t.pages}.pages.dev/api`, ws: `wss://${t.pages}.pages.dev/api` }));

/** Cloudflare API (the token stays in this process). */
async function cf(path, init = {}, edition = 'web') {
  const { account, token } = cfAccount(edition); // (the global edition has its own account)
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
}

/** Already live (a first deploy has no server to check yet)? */
async function live(t) {
  return (await cf(`/workers/scripts/${t.worker}/settings`, {}, t.edition)).status === 200 && (await cf(`/pages/projects/${t.pages}`, {}, t.edition)).status === 200;
}

/** 서버 패치 중 on (message) / off (''): the rooms take no new game while it is on. */
async function maintenance(t, msg) {
  const r = await fetch(`${t.api}/admin/maintenance`, { method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ on: !!msg, msg }) });
  if (!r.ok) throw new Error(`${t.edition}: maintenance ${msg ? 'on' : 'off'} failed: ${r.status}`);
}

/** Ask a room with the new build id: 'ok' (joined: it runs the new code, or restarted onto it), 'oldroom' / 'version'
 * (still an older build's game), 'gone' / 'maintenance' / 'none'. Leaves at once. */
function probe(t, room, id) {
  return new Promise((done) => {
    const q = new URLSearchParams({ pid: `deploycheck-${Date.now()}-${room}`, nick: '배포확인', v: id, u: '', t: '', room: String(room) });
    let ws;
    let tries = 0;
    const open = () => {
      ws = new WebSocket(`${t.ws}/room?${q}`);
      const tm = setTimeout(() => (ws.close(), done('none')), 6000);
      ws.onmessage = (m) => {
        const msg = JSON.parse(String(m.data));
        if (msg.t === 'hello' || msg.t === 'err') {
          clearTimeout(tm);
          ws.close(1000, 'leave');
          done(msg.t === 'hello' ? 'ok' : msg.code);
        }
      };
      // the room restarted itself onto the new code mid-handshake: once more
      ws.onclose = () => {
        clearTimeout(tm);
        if (tries++ < 2) setTimeout(open, 800);
        else done('none');
      };
    };
    open();
  });
}

/** Every room's status from the lobby feed (push socket: the first message is the status). */
function roomStatus(t) {
  return new Promise((done) => {
    const ws = new WebSocket(`${t.ws}/lobby`);
    const tm = setTimeout(() => (ws.close(), done(null)), 8000);
    ws.onmessage = (m) => {
      clearTimeout(tm);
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
    ws.onerror = () => (clearTimeout(tm), done(null));
  });
}

/** Each room's own word (authoritative): is a game running? (web: 방 1-4 always + the rooms the lobby lists, up to 8;
 *  onestore: the rooms the lobby lists). 오늘의 도전 rooms are listed and answer like any room (a run waiting for its
 *  dropped player counts as playing), so a deploy waits for them too. */
async function roomsDirect(t, listed) {
  const out = [];
  for (const n of t.edition !== 'onestore' ? [...new Set([1, 2, 3, 4, ...(listed ?? [])])] : (listed ?? [])) {
    try {
      const r = await fetch(`${t.api}/room?where=1&room=${n}`);
      const j = await r.json();
      if (typeof j.started === 'boolean') out.push({ room: n, playing: j.started, seated: j.seated ?? 0, spectators: Math.max(0, (j.sockets ?? 0) - (j.seated ?? 0)) });
    } catch {
      /* older build or offline: the feed decides */
    }
  }
  return out;
}

async function playing(t) {
  let room = await roomStatus(t);
  const direct = (await roomsDirect(t, room?.rooms)).filter((r) => r.playing);
  if (direct.length && !room?.playing) room = { ...room, playing: true, seated: direct.reduce((a, r) => a + r.seated, 0), spectators: direct.reduce((a, r) => a + r.spectators, 0) };
  return room;
}

const busyText = (t, room) => `${t.edition}: a game is playing (${room.seated} players, ${room.spectators} spectators): deploying the room would end it. Retry later or use --force.`;

for (const t of TARGETS) t.live = await live(t);
for (const t of TARGETS) {
  if (!t.live) continue;
  t.room = await playing(t);
  if (t.room?.playing && !force) {
    console.error(busyText(t, t.room));
    process.exit(2);
  }
}
// the patch screen for the deploy window (kept if it was already on: 서버 내려 stays down until 올려)
const endMaint = async () => {
  for (const t of TARGETS) if (t.ownMaint) await maintenance(t, '').catch((e) => console.error(String(e)));
};
for (const t of TARGETS) {
  if (!t.live) continue;
  t.ownMaint = !t.room?.maint;
  if (t.ownMaint) await maintenance(t, '서버를 잠깐 업데이트하고 있어요. 1~2분 뒤 새로고침해 주세요');
}
// a game that started before the patch screen went on
for (const t of TARGETS) {
  if (!t.live) continue;
  const room = await playing(t);
  if (room?.playing && !force) {
    await endMaint();
    console.error(busyText(t, room));
    process.exit(2);
  }
}

const hash = execSync('git rev-parse --short HEAD').toString().trim();
const d = new Date();
const p = (n) => String(n).padStart(2, '0');
const id = `${hash}-${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
console.log('build id', id);

// (this repo's wrangler also when run as plain `node scripts/deploy-all.mjs`, and from the onestore Pages folder)
const binPath = `${fileURLToPath(new URL('../node_modules/.bin', import.meta.url))}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH ?? process.env.Path ?? ''}`;
const run = (args, cwd, edition = 'web') => {
  const r = spawnSync('node', [cfMjs, ...args], { stdio: 'inherit', cwd, env: { ...process.env, PATH: binPath, Path: binPath, CF_EDITION: edition } });
  if (r.status !== 0) throw Object.assign(new Error(`${args[1]} ${args[2] ?? ''} failed`), { code: r.status ?? 1 });
};

/** The onestore / global Pages projects: their own wrangler.toml (Service binding to its own room Worker) next to the Functions. */
function pagesDir(t) {
  if (t.edition === 'web') return '.';
  const dir = t.edition === 'onestore' ? '.deploy-one' : `.deploy-${t.edition}`;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  cpSync('functions', `${dir}/functions`, { recursive: true });
  cpSync(t.dist, `${dir}/${t.dist}`, { recursive: true });
  writeFileSync(
    `${dir}/wrangler.toml`,
    readFileSync('wrangler.toml', 'utf8').replace(/^name = .*$/m, `name = "${t.pages}"`).replace(/^pages_build_output_dir = .*$/m, `pages_build_output_dir = "${t.dist}"`).replace(/^service = .*$/m, `service = "${t.worker}"`),
  );
  return dir;
}

// Worker: a copy of the config per edition with the build id (and the edition) as compile-time defines (removed afterwards)
const cfg = 'worker/wrangler.deploy.jsonc';
const base = JSON.parse(readFileSync('worker/wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/[^"\n]*$/gm, ''));
// The web and global Workers never use the matchmaking object (onestore only): without its binding and migration the deploy
// has no Durable Object migration, so `wrangler rollback` to the previous version stays possible (scripts/rollback-web.mjs).
const configFor = (t) =>
  t.edition !== 'onestore'
    ? { ...base, durable_objects: { bindings: base.durable_objects.bindings.filter((b) => b.name !== 'MATCH') }, migrations: base.migrations.filter((m) => m.tag !== 'v3') }
    : base;
const cleanup = () => {
  rmSync(cfg, { force: true });
  rmSync('.deploy-one', { recursive: true, force: true });
  rmSync('.deploy-global', { recursive: true, force: true });
};
try {
  for (const t of TARGETS) {
    console.log(`--- ${t.edition}`);
    const b = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, BUILD_ID: id, EDITION: t.edition } });
    if (b.status !== 0) throw Object.assign(new Error(`${t.edition}: vite build failed`), { code: b.status ?? 1 });
    // onestore / global: no 롤캐 login may be in the bundle (Firebase, its code, its text)
    if (t.edition !== 'web') {
      const hits = scanBundle(t.dist);
      for (const [file, what, ctx] of hits) console.error(`${file}: ${what}: …${ctx}…`);
      if (hits.length) throw Object.assign(new Error(`${t.edition}: 롤캐 / Firebase code in the bundle (scripts/check-bundles.mjs)`), { code: 1 });
    }
    writeFileSync(cfg, JSON.stringify({ ...configFor(t), name: t.worker, account_id: cfAccount(t.edition).account, define: { __BUILD_ID__: JSON.stringify(id), __EDITION__: JSON.stringify(t.edition) } }, null, 1));
    run(['wrangler', 'deploy', '--config', cfg], undefined, t.edition);
    // the admin secret on a new Worker (set once; the value goes over the API, never onto a command line or a log)
    const names = ((await cf(`/workers/scripts/${t.worker}/secrets`, {}, t.edition)).body?.result ?? []).map((s) => s.name);
    if (!names.includes('ADMIN_SECRET')) {
      const r = await cf(`/workers/scripts/${t.worker}/secrets`, { method: 'PUT', body: JSON.stringify({ name: 'ADMIN_SECRET', text: secret, type: 'secret_text' }) }, t.edition);
      if (r.status < 200 || r.status > 299) throw new Error(`${t.edition}: setting ADMIN_SECRET failed (${r.status})`);
      console.log(`${t.edition}: ADMIN_SECRET set on ${t.worker}`);
    }
    if ((await cf(`/pages/projects/${t.pages}`, {}, t.edition)).status === 404) {
      const r = await cf('/pages/projects', { method: 'POST', body: JSON.stringify({ name: t.pages, production_branch: 'main' }) }, t.edition);
      if (r.status < 200 || r.status > 299) throw new Error(`${t.edition}: creating the Pages project failed (${r.status})`);
      console.log(`${t.edition}: Pages project ${t.pages} created`);
    }
    const dir = pagesDir(t);
    run(['wrangler', 'pages', 'deploy', t.dist, '--project-name', t.pages, '--branch', 'main', '--commit-dirty=true'], dir, t.edition);
  }
} catch (e) {
  console.error(String(e));
  cleanup(); // (process.exit skips the finally)
  await endMaint(); // a failed deploy must not leave the patch screen on
  process.exit(e.code ?? 1);
} finally {
  cleanup();
}
console.log('deployed', id);

// every listed room on the new build? (a few seconds for the new version to reach every edge first)
await sleep(5000);
await endMaint();
for (const t of TARGETS) {
  const after = await roomStatus(t);
  const stale = [];
  for (const n of after?.rooms ?? []) {
    const r = await probe(t, n, id);
    console.log(`${t.edition} room ${n}: ${r}`);
    if (r === 'oldroom' || r === 'version') stale.push(n);
  }
  if (stale.length) console.log(`${t.edition}: still on an older build (a game started before this deploy): room ${stale.join(', ')} - it switches when that game is over`);
  console.log(`${t.edition}: https://${t.pages}.pages.dev`);
}
