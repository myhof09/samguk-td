// The global edition (web + language menu) into dist-global: node scripts/build-global.mjs. Not deployed yet.
import { spawnSync } from 'node:child_process';

const r = spawnSync('npx', ['vite', 'build'], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, EDITION: 'global', BUILD_ID: process.env.BUILD_ID ?? 'global-dev' } });
process.exit(r.status ?? 1);
