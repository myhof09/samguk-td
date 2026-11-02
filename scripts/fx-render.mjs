// pixelfx effect -> game sheet: renders tools/pixelfx (vendored, see tools/pixelfx/VERSION) with its own
// tools/render.mjs --sheet, then copies the transparent PNG + Aseprite-style JSON into art/fx-pixelfx/<name>/.
// The JSON gets meta.play = { impactFrame, impactMs, blend } for the game (src/game/pixelfx.ts), the Unity importer
// (tools/pixelfx-unity) and sprite-aligner:
//   impact: the act's first hit when the effect has one, else the brightest frame (0 for loops);
//   blend: 'add' for light effects, 'normal' for dark / opaque ones (shadow, smoke, critters, UI...).
//   npm run fx:render <category/name>... [--opts JSON] [--seed N] [--fps N]

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PFX = 'tools/pixelfx';
const OUT = 'art/fx-pixelfx';
const NORMAL_CATS = new Set(['shadow', 'critters', 'ui', 'pickups', 'transitions', 'weather', 'nature']);

const args = process.argv.slice(2);
const ids = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const flags = Object.fromEntries(args.flatMap((a, i) => (a.startsWith('--') ? [[a.slice(2), args[i + 1]]] : [])));
if (!ids.length || ids.some((id) => !/^[\w-]+\/[\w-]+$/.test(id))) {
  console.error('usage: npm run fx:render <category/name>... [--opts JSON] [--seed N] [--fps N]');
  process.exit(1);
}

const { loadEffect, renderFrames } = await import(`../${PFX}/tools/lib/fxlib.mjs`);
const { actTiming } = await import(`../${PFX}/src/core/index.js`);

/** Impact frame and blend from the rendered frames (the same options as the sheet). */
function play(fx, r) {
  const n = r.frames.length;
  const dur = Math.round(1000 / r.fps);
  let lum = 0, cover = 0, best = 0, bestE = -1;
  r.frames.forEach((f, i) => {
    let e = 0;
    for (let p = 0; p < f.clear.length; p += 4) {
      const a = f.clear[p + 3] / 255;
      if (!a) continue;
      const l = (0.299 * f.clear[p] + 0.587 * f.clear[p + 1] + 0.114 * f.clear[p + 2]) / 255;
      e += a * l;
      lum += a * l;
      cover += a;
    }
    if (e > bestE) (bestE = e), (best = i);
  });
  const act = fx.mod.act ? actTiming(fx.mod) : null;
  const hit = act?.hits?.[0];
  const impactFrame = hit ? Math.min(n - 1, Math.max(0, Math.round(hit.t * r.fps))) : fx.meta.loop ? 0 : best;
  const blend = NORMAL_CATS.has(fx.id.split('/')[0]) || (cover && lum / cover < 0.45) ? 'normal' : 'add';
  return { impactFrame, impactMs: impactFrame * dur, blend, ...(hit ? { freezeMs: Math.round(hit.freeze * 1000) } : {}) };
}

const tmp = mkdtempSync(join(tmpdir(), 'pixelfx-'));
let failed = 0;
for (const id of ids) {
  const pass = ['opts', 'seed', 'fps'].flatMap((k) => (flags[k] !== undefined ? [`--${k}`, flags[k]] : []));
  const res = spawnSync(process.execPath, [`${PFX}/tools/render.mjs`, id, '--sheet', '--out', tmp, ...pass], { stdio: 'inherit' });
  if (res.status !== 0) {
    failed++;
    continue;
  }
  const name = id.split('/')[1];
  const dir = join(OUT, name);
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(tmp, id, `${name}.png`), join(dir, `${name}.png`));
  const json = JSON.parse(readFileSync(join(tmp, id, `${name}.json`), 'utf8'));
  const fx = await loadEffect(id);
  const r = renderFrames(fx, {
    fps: flags.fps ? +flags.fps : undefined,
    seed: flags.seed ? +flags.seed : undefined,
    options: flags.opts ? JSON.parse(flags.opts) : undefined,
  });
  json.meta.play = play(fx, r);
  writeFileSync(join(dir, `${name}.json`), JSON.stringify(json, null, 1));
  console.log(`${id} -> ${dir}/${name}.png + .json  (impact frame ${json.meta.play.impactFrame}, ${json.meta.play.blend})`);
}
rmSync(tmp, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
