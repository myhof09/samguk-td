// Runs a command with this repo's Cloudflare account: the API token comes from .cf_token.txt (gitignored) into
// the environment only, never onto the command line or into logs.  node scripts/cf.mjs <command> [args...]
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const token = readFileSync(new URL('../.cf_token.txt', import.meta.url), 'utf8').trim();
const env = { ...process.env, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: '8861674856cba7606e97446feb13ec36' };
const [cmd, ...args] = process.argv.slice(2);
const r = spawnSync(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
