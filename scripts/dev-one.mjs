// Local onestore edition: `node scripts/dev-one.mjs room` = its room server (wrangler dev on :8789, own local state),
// `node scripts/dev-one.mjs web` = the game (Vite on :5196 talking to it). The web edition keeps npm run dev / dev:room.
import { spawn } from 'node:child_process';

const what = process.argv[2] ?? 'web';
const win = process.platform === 'win32';
const run = (cmd, args, env = {}) => spawn(cmd, args, { stdio: 'inherit', shell: win, env: { ...process.env, ...env } }).on('exit', (c) => process.exit(c ?? 0));

if (what === 'room')
  run('npx', ['wrangler', 'dev', '--config', 'worker/wrangler.jsonc', '--port', '8789', '--ip', '127.0.0.1', '--persist-to', '.wrangler/state-one', '--define', win ? '__EDITION__:\\"onestore\\"' : '__EDITION__:"onestore"']);
else run('npx', ['vite', '--port', '5196', '--strictPort'], { EDITION: 'onestore', VITE_ROOM_URL: 'ws://127.0.0.1:8789' });
