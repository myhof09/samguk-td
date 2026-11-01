// Puts the global edition back on its previous version: the room Worker (wrangler rollback: the version before the
// current one, or the version id you pass) and the Pages site (the production deployment before the current one, or
// the deployment id you pass), both from one command. The account / token come from .cf_account_global.txt / .cf_token_global.txt (gitignored), never printed.
//   node scripts/rollback-global.mjs [workerVersionId] [pagesDeploymentId]
//   node scripts/rollback-global.mjs --list      the recent Pages deployments (id, time, commit) to pick from
// (The global Worker has no matchmaking migration, like the web one - see scripts/deploy-all.mjs configFor - so a
// Worker rollback is not blocked by a Durable Object migration.)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { cfAccount } from './cfaccount.mjs';

const { account: ACCOUNT, token } = cfAccount('global'); // (its own Cloudflare account)
const WORKER = 'samguk-td-global-room';
const PAGES = 'samguk-td-global';
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const cfMjs = fileURLToPath(new URL('./cf.mjs', import.meta.url));
const binPath = `${fileURLToPath(new URL('../node_modules/.bin', import.meta.url))}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH ?? process.env.Path ?? ''}`;
const api = async (path, init = {}) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  return { ok: r.ok, status: r.status, body: await r.json().catch(() => null) };
};

const dep = await api(`/pages/projects/${PAGES}/deployments?env=production`);
const deployments = (dep.body?.result ?? []).filter((d) => d.latest_stage?.status === 'success');
if (process.argv.includes('--list')) {
  for (const d of deployments.slice(0, 10)) console.log(d.id, d.created_on, d.deployment_trigger?.metadata?.commit_hash?.slice(0, 7) ?? '');
  process.exit(0);
}
const [workerVersion, pagesDeployment = deployments[1]?.id] = args;
if (!pagesDeployment) {
  console.error('No earlier Pages deployment to go back to (pass an id, or --list).');
  process.exit(1);
}
console.log(`Worker ${WORKER} -> ${workerVersion ?? 'the previous version'}`);
const w = spawnSync('node', [cfMjs, 'wrangler', 'rollback', ...(workerVersion ? [workerVersion] : []), '--name', WORKER, '--yes', '--message', 'rollback-global'], { stdio: 'inherit', env: { ...process.env, PATH: binPath, Path: binPath, CF_EDITION: 'global' } });
if (w.status !== 0) {
  console.error('Worker rollback failed (the Pages site was left as it is).');
  process.exit(w.status ?? 1);
}
console.log(`Pages ${PAGES} -> deployment ${pagesDeployment}`);
const r = await api(`/pages/projects/${PAGES}/deployments/${pagesDeployment}/rollback`, { method: 'POST' });
console.log(r.ok && r.body?.success ? 'Pages rolled back.' : `Pages rollback failed: ${r.status} ${JSON.stringify(r.body?.errors ?? r.body)}`);
process.exit(r.ok && r.body?.success ? 0 : 1);
