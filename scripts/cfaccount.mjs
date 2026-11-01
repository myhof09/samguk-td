// Which Cloudflare account an edition lives on. web + onestore: the original account (.cf_token.txt). global: ITS OWN account
// (2026-11-01: the global servers move to another Cloudflare account): the account id in .cf_account_global.txt and the
// API token in .cf_token_global.txt (both gitignored, never printed). Until those two files exist, a global deploy stops.
import { existsSync, readFileSync } from 'node:fs';

const OLD = '8861674856cba7606e97446feb13ec36';
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').trim();

export function cfAccount(edition) {
  if (edition !== 'global') return { account: OLD, token: read('.cf_token.txt') };
  for (const f of ['.cf_account_global.txt', '.cf_token_global.txt'])
    if (!existsSync(new URL(`../${f}`, import.meta.url))) {
      console.error(`The global edition has its own Cloudflare account: create ${f} first (see docs/i18n.md "The global site").`);
      process.exit(3);
    }
  return { account: read('.cf_account_global.txt'), token: read('.cf_token_global.txt') };
}
