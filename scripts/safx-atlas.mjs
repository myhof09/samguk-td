// sa-fx recipes (art/fx-aug/<name>.safx.json) -> pixelfx-style atlases (art/fx-pixelfx/<name>/<name>.png + .json), so the
// game's pixelfx loader (src/game/pixelfx.ts) and src/game/aug-fx.ts SPOT can draw them like any pixelfx sheet.
// Renders with Sprite Aligner's headless CLI (D:/ai-game/_tools/sprite-aligner/tools/cli.mjs fx; Playwright from _tools/pw).
//   node scripts/safx-atlas.mjs aug-crust aug-iceblock aug-weak aug-jolt
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CLI = 'D:/ai-game/_tools/sprite-aligner/tools/cli.mjs';
for (const name of process.argv.slice(2)) {
  const tmp = mkdtempSync(join(tmpdir(), 'safx-'));
  const r = spawnSync('node', [CLI, 'fx', `art/fx-aug/${name}.safx.json`, '--out', tmp], { encoding: 'utf8', env: { ...process.env, PLAYWRIGHT_DIR: 'D:/ai-game/_tools/pw/node_modules/playwright' } });
  if (r.status !== 0) throw new Error(`${name}: ${r.stderr || r.stdout}`);
  const m = JSON.parse(readFileSync(join(tmp, `${name}.json`), 'utf8'));
  const out = `art/fx-pixelfx/${name}`;
  mkdirSync(out, { recursive: true });
  copyFileSync(join(tmp, m.image), join(out, `${name}.png`));
  const frames = Array.from({ length: m.frameCount }, (_, i) => {
    const fr = { x: (i % m.columns) * m.frameWidth, y: Math.floor(i / m.columns) * m.frameHeight, w: m.frameWidth, h: m.frameHeight };
    return { filename: `${name} ${i}`, frame: fr, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: fr.w, h: fr.h }, sourceSize: { w: fr.w, h: fr.h }, duration: m.durations[i] };
  });
  const meta = {
    app: 'sprite-aligner sa-fx@1 (scripts/safx-atlas.mjs)', version: '1', image: `${name}.png`, format: 'RGBA8888',
    size: { w: m.columns * m.frameWidth, h: m.rows * m.frameHeight }, scale: '1',
    frameTags: [{ name, from: 0, to: m.frameCount - 1, direction: 'forward' }],
    pixelfx: { id: `safx/${name}`, name, fps: m.fps, loop: m.loop, frames: m.frameCount, frameSize: [m.frameWidth, m.frameHeight], pivot: [m.pivot.x, m.pivot.y], columns: m.columns },
    play: { impactFrame: m.impactFrame, impactMs: m.impactMs, blend: m.blend === 'normal' ? 'normal' : 'add' },
  };
  writeFileSync(join(out, `${name}.json`), JSON.stringify({ frames, meta }, null, 1));
  rmSync(tmp, { recursive: true, force: true });
  console.log(`${name}: ${m.frameCount} frames ${m.frameWidth}px ${meta.play.blend} -> ${out}`);
}
