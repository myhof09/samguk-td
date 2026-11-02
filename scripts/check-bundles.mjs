// The onestore and global builds must carry no 롤캐 (lolcast.kr) login: no Firebase SDK, no login code, no 롤캐 text,
// no call to its servers. Scans a built dist folder; scripts/deploy-all.mjs runs it after each of those builds and stops
// the deploy on a hit.
//   node scripts/check-bundles.mjs [dist-one] [dist-global]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** What must not be in those bundles (the web edition keeps them). */
export const FORBIDDEN = [/lolcast/i, /firebase/i, /롤캐/, /identitytoolkit\.googleapis/i, /securetoken\.googleapis/i, /signInWithPopup/, /GoogleAuthProvider/];

/** Every forbidden hit in a dist folder's text files: [file, pattern, a bit of context]. */
export function scanBundle(dir) {
  const hits = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(js|mjs|html|json|css|txt|webmanifest)$/.test(name)) {
        const text = readFileSync(p, 'utf8');
        for (const re of FORBIDDEN) {
          const m = re.exec(text);
          if (m) hits.push([p, String(re), text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ')]);
        }
        if (/lolcast/i.test(name)) hits.push([p, 'file name', name]);
      }
    }
  };
  walk(dir);
  return hits;
}

if (process.argv[1] && process.argv[1].endsWith('check-bundles.mjs')) {
  const dirs = process.argv.slice(2).length ? process.argv.slice(2) : ['dist-one', 'dist-global'];
  let bad = 0;
  for (const dir of dirs) {
    const hits = scanBundle(dir);
    for (const [file, what, ctx] of hits) console.error(`${file}: ${what}: …${ctx}…`);
    console.log(`${dir}: ${hits.length ? `${hits.length} 롤캐 / Firebase hit(s)` : 'clean (no 롤캐 / Firebase)'}`);
    bad += hits.length;
  }
  process.exit(bad ? 1 : 0);
}
