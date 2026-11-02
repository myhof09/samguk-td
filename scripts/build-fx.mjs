// Skill VFX sheets: render every recipe of art/fx-recipes/ (sa-fx@1) with sprite-aligner's renderer in headless
// Chromium, trim each frame to its pixels, pack them into atlas pages and save them as lossless WebP.
//   npx tsx scripts/fx-recipes.ts && node scripts/build-fx.mjs
// Needs: sprite-aligner next to this repo (../_tools/sprite-aligner/js/safx.js), Playwright (../_tools/pw), Pillow
// (PY=... or the autobattle venv). Out: art/fx/fx<N>.webp + fx<N>.json (Phaser JSON hash) + sheets.json (per effect:
// page, frames, durations, impactFrame / impactMs, blend, how the game places it).
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const TOOLS = new URL('../_tools/', ROOT);
const SAFX = readFileSync(new URL('sprite-aligner/js/safx.js', TOOLS), 'utf8');
const { chromium } = createRequire(new URL('pw/package.json', TOOLS))('playwright');
const PY = process.env.PY ?? 'D:/ai-game/autobattle/tools/.venv/Scripts/python.exe';
const SRC = new URL('art/fx-recipes/', ROOT);
const OUT = new URL('art/fx/', ROOT);
const PAGE = 2048;

const index = JSON.parse(readFileSync(new URL('index.json', SRC), 'utf8'));
const recipes = index.map((e) => ({ ...e, recipe: JSON.parse(readFileSync(new URL(e.file, SRC), 'utf8')) }));
// `accent:<key>` image layers (the signature effects' pixelfx accents and glyphs, art/fx-accents): the picture itself
const ACC = new URL('art/fx-accents/', ROOT);
for (const e of recipes)
  for (const L of e.recipe.layers)
    if (L.type === 'image' && typeof L.src === 'string' && L.src.startsWith('accent:'))
      L.src = `data:image/png;base64,${readFileSync(new URL(`${L.src.slice(7)}.png`, ACC)).toString('base64')}`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.addScriptTag({ content: SAFX });
const packed = await page.evaluate(async ({ recipes, PAGE }) => {
  // render + trim (pictures first: image layers draw nothing until loaded)
  for (const e of recipes) await SAFX.preload(e.recipe);
  const items = [];
  for (const e of recipes) {
    const r = SAFX.render(e.recipe);
    r.frames.forEach((c, i) => {
      const N = c.width, d = c.getContext('2d').getImageData(0, 0, N, N).data;
      let x0 = N, y0 = N, x1 = -1, y1 = -1;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (d[(y * N + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < 0) { x0 = y0 = 0; x1 = y1 = 0; }   // empty frame: one transparent pixel
      items.push({ key: e.key, i, c, N, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    });
    e.out = { frames: r.frames.length, durations: r.durations.map((d) => Math.round(d)), impactFrame: r.game.impactFrame, blend: r.game.blend, size: r.N, loop: r.loop, ...(e.recipe.hitStop ? { hitStop: e.recipe.hitStop } : {}) };
  }
  // shelf packing, tallest first, 1 px gap
  const order = items.slice().sort((a, b) => b.h - a.h || b.w - a.w);
  const pages = [];
  let pg = null, sx = 0, sy = 0, sh = 0;
  const newPage = () => { pg = { frames: [] }; pages.push(pg); sx = 0; sy = 0; sh = 0; };
  newPage();
  for (const it of order) {
    if (sx + it.w > PAGE) { sx = 0; sy += sh + 1; sh = 0; }
    if (sy + it.h > PAGE) newPage();
    it.page = pages.length - 1; it.px = sx; it.py = sy;
    pg.frames.push(it);
    sx += it.w + 1; sh = Math.max(sh, it.h);
  }
  const out = pages.map((p) => {
    const W = Math.max(...p.frames.map((f) => f.px + f.w)), H = Math.max(...p.frames.map((f) => f.py + f.h));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const frames = {};
    for (const f of p.frames) {
      g.drawImage(f.c, f.x, f.y, f.w, f.h, f.px, f.py, f.w, f.h);
      frames[`${f.key}_${f.i}`] = { frame: { x: f.px, y: f.py, w: f.w, h: f.h }, rotated: false, trimmed: true,
        spriteSourceSize: { x: f.x, y: f.y, w: f.w, h: f.h }, sourceSize: { w: f.N, h: f.N } };
    }
    return { png: c.toDataURL('image/png'), frames, w: W, h: H };
  });
  const pageOf = {};
  for (const it of items) pageOf[it.key] = it.page;   // one effect may span pages: the game looks frames up by name
  return { pages: out, meta: recipes.map((e) => ({ key: e.key, ...e.out })), pageOf };
}, { recipes, PAGE });
await browser.close();

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) rmSync(new URL(f, OUT));
const tmp = [];
packed.pages.forEach((p, n) => {
  const png = new URL(`fx${n}.png`, OUT);
  writeFileSync(png, Buffer.from(p.png.split(',')[1], 'base64'));
  tmp.push(png);
  writeFileSync(new URL(`fx${n}.json`, OUT), JSON.stringify({ frames: p.frames, meta: { image: `fx${n}.webp`, size: { w: p.w, h: p.h }, scale: '1' } }));
});
// lossless WebP (exact pixels, alpha kept)
execFileSync(PY, ['-c', `
import sys
from PIL import Image
for p in sys.argv[1:]:
    Image.open(p).save(p[:-4] + '.webp', 'WEBP', lossless=True, quality=100, method=6, exact=True)
`, ...tmp.map((u) => decodeURIComponent(u.pathname.replace(/^\/(\w:)/, '$1')))]);
for (const u of tmp) rmSync(u);

const byKey = Object.fromEntries(index.map((e) => [e.key, e]));
const sheets = {
  pages: packed.pages.length,
  fx: Object.fromEntries(packed.meta.map((m) => {
    const ms = m.durations.slice(0, m.impactFrame).reduce((a, b) => a + b, 0);
    return [m.key, { frames: m.frames, durations: m.durations, impactFrame: m.impactFrame, impactMs: ms, blend: m.blend, size: m.size, loop: m.loop, use: byKey[m.key].use, reach: byKey[m.key].reach, anchor: byKey[m.key].anchor ?? 'body', pivot: byKey[m.key].pivot ?? 0.5, ...(m.hitStop ? { hitStop: m.hitStop } : {}) }];
  })),
};
writeFileSync(new URL('sheets.json', OUT), JSON.stringify(sheets));
let total = 0;
for (const f of readdirSync(OUT)) total += statSync(new URL(f, OUT)).size;
console.log(`${packed.meta.length} effects, ${packed.pages.length} page(s): ${readdirSync(OUT).map((f) => `${f} ${(statSync(new URL(f, OUT)).size / 1024).toFixed(0)}K`).join(', ')} = ${(total / 1024).toFixed(0)} KB`);
