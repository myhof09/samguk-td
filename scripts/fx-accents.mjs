// pixelfx accents for the signature skill effects (scripts/fx-recipes.ts embeds them as sa-fx `image` layers, so they
// land in the same atlas as everything else): each one a pixelfx effect (tools/pixelfx, MIT) recolored with our
// palette, cropped to what it draws, scaled to fit the recipe's canvas and retimed to 24 fps so its brightest frame
// (the hit) sits on the recipe's impact frame. One strip PNG per accent (frames left to right).
//   node scripts/fx-accents.mjs     -> art/fx-accents/<key>.png + index.json
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadEffect, renderFrames } from '../tools/pixelfx/tools/lib/fxlib.mjs';
import { encodePNG } from '../tools/pixelfx/tools/lib/png.mjs';

const OUT = new URL('../art/fx-accents/', import.meta.url);
const FPS = 24;
const P = {
  green: ['#0a2a14', '#1f6a34', '#3fb05a', '#9ff0a8', '#f0fff0'],
  crimson: ['#2a0608', '#7a1018', '#d02a2a', '#ff8a6a', '#fff0e0'],
  fire: ['#3a0a04', '#9a2410', '#ff6a2a', '#ffc060', '#fff4d0'],
  gold: ['#3a2604', '#9a6a10', '#f0c040', '#fff0a0', '#ffffff'],
  silver: ['#1a2230', '#5a6a80', '#b8c8dc', '#eef4ff', '#ffffff'],
  sky: ['#0a1a3a', '#1f4a9a', '#4a9aff', '#bfe0ff', '#ffffff'],
  sea: ['#04203a', '#0a5a8a', '#2aa0d0', '#9ae8ff', '#f0ffff'],
  violet: ['#1a0a2a', '#4a1a7a', '#9a4ae0', '#d8a8ff', '#fff0ff'],
  poison: ['#0a200a', '#1f5a1a', '#4ab83a', '#b8f08a', '#f0fff0'],
  white: ['#30343c', '#7a808c', '#c8ccd4', '#f4f6fa', '#ffffff'],
  red: ['#2a0404', '#8a1010', '#e83030', '#ff9a8a', '#fff0f0'],
  wind: ['#0e2a30', '#3a7a86', '#9ad8e0', '#e8fbff', '#ffffff'],
  dusk: ['#2a2238', '#4a3e62', '#7a6a98', '#b0a0cc', '#e8e0f4'], // (bright enough: fit() drops near-black)
  dust: ['#4a3c2a', '#7a6a50', '#a8967a', '#d0c0a0', '#ece2cc'],
  prism: ['#3a0a5a', '#e0306a', '#ffb030', '#6af0a0', '#eaf6ff'], // 신화: dark violet -> rose -> gold -> jade -> white
};
// key: pixelfx id, palette, canvas px of the recipe it goes into, frames, impact frame there
export const ACCENTS = {
  guanyu: ['melee/spear-sweep', P.green, 96, 14, 3],
  lubu: ['melee/heavy-cleave', P.crimson, 96, 14, 3],
  xiangyu: ['impacts/ground-slam', P.crimson, 96, 14, 3],
  zhouyu: ['fire/fire-ring', P.fire, 96, 14, 2],
  zhugeliang: ['holy/feather-burst', P.white, 96, 16, 3],
  yisunsin: ['water/wave-crash', P.sea, 96, 14, 2],
  nobunaga: ['impacts/bullet-impact', P.fire, 96, 14, 1],
  kenshin: ['lightning/lightning-strike', P.sky, 96, 14, 2],
  caocao: ['holy/blessing', P.violet, 96, 18, 3],
  zhangfei: ['impacts/ground-slam', P.fire, 64, 12, 2],
  zhaoyun: ['melee/thrust', P.silver, 64, 12, 2],
  machao: ['melee/spear-sweep', P.silver, 64, 12, 1],
  sunce: ['impacts/crit-hit', P.red, 64, 12, 1],
  simayi: ['shadow/hex-sigil', P.violet, 64, 12, 2],
  luxun: ['fire/flame-pillar', P.fire, 64, 12, 2],
  jiangwei: ['melee/thrust', P.gold, 64, 12, 2],
  jiaxu: ['nature/poison-cloud', P.poison, 64, 16, 3],
  yiseonggye: ['melee/thrust', P.gold, 64, 12, 2],
  gwonyul: ['impacts/ground-slam', P.gold, 64, 12, 2],
  gwakjaeu: ['spawn/poof', P.red, 64, 12, 3],
  tadakatsu: ['melee/thrust', P.silver, 64, 12, 2],
  yukimura: ['melee/double-slash', P.red, 64, 12, 3],
  motonari: ['lightning/zap-hit', P.sky, 64, 12, 2],
  ieyasu: ['arcane/magic-circle-cast', P.gold, 64, 14, 3],
  liubei: ['holy/heal-aoe', P.green, 64, 16, 3],
  zhangliao: ['melee/double-slash', P.sky, 64, 12, 3],
  sunquan: ['holy/halo', P.gold, 64, 16, 3],
  shingen: ['nature/tornado', P.sea, 64, 14, 3],
  // 백귀야행 mini-bosses' skills (2026-11-14; scripts/fx-recipes.ts yk_<kind>)
  yk_kappa: ['water/geyser', P.sea, 64, 12, 2],
  yk_jangsan: ['shadow/dark-explosion', P.dusk, 64, 12, 2],
  yk_baize: ['holy/divine-shield', P.gold, 64, 14, 3],
  yk_tengu: ['nature/tornado', P.wind, 64, 12, 2],
  yk_kui: ['lightning/thunderclap', P.sky, 64, 12, 2],
  yk_kui_hit: ['status/stunned', P.sky, 48, 10, 2],
  // enemies' footsteps (src/game/scene.ts: a dust puff every few steps, bosses and some grunts)
  dust_step: ['spawn/poof', P.dust, 32, 10, 2],
  // 일기토 (2026-11-17): the champions' skills (src/game/scene.ts duelCast), a general's hit and knock-out, the win
  du_cleave: ['melee/heavy-cleave', P.crimson, 64, 12, 3],
  du_slam: ['impacts/ground-slam', P.dust, 64, 12, 2],
  du_charge: ['melee/thrust', P.red, 64, 12, 2],
  du_volley: ['projectiles/arrow', P.silver, 48, 10, 2],
  du_hex: ['status/cursed', P.violet, 64, 12, 2],
  du_hit: ['impacts/hit-spark', P.white, 32, 8, 1],
  du_ko: ['status/stunned', P.gold, 48, 10, 2],
  du_win: ['holy/sunburst', P.gold, 64, 14, 3],
  // 2026-11-19: 신화 (scripts/fx-recipes.ts my_<key>)
  my_merge: ['holy/resurrection', P.prism, 96, 18, 4],
  my_caocao: ['arcane/rune-circle', P.violet, 96, 16, 3],
  my_guanyu: ['holy/holy-pillar', P.green, 96, 14, 3],
  my_lubu: ['status/rage', P.crimson, 64, 12, 2],
  my_xiangyu: ['fire/flame-pillar', P.crimson, 96, 16, 3],
  my_nobunaga: ['impacts/hit-spark', P.fire, 64, 10, 1],
  my_cannon: ['explosions/small-explosion', P.fire, 48, 10, 1],
  my_cannon_hit: ['impacts/blunt-hit', P.fire, 48, 10, 1],
  my_dengai: ['arcane/blink-in', P.dust, 64, 12, 2],
  my_zhouyu: ['status/burning', P.fire, 48, 10, 2],
  my_lukang: ['holy/heal', P.green, 64, 14, 3],
  my_gwanggaeto: ['holy/sunburst', P.gold, 96, 16, 3],
  my_gwanggaeto_hit: ['impacts/hit-flash', P.gold, 48, 10, 1],
  my_stele: ['ui/level-up', P.gold, 64, 14, 3],
  // 2026-11-21: 광개토대왕릉비 (the stele's landing, its crumbling)
  my_stele_impact: ['impacts/heavy-landing', P.dust, 96, 16, 3],
  my_stele_crumble: ['explosions/dirt-explosion', P.dust, 64, 14, 2],
  // 2026-11-14: the new 조합 (scripts/fx-recipes.ts cb_<id>)
  cb_fancheng: ['melee/heavy-cleave', P.crimson, 64, 12, 3],
  cb_simashi: ['shadow/hex-sigil', P.violet, 64, 12, 2],
  cb_shouchan: ['holy/halo', P.gold, 64, 14, 3],
  cb_shuijing: ['holy/feather-burst', P.white, 64, 14, 3],
  cb_hanzhong: ['impacts/crit-hit', P.gold, 64, 12, 1],
  cb_jingzhou: ['holy/heal-aoe', P.green, 64, 14, 3],
  cb_yiling: ['fire/fire-ring', P.fire, 64, 14, 2],
  cb_jiujiang: ['melee/spear-sweep', P.red, 64, 12, 2],
  cb_zhushi: ['holy/divine-shield', P.sky, 64, 14, 3],
  cb_junfa: ['melee/heavy-cleave', P.gold, 64, 12, 3],
  cb_dongzhuo: ['fire/flame-pillar', P.fire, 64, 12, 2],
  cb_jingyi: ['melee/thrust', P.silver, 64, 12, 2],
  cb_liezhuan: ['impacts/crit-hit', P.red, 64, 12, 1],
  cb_samguk: ['melee/spear-sweep', P.gold, 64, 12, 2],
  cb_gyeokto: ['lightning/lightning-strike', P.sky, 64, 14, 2],
  cb_jingbi: ['holy/blessing', P.green, 64, 14, 3],
  cb_oda: ['impacts/bullet-impact', P.fire, 64, 12, 1],
  cb_hoiimou: ['lightning/zap-hit', P.sky, 64, 12, 2],
  cb_osaka: ['melee/double-slash', P.red, 64, 12, 3],
};

/** Resize RGBA (nearest) to fit within W x H, centred on a W x H canvas. */
function fit(src, sw, sh, W, H) {
  const k = Math.min(W / sw, H / sh, 1);
  const tw = Math.max(1, Math.round(sw * k)), th = Math.max(1, Math.round(sh * k));
  const out = new Uint8ClampedArray(W * H * 4), ox = Math.floor((W - tw) / 2), oy = Math.floor((H - th) / 2);
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const sx = Math.min(sw - 1, Math.floor(x / k)), sy = Math.min(sh - 1, Math.floor(y / k)), s = (sy * sw + sx) * 4, d = ((oy + y) * W + ox + x) * 4;
    // pixel art in either blend: hard alpha, and no near-black haze (it shows as a grey cloud in a normal-blend recipe)
    const lum = 0.299 * src[s] + 0.587 * src[s + 1] + 0.114 * src[s + 2];
    if (src[s + 3] < 96 || lum * (src[s + 3] / 255) < 34) continue;
    out[d] = src[s]; out[d + 1] = src[s + 1]; out[d + 2] = src[s + 2]; out[d + 3] = 255;
  }
  return out;
}

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (!f.startsWith('glyph_')) rmSync(new URL(f, OUT)); // (glyph_*: scripts/fx-glyphs.py)
const index = {};
for (const [key, [id, palette, N, F, imp]] of Object.entries(ACCENTS)) {
  const fx = await loadEffect(id);
  const r = renderFrames(fx, { options: { palette, seed: 7 }, fps: 30, actor: false });
  // the union box of every frame, and the brightest frame (the hit)
  let x0 = r.w, y0 = r.h, x1 = -1, y1 = -1, best = 0, bestE = -1;
  r.frames.forEach((f, i) => {
    let e = 0;
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const a = f.clear[(y * r.w + x) * 4 + 3];
      if (!a) continue;
      e += a;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (e > bestE) (bestE = e), (best = i);
  });
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1, S = Math.round(N * 0.9);
  const strip = new Uint8ClampedArray(N * F * N * 4);
  for (let i = 0; i < F; i++) {
    const t = best / 30 + (i - imp) / FPS; // recipe frame i shows the pixelfx frame at this time
    const fi = Math.round(t * 30);
    if (fi < 0 || fi >= r.frames.length) continue;
    const src = r.frames[fi].clear, crop = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) crop.set(src.subarray(((y0 + y) * r.w + x0) * 4, ((y0 + y) * r.w + x0 + cw) * 4), y * cw * 4);
    const f = fit(crop, cw, ch, S, S);
    const off = Math.floor((N - S) / 2);
    for (let y = 0; y < S; y++) strip.set(f.subarray(y * S * 4, (y + 1) * S * 4), ((off + y) * N * F + i * N + off) * 4);
  }
  writeFileSync(new URL(`${key}.png`, OUT), encodePNG(N * F, N, strip));
  index[key] = { id, size: N, frames: F, impact: imp };
  console.log(`${key}: ${id} -> ${N}px x ${F} (hit at ${imp}, pixelfx frame ${best})`);
}
writeFileSync(new URL('index.json', OUT), JSON.stringify(index, null, 1) + '\n');
