// The PLiCy (plicy.net) upload of the GLOBAL edition: node scripts/build-plicy.mjs  ->  samguk-td-global-plicy.zip
// A THIN LOADER like the itch.io one (scripts/plicy-loader.html, a full-screen iframe on the live global site, index.html at the
// zip root), in Japanese, opening the game with ?lang=ja: Japanese by default, a language chosen in 設定 still wins (src/i18n).
//   SITE=https://other.example node scripts/build-plicy.mjs     (default: the global site)
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const site = (process.env.SITE ?? 'https://samguk-td-global.pages.dev').replace(/\/$/, '');
rmSync('dist-plicy', { recursive: true, force: true });
mkdirSync('dist-plicy', { recursive: true });
writeFileSync('dist-plicy/index.html', readFileSync(new URL('./plicy-loader.html', import.meta.url), 'utf8').replaceAll('__SITE__', site));
const out = process.env.OUT ?? 'samguk-td-global-plicy.zip';
const z = spawnSync('python', ['scripts/zipdir.py', 'dist-plicy', out], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
if (z.status !== 0) process.exit(z.status ?? 1);
console.log('loads:', site);
