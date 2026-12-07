// The floating damage numbers' font, made once at runtime: the glyphs the numbers use (src/game/fmt.ts fmtDmg, every
// language) drawn white with the black outline the canvas text had (bold Courier, Phaser's default), as a bitmap font.
// A canvas Text measures its glyphs, redraws its canvas and uploads a new texture on every creation and every change;
// late in a game that was a big share of each frame. A BitmapText is quads over one texture; the color is a tint.
import Phaser from 'phaser';

export const DMG_FONT = 'dmgnum';
const BASE = 48; // glyph px (shown at 12-16 px: sharp when the camera zooms in)
const STROKE = BASE / 4; // the text's 3 px outline at 12 px
const CHARS = '0123456789.,!+-KMBTQ만억조경万亿億兆京';
const FONT = `bold ${BASE}px Courier`;

/** Every char of `s` is in the font (else the caller falls back to a canvas Text). */
export const dmgFontHas = (s: string) => [...s].every((c) => CHARS.includes(c));

export function makeDmgFont(scene: Phaser.Scene) {
  if (scene.cache.bitmapFont.exists(DMG_FONT)) return;
  const pad = Math.ceil(STROKE / 2) + 2;
  const probe = document.createElement('canvas').getContext('2d')!;
  probe.font = FONT;
  const glyphs = [...CHARS].map((c) => ({ c, adv: Math.ceil(probe.measureText(c).width) }));
  const h = Math.ceil(BASE * 1.2) + 2 * pad;
  const W = glyphs.reduce((a, g) => a + g.adv + 2 * pad, 0);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.font = FONT;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.lineWidth = STROKE;
  ctx.strokeStyle = '#000';
  ctx.fillStyle = '#fff';
  const chars: Record<number, unknown> = {};
  let x = 0;
  for (const g of glyphs) {
    const w = g.adv + 2 * pad;
    ctx.strokeText(g.c, x + pad, h / 2);
    ctx.fillText(g.c, x + pad, h / 2);
    chars[g.c.charCodeAt(0)] = {
      x, y: 0, width: w, height: h, centerX: Math.floor(w / 2), centerY: Math.floor(h / 2),
      xOffset: -pad, yOffset: 0, xAdvance: g.adv, data: {}, kerning: {},
      u0: x / W, v0: 0, u1: (x + w) / W, v1: 1,
    };
    x += w;
  }
  scene.textures.addCanvas(DMG_FONT, canvas);
  scene.cache.bitmapFont.add(DMG_FONT, { data: { font: DMG_FONT, size: BASE, lineHeight: h, chars }, texture: DMG_FONT, frame: null });
}

/** A damage number: `size` px like the canvas text's font size, tinted `color` (#rrggbb). */
export function dmgText(scene: Phaser.Scene, x: number, y: number, text: string, size: number, color: string) {
  makeDmgFont(scene);
  return scene.add
    .bitmapText(x, y, DMG_FONT, text, size)
    .setOrigin(0.5)
    .setTint(parseInt(color.slice(1), 16));
}
