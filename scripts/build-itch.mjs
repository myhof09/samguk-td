// The itch.io upload of the GLOBAL edition: node scripts/build-itch.mjs  ->  samguk-td-global-itch.zip (index.html at the zip root,
// relative asset paths, in dist-itch/). The game talks to the global server (VITE_ROOM_URL) from itch's iframe; the server lets
// *.itch.zone / *.hwcdn.net / itch.io in (worker/src/index.ts ORIGINS). Upload it as "HTML" with these viewport settings:
// 1200 x 720, "Fullscreen button" on, "Automatically start on page load" off (sound needs a click), scrollbars off.
//   SERVER=wss://other.example/api node scripts/build-itch.mjs     (default: the planned global site)
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';

const site = process.env.SITE ?? 'https://samguk-td-global.pages.dev';
const server = process.env.SERVER ?? `${site.replace(/^http/, 'ws')}/api`;
rmSync('dist-itch', { recursive: true, force: true });
const env = { ...process.env, EDITION: 'global', ITCH: '1', BUILD_ID: process.env.BUILD_ID ?? 'itch', VITE_ROOM_URL: server, VITE_PRIVACY_URL: `${site}/privacy.html` };
const b = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit', shell: process.platform === 'win32', env });
if (b.status !== 0) process.exit(b.status ?? 1);
if (!existsSync('dist-itch/index.html')) throw new Error('no dist-itch/index.html');
const out = 'samguk-td-global-itch.zip';
const z = spawnSync('python', ['scripts/zipdir.py', 'dist-itch', out], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
if (z.status !== 0) process.exit(z.status ?? 1);
console.log('top level:', readdirSync('dist-itch').join(', '));
console.log('server:', server);
