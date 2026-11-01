// Runs a command with this repo's Cloudflare account: the API token comes from .cf_token.txt (gitignored) into
// the environment only, never onto the command line or into logs.  node scripts/cf.mjs <command> [args...]
import { spawnSync } from 'node:child_process';
import { cfAccount } from './cfaccount.mjs';

// CF_EDITION=global picks the global edition's own account (scripts/cfaccount.mjs)
const { account, token } = cfAccount(process.env.CF_EDITION ?? 'web');
const env = { ...process.env, CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account };
const [cmd, ...args] = process.argv.slice(2);
const r = spawnSync(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
