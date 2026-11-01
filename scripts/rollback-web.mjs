// Puts the web edition back on a previous version: the room Worker (wrangler rollback) and the Pages site (Cloudflare
// API rollback), both from one command. The defaults are the build that was live before the 2026-11 web deploy:
// 3b3c99c-202610301625. The token comes from .cf_token.txt (gitignored) and is never printed.
//   node scripts/rollback-web.mjs [workerVersionId] [pagesDeploymentId]
// (A Worker rollback is refused by Cloudflare when a Durable Object migration came in between - the web deploy leaves
// the matchmaking migration out for that reason, see scripts/deploy-all.mjs configFor.)
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ACCOUNT = '8861674856cba7606e97446feb13ec36';
const WORKER = 'samguk-td-room';
const PAGES = 'samguk-td';
const [workerVersion = 'f4fc9af3-caf7-4189-a9b4-5f2b390635a2', pagesDeployment = 'b4f67ad0-4638-411d-800b-9e17ac0dc218'] = process.argv.slice(2);
const token = readFileSync(new URL('../.cf_token.txt', import.meta.url), 'utf8').trim();
const cfMjs = fileURLToPath(new URL('./cf.mjs', import.meta.url));
const binPath = `${fileURLToPath(new URL('../node_modules/.bin', import.meta.url))}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH ?? process.env.Path ?? ''}`;

console.log(`Worker ${WORKER} -> version ${workerVersion}`);
const w = spawnSync('node', [cfMjs, 'wrangler', 'rollback', workerVersion, '--name', WORKER, '--yes', '--message', 'rollback-web'], { stdio: 'inherit', env: { ...process.env, PATH: binPath, Path: binPath } });
if (w.status !== 0) {
  console.error('Worker rollback failed (the Pages site was left as it is).');
  process.exit(w.status ?? 1);
}
console.log(`Pages ${PAGES} -> deployment ${pagesDeployment}`);
const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/pages/projects/${PAGES}/deployments/${pagesDeployment}/rollback`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
const j = await r.json().catch(() => null);
console.log(r.ok && j?.success ? 'Pages rolled back.' : `Pages rollback failed: ${r.status} ${JSON.stringify(j?.errors ?? j)}`);
process.exit(r.ok && j?.success ? 0 : 1);
