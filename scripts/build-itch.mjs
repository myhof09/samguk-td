// The itch.io upload of the GLOBAL edition: node scripts/build-itch.mjs  ->  samguk-td-global-itch.zip
// A THIN LOADER: one index.html (scripts/itch-loader.html) with a full-screen iframe on the live global site, so a global deploy
// never needs a new itch upload (the page, the server and the build id always match). The game runs from its own origin
// inside the frame: WebSocket is same-origin (/api), blocked storage falls back to src/storage-shim.ts, the iframe grants
// fullscreen. Upload as "HTML", viewport 1200 x 720, "Fullscreen button" on, "Mobile friendly" on, orientation landscape.
//   SITE=https://other.example node scripts/build-itch.mjs     (default: the global site)
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const site = (process.env.SITE ?? 'https://samguk-td-global.pages.dev').replace(/\/$/, '');
rmSync('dist-itch', { recursive: true, force: true });
mkdirSync('dist-itch', { recursive: true });
writeFileSync('dist-itch/index.html', readFileSync(new URL('./itch-loader.html', import.meta.url), 'utf8').replaceAll('__SITE__', site));
const out = 'samguk-td-global-itch.zip';
const z = spawnSync('python', ['scripts/zipdir.py', 'dist-itch', out], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
if (z.status !== 0) process.exit(z.status ?? 1);
console.log('loads:', site);
