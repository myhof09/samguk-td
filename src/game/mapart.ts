// Map art v5: one pixel-art scene. The ground is painted once at load from small procedural
// pixel tiles and pixel-drawn trees, then every pixel is snapped to ONE shared palette (~34
// colors) so the whole map has the same pixel size and color language as the unit sprites.
// Props (castle, tents, gates, braziers, dock, banners, flames) come from the WebP atlas and are
// snapped to the same palette. Light comes from the top-left: every shadow falls bottom-right.
// Rendering only: reads GEO for the layout and the sim state for castle HP / faction.

import Phaser from 'phaser';
import { LOOK } from '../../config/balance';
import { cellNextToRoad, cellPos, GEO } from '../sim';

const URLS = import.meta.glob('../../art/map/atlas.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const ATLAS = 'mapart';
const ATLAS_Q = 'mapart_pal'; // atlas snapped to the shared palette
const GROUND = 'mapground';
const CASTLE = 'mapcastle'; // pixel gate tower, frames castle_0..2 (intact / damaged / burning)
const CASTLE_W = 176;
const CASTLE_H = 128;
const SHIMMER = ['mapwater0', 'mapwater1'];
export const PX_OVAL = 'pxoval'; // hard-edged oval for unit bases and shadows
const atlasUrl = (ext: string) => Object.entries(URLS).find(([p]) => p.endsWith(ext))?.[1];

// ------------------------------------------------------------------ the shared palette
const HEX = [
  '1e1a16', '3a2e24', '5a3f28', '7a5a3a', '9c7a52', 'c9a86a', 'e2cf98', // outline, browns, dirt, sand
  '8c6a30', 'a37d3a', 'b9934a', 'd0ac5c', // autumn grass
  'a95420', 'd0782a', 'eaa646', // autumn leaves
  '2a4a24', '3f6e2e', '5a8f3a', '7fb24e', 'a8d06a', // green grass / leaves
  '4f4d49', '74726c', '9a978f', 'c8c4ba', // stone
  '1f4f8c', '2f6fb0', '4f9bd0', '8fd0e0', 'eef5f0', // water, foam / white
  '8a2a22', 'c4452f', 'e8c050', // red, gold
  '7a5aa8', 'b39ddb', // purple (center platforms)
  '3a3f52', // slate (roofs)
];
const PAL = HEX.map((h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]);
const C = Object.fromEntries(HEX.map((h) => [h, `#${h}`])) as Record<string, string>;

const nearestCache = new Map<number, number>();
function nearest(r: number, g: number, b: number): number {
  const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
  const hit = nearestCache.get(key);
  if (hit !== undefined) return hit;
  let best = 0;
  let bd = Infinity;
  for (let i = 0; i < PAL.length; i++) {
    const [pr, pg, pb] = PAL[i];
    // weighted distance (green matters most)
    const d = (pr - r) * (pr - r) * 2 + (pg - g) * (pg - g) * 4 + (pb - b) * (pb - b) * 3;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  nearestCache.set(key, best);
  return best;
}

/** Snap every pixel to the shared palette; pixels with low alpha become transparent. */
function snapToPalette(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 110) {
      d[i + 3] = 0;
      continue;
    }
    const p = PAL[nearest(d[i], d[i + 1], d[i + 2])];
    d[i] = p[0];
    d[i + 1] = p[1];
    d[i + 2] = p[2];
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}

// ------------------------------------------------------------------ noise helpers
function hash(x: number, y: number, s = 0): number {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Periodic value noise in [0,1): `period` px, lattice every `cell` px. */
function vnoise(x: number, y: number, period: number, cell: number, s = 0): number {
  const n = period / cell;
  const gx = x / cell;
  const gy = y / cell;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const h = (i: number, j: number) => hash(((i % n) + n) % n, ((j % n) + n) % n, s);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * sx;
  const b = h(x0, y0 + 1) + (h(x0 + 1, y0 + 1) - h(x0, y0 + 1)) * sx;
  return a + (b - a) * sy;
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)];

/** A pixel tile: fn(x, y) returns a palette hex (or null for transparent). */
function pixelTile(w: number, h: number, fn: (x: number, y: number) => string | null): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const col = fn(x, y);
      if (!col) continue;
      const i = (y * w + x) * 4;
      img.data[i] = parseInt(col.slice(0, 2), 16);
      img.data[i + 1] = parseInt(col.slice(2, 4), 16);
      img.data[i + 2] = parseInt(col.slice(4, 6), 16);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// grass: flat base, soft clumps of a darker and a lighter shade, tiny 2-pixel tufts
function grassTile(shades: [string, string, string, string], flat: boolean, seed: number) {
  const [deep, dark, base, light] = shades;
  return pixelTile(96, 96, (x, y) => {
    if (hash(x, y, seed) < 0.008) return light;
    if (hash(x, y - 1, seed) < 0.008) return deep;
    // soft half-tone patches (checker dither) instead of solid blobs, so repeats do not show
    const n = vnoise(x, y, 96, 24, seed) * 0.7 + vnoise(x, y, 96, 8, seed + 50) * 0.3;
    const checker = (x + y) % 2 === 0;
    if (flat) return n < 0.3 && checker ? dark : base;
    if (n < 0.33 && checker) return dark;
    if (n > 0.72 && x % 2 === 0 && y % 2 === 0) return light;
    return base;
  });
}
const roadTile = (base: string, dark: string, seed: number) =>
  pixelTile(64, 64, (x, y) => {
    const h = hash(x, y, seed);
    if (h < 0.006) return '9a978f'; // pebble
    if (hash(x, y - 1, seed) < 0.006) return '4f4d49';
    const n = vnoise(x, y, 64, 8, seed);
    return n < 0.3 && h < 0.45 ? dark : base;
  });
const stoneTile = () =>
  pixelTile(48, 48, (x, y) => {
    const row = Math.floor(y / 8);
    const bx = Math.floor((x + (row % 2) * 6) / 12);
    if (y % 8 === 7 || (x + (row % 2) * 6) % 12 === 11) return '4f4d49'; // mortar
    if (y % 8 === 0) return '9a978f'; // lit top edge of each block
    return hash(bx, row, 7) < 0.85 ? '74726c' : '9a978f';
  });
const plankTile = () =>
  pixelTile(32, 32, (x, y) => {
    if (y % 6 === 5) return '3a2e24';
    if ((x + Math.floor(y / 6) * 11) % 32 === 0) return '3a2e24';
    if (y % 6 === 0) return '9c7a52';
    return hash(x >> 2, Math.floor(y / 6), 3) < 0.4 ? '5a3f28' : '7a5a3a';
  });
const waterTile = () =>
  pixelTile(64, 64, (x, y) => {
    if (y % 4 === 0 && hash(x >> 2, y, 12) < 0.05) return '4f9bd0'; // little wave marks
    const n = vnoise(x, y, 64, 32, 11);
    return n < 0.35 && (x + y) % 2 === 0 ? '1f4f8c' : '2f6fb0';
  });
const sandTile = () => pixelTile(32, 32, (x, y) => (hash(x, y, 5) < 0.12 ? 'c9a86a' : 'e2cf98'));
const matTile = () => pixelTile(8, 8, (x, y) => ((Math.floor(x / 2) + Math.floor(y / 2)) % 2 === 0 ? 'c9a86a' : '9c7a52'));

const AUTUMN = { grass: ['8c6a30', 'a37d3a', 'b9934a', 'd0ac5c'] as [string, string, string, string], leaf: ['a95420', 'd0782a', 'eaa646'], outline: '3a2e24' };
const GREEN = { grass: ['2a4a24', '3f6e2e', '5a8f3a', '7fb24e'] as [string, string, string, string], leaf: ['2a4a24', '3f6e2e', '7fb24e'], outline: '1e1a16' };

/**
 * The castle: a gate tower in the style of a Korean/Chinese city gate (stone podium with an
 * arched gate and a red door, stairs on both sides, a two-storey pavilion with red pillars,
 * dancheong bands and two dark tiled roofs with upturned eaves). Stops at the stairs: no city
 * wall to the sides. Light from the top-left. state 1 = cracks and missing tiles, 2 = scorched.
 */
function drawCastle(g: CanvasRenderingContext2D, ox: number, state: number) {
  const R = (x: number, y: number, w: number, h: number, col: string) => {
    g.fillStyle = C[col];
    g.fillRect(ox + Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const P = (x: number, y: number, col: string) => R(x, y, 1, 1, col);
  const W = CASTLE_W;
  const cx = W / 2;
  const groundY = 124;

  // ---- stairs on both sides (8 steps down and outwards), side wall under the steps
  for (const dir of [-1, 1]) {
    const inner = cx + dir * 50; // podium edge
    for (let i = 0; i < 8; i++) {
      const topY = 72 + i * 6.5;
      const x0 = dir < 0 ? inner - (i + 1) * 5 : inner + i * 5;
      // side wall below this step
      R(x0, topY + 3, 5, groundY - topY - 3, dir < 0 ? '9a978f' : '74726c');
      R(x0, topY, 5, 3, 'c8c4ba'); // tread (lit)
      R(x0, topY + 3, 5, 1, '4f4d49'); // riser shadow line
    }
    // stone balustrade along the outer edge of the stair
    for (let i = 0; i < 8; i++) {
      const x = dir < 0 ? inner - (i + 1) * 5 : inner + i * 5 + 4;
      R(x, 68 + i * 6.5, 1, 4, '4f4d49');
    }
    R(dir < 0 ? inner - 40 : inner + 39, groundY - 1, 1, 1, '1e1a16');
  }

  // ---- podium: stone blocks, light top-left, arched gate with a red door
  const px0 = cx - 50;
  const pw = 100;
  const top = 66;
  R(px0, top, pw, groundY - top, '9a978f');
  for (let y = top + 4; y < groundY; y += 7) {
    R(px0, y, pw, 1, '74726c');
    for (let x = px0 + ((y / 7) % 2 ? 4 : 10); x < px0 + pw; x += 12) R(x, y - 6, 1, 6, '74726c');
  }
  R(px0, top, pw, 2, 'c8c4ba');
  R(px0, top, 2, groundY - top, 'c8c4ba');
  R(px0 + pw - 2, top, 2, groundY - top, '74726c');
  R(px0, groundY - 2, pw, 2, '4f4d49');
  // parapet with crenels
  for (let x = px0; x < px0 + pw; x += 8) {
    R(x, top - 6, 6, 6, 'c8c4ba');
    R(x + 5, top - 6, 1, 6, '74726c');
  }
  R(px0, top - 1, pw, 1, '74726c');
  // arch: dark opening, red door with gold studs, stone voussoirs
  const aw = 26;
  const ah = 34;
  const ax = cx - aw / 2;
  const ay = groundY - ah;
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const dx = x + 0.5 - aw / 2;
      const dy = y - aw / 2;
      if (y < aw / 2 && dx * dx + dy * dy > (aw / 2) * (aw / 2)) continue;
      const door = y > 9;
      let col = door ? (x < aw / 2 ? 'c4452f' : '8a2a22') : '1e1a16';
      if (door && (x === Math.floor(aw / 2) || x === Math.floor(aw / 2) - 1)) col = '3a2e24';
      if (door && y % 6 === 3 && x % 5 === 2) col = 'e8c050';
      P(ax + x, ay + y, col);
    }
  }
  for (let a = 0; a <= 20; a++) {
    const t = Math.PI + (a / 20) * Math.PI;
    P(cx + Math.cos(t) * (aw / 2 + 1.5) - 0.5, ay + aw / 2 + Math.sin(t) * (aw / 2 + 1.5), a % 3 ? 'c8c4ba' : '74726c');
  }

  // ---- lower storey: red pillars, lattice windows, dancheong beam
  const lx0 = cx - 40;
  const lw = 80;
  R(lx0, 44, lw, 16, '7a5a3a');
  for (let x = lx0 + 4; x < lx0 + lw - 2; x += 4) R(x, 46, 1, 12, '3a2e24');
  for (let x = lx0; x <= lx0 + lw - 4; x += 13) {
    R(x, 42, 4, 18, 'c4452f');
    R(x + 3, 42, 1, 18, '8a2a22');
  }
  R(lx0 - 2, 40, lw + 4, 4, '5a8f3a'); // dancheong beam
  for (let x = lx0; x < lx0 + lw; x += 6) {
    R(x, 41, 2, 2, 'c4452f');
    R(x + 3, 41, 1, 1, 'e8c050');
  }

  // ---- roofs: dark tiles with lighter tile lines, white ridges, upturned eaves
  const roof = (yTop: number, yEave: number, xL: number, xR: number, ridgeL: number, ridgeR: number) => {
    for (let y = yTop; y <= yEave; y++) {
      const t = (y - yTop) / (yEave - yTop);
      const l = ridgeL + (xL - ridgeL) * t;
      const r = ridgeR + (xR - ridgeR) * t;
      R(l, y, r - l, 1, y === yTop ? 'c8c4ba' : '3a3f52');
      for (let x = Math.ceil(l) + 1; x < r - 1; x += 3) P(x, y, (x + y) % 2 ? '74726c' : '3a3f52');
    }
    // eave edge with upturned tips
    R(xL - 2, yEave + 1, xR - xL + 4, 2, '1e1a16');
    R(xL - 2, yEave + 1, xR - xL + 4, 1, '4f4d49');
    for (const [x, d] of [[xL - 3, -1], [xR + 2, 1]] as const) {
      R(x, yEave - 2, 2, 3, '1e1a16');
      R(x + d * 2, yEave - 4, 2, 2, '1e1a16');
      R(x + d * 2, yEave - 5, 1, 1, 'c8c4ba');
    }
    // ridge line and end ornaments
    R(ridgeL - 1, yTop - 2, ridgeR - ridgeL + 2, 2, 'c8c4ba');
    R(ridgeL - 2, yTop - 4, 3, 3, '1e1a16');
    R(ridgeR - 1, yTop - 4, 3, 3, '1e1a16');
    // hip ridges (lit left, dark right)
    for (let y = yTop; y <= yEave; y++) {
      const t = (y - yTop) / (yEave - yTop);
      P(ridgeL + (xL - ridgeL) * t, y, 'c8c4ba');
      P(ridgeR + (xR - ridgeR) * t - 1, y, '1e1a16');
    }
  };
  roof(30, 39, cx - 54, cx + 54, cx - 32, cx + 32); // lower roof (wide)
  // upper storey body
  R(cx - 30, 22, 60, 9, '8a2a22');
  R(cx - 30, 21, 60, 3, '5a8f3a');
  for (let x = cx - 28; x < cx + 28; x += 7) {
    R(x, 22, 2, 1, 'e8c050');
    R(x, 25, 3, 5, '7a5a3a');
    R(x + 1, 26, 1, 3, 'e2cf98');
  }
  for (const x of [cx - 30, cx - 10, cx + 9, cx + 28]) R(x, 24, 2, 7, 'c4452f');
  roof(6, 19, cx - 42, cx + 42, cx - 18, cx + 18); // upper roof

  // ---- damage
  if (state >= 1) {
    const crack = (x: number, y: number, n: number) => {
      for (let i = 0; i < n; i++) {
        P(x + (i % 3 === 0 ? 1 : 0) + Math.floor(i / 3), y + i, '1e1a16');
      }
    };
    crack(cx - 36, 72, 14);
    crack(cx + 24, 84, 12);
    crack(cx - 22, 96, 10);
    crack(cx + 40, 70, 9);
    // missing roof tiles
    for (const [x, y] of [[cx - 30, 34], [cx + 20, 35], [cx - 8, 12], [cx + 12, 15], [cx - 44, 37]]) {
      R(x, y, 4, 2, '7a5a3a');
      P(x + 1, y, '1e1a16');
    }
    // fallen stones at the foot
    for (const [x, y] of [[cx - 46, 121], [cx + 44, 122], [cx - 20, 122]]) {
      R(x, y, 3, 2, '74726c');
      P(x, y, 'c8c4ba');
    }
  }
  if (state >= 2) {
    // scorched roofs and soot above the windows
    for (let i = 0; i < 70; i++) {
      const x = cx - 50 + hash(i, 1, 51) * 100;
      const y = 6 + hash(i, 2, 52) * 34;
      if (hash(i, 3, 53) < 0.5) P(x, y, '1e1a16');
      else P(x, y, 'a95420');
    }
    R(cx - 40, 44, 80, 2, '1e1a16');
    R(cx - 28, 22, 56, 1, '1e1a16');
  }
}

export interface MapLayout {
  T: number;
  px: (tx: number) => number;
  py: (ty: number) => number;
  barY: number;
  margin: { left: number; right: number; top: number; bottom: number }; // in tiles
}

interface Anim {
  img: Phaser.GameObjects.Image;
  prefix: string;
  period: number;
  phase: number;
}

interface Pt {
  x: number;
  y: number;
}

const D = { ground: -30, water: -29, decor: -20, castle: -15 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothPath(ctx: CanvasRenderingContext2D | Path2D, pts: Pt[], closed: boolean) {
  const n = pts.length;
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  if (closed) {
    const m0 = mid(pts[n - 1], pts[0]);
    ctx.moveTo(m0.x, m0.y);
    for (let i = 0; i < n; i++) {
      const m = mid(pts[i], pts[(i + 1) % n]);
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
    }
    ctx.closePath();
  } else {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n - 1; i++) {
      const m = mid(pts[i], pts[i + 1]);
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
    }
    ctx.lineTo(pts[n - 1].x, pts[n - 1].y);
  }
}

export class MapArt {
  private anims: Anim[] = [];
  private castle?: Phaser.GameObjects.Image;
  private gateBanners: Phaser.GameObjects.Image[] = [];
  private shimmer: Phaser.GameObjects.Image[] = [];
  private flashUntil = 0;
  private faction = -1;
  private castleFx?: Phaser.GameObjects.Graphics;
  private castleFlames: Phaser.GameObjects.Image[] = [];
  private ambient?: Phaser.GameObjects.Graphics;
  private motes: { x: number; y: number; south: boolean; ph: number }[] = [];
  private northEdge = 0;
  /** Screen-space rectangle of the playable map (damage numbers are clamped into it). */
  playArea = new Phaser.Geom.Rectangle();

  constructor(private scene: Phaser.Scene, private L: MapLayout) {}

  static preload(scene: Phaser.Scene) {
    const img = atlasUrl('.webp');
    const json = atlasUrl('.json');
    if (img && json) scene.load.atlas(ATLAS, img, json);
  }

  get ready() {
    return this.scene.textures.exists(ATLAS);
  }

  /** The atlas, snapped to the shared palette, as a second texture with the same frames. */
  private paletteAtlas() {
    if (this.scene.textures.exists(ATLAS_Q)) return;
    const src = this.scene.textures.get(ATLAS);
    const img = src.getSourceImage() as HTMLImageElement;
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    c.getContext('2d')!.drawImage(img, 0, 0);
    snapToPalette(c);
    const q = this.scene.textures.addCanvas(ATLAS_Q, c)!;
    for (const name of src.getFrameNames()) {
      const f = src.get(name);
      q.add(name, 0, f.cutX, f.cutY, f.cutWidth, f.cutHeight);
    }
    q.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  private img(x: number, y: number, frame: string, depth: number, ox = 0.5, oy = 0.5) {
    return this.scene.add.image(Math.round(x), Math.round(y), ATLAS_Q, frame).setOrigin(ox, oy).setDepth(depth);
  }

  // ------------------------------------------------------------------ draw

  /** Static map + animated props. Returns false when the atlas is missing (fallback to shapes). */
  draw(): boolean {
    if (!this.ready) return false;
    this.paletteAtlas();
    this.makeOvalTexture();
    const { T, px, py, margin, barY } = this.L;
    const W = (GEO.width + margin.left + margin.right) * T;
    const H = (GEO.height + margin.top + margin.bottom) * T;
    const cx = GEO.corridorX;
    const midRow = Math.floor((GEO.gridH + 1) / 2);
    const bx = GEO.zoneOffsetX[1];
    const ringW = GEO.gridW + 2;
    const r = rng(20261026);
    this.playArea.setTo(px(0), py(0), GEO.width * T, (GEO.height - 0.2) * T);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const pat = (c: HTMLCanvasElement) => ctx.createPattern(c, 'repeat')!;
    const tc = (tx: number, ty: number) => ({ x: px(tx + 0.5), y: py(ty + 0.5) });

    // season weight across the bridge and the pass: 0 = north/autumn, 1 = south/green
    const seasonX0 = px(cx - 2.5);
    const seasonX1 = px(cx + 3.5);
    const season = (x: number) => Math.min(1, Math.max(0, (x - seasonX0) / (seasonX1 - seasonX0)));

    // ---------------------------------------------------------------- grass: autumn, dithered into green
    ctx.fillStyle = pat(grassTile(AUTUMN.grass, false, 1));
    ctx.fillRect(0, 0, W, H);
    const greenLayer = document.createElement('canvas');
    greenLayer.width = W;
    greenLayer.height = H;
    const gl = greenLayer.getContext('2d')!;
    gl.fillStyle = gl.createPattern(grassTile(GREEN.grass, false, 2), 'repeat')!;
    gl.fillRect(0, 0, W, H);
    // pixel dither mask: green where the bayer threshold is below the season weight
    const mask = gl.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const w = season(x + (vnoise(x, y, 512, 64, 4) - 0.5) * 60);
        if (bayer(x, y) >= w) mask.data[(y * W + x) * 4 + 3] = 0;
      }
    }
    gl.putImageData(mask, 0, 0);
    ctx.drawImage(greenLayer, 0, 0);

    // ---------------------------------------------------------------- fields: flat grass cells with a 1px border
    for (const [zone, pal] of [[0, AUTUMN], [1, GREEN]] as const) {
      ctx.fillStyle = pat(grassTile(pal.grass, true, 3 + zone));
      const ox = GEO.zoneOffsetX[zone];
      ctx.fillRect(px(ox + 1), py(1), GEO.gridW * T, GEO.gridH * T);
      for (let c = 0; c < GEO.cellCount; c++) {
        const p = cellPos(GEO, zone, c);
        const x = px(p.x - 0.5);
        const y = py(p.y - 0.5);
        // melee cells (next to the road) get a warm border, the others the dark grass shade
        ctx.fillStyle = cellNextToRoad(GEO, c) ? C['c9a86a'] : C[pal.grass[0]];
        ctx.fillRect(x + 2, y + 2, T - 4, 1);
        ctx.fillRect(x + 2, y + T - 3, T - 4, 1);
        ctx.fillRect(x + 2, y + 2, 1, T - 4);
        ctx.fillRect(x + T - 3, y + 2, 1, T - 4);
      }
    }

    // ---------------------------------------------------------------- the pass (stone)
    const passL = px(cx - 1);
    const passR = px(cx + 2);
    ctx.fillStyle = pat(stoneTile());
    ctx.fillRect(passL, py(1), passR - passL, py(GEO.height) - py(1));

    // ---------------------------------------------------------------- roads: packed dirt, light edge line
    const RW = Math.round(T * 0.9);
    const road = (shape: (g: CanvasRenderingContext2D) => void, tile: HTMLCanvasElement) => {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'butt';
      ctx.strokeStyle = C['9c7a52'];
      ctx.lineWidth = RW;
      ctx.beginPath();
      shape(ctx);
      ctx.stroke();
      ctx.strokeStyle = pat(tile);
      ctx.lineWidth = RW - 4;
      ctx.beginPath();
      shape(ctx);
      ctx.stroke();
      ctx.restore();
    };
    const loop = (ox: number) => {
      const a = tc(ox, 0);
      const b = tc(ox + ringW - 1, GEO.gridH + 1);
      return (g: CanvasRenderingContext2D) => g.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 18);
    };
    const roadA = roadTile('7a5a3a', '5a3f28', 1);
    const roadB = roadTile('7a5a3a', '5a3f28', 2);
    road(loop(0), roadA);
    road(loop(bx), roadB);
    const laneY = tc(0, midRow).y;
    road((g) => (g.moveTo(0, laneY), g.lineTo(tc(0, midRow).x, laneY)), roadA);
    road((g) => (g.moveTo(tc(GEO.width - 1, midRow).x, laneY), g.lineTo(W, laneY)), roadB);
    // the enemy road down the pass: same packed dirt, between the stone sides
    road((g) => (g.moveTo(px(cx + 0.5), py(0.6)), g.lineTo(px(cx + 0.5), py(GEO.height))), roadA);

    // wooden bridge across the gap (top row)
    const bridgeX0 = px(ringW) - 4;
    const bridgeX1 = px(bx) + 4;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(bridgeX0 + 3, py(0) + 7, bridgeX1 - bridgeX0, T - 6); // shadow (bottom-right)
    ctx.fillStyle = pat(plankTile());
    ctx.fillRect(bridgeX0, py(0) + 4, bridgeX1 - bridgeX0, T - 8);
    ctx.fillStyle = C['3a2e24'];
    ctx.fillRect(bridgeX0, py(0) + 3, bridgeX1 - bridgeX0, 2);
    ctx.fillRect(bridgeX0, py(1) - 5, bridgeX1 - bridgeX0, 2);
    for (let x = bridgeX0; x <= bridgeX1; x += 16) {
      ctx.fillRect(x, py(0) + 1, 3, 6);
      ctx.fillRect(x, py(1) - 7, 3, 6);
    }

    // center cells: raised stone platforms (lit top-left, dark side bottom-right, purple edge)
    for (const c of GEO.centerCells) {
      const x = Math.round(px(c.x - 0.5)) + 4;
      const y = Math.round(py(c.y - 0.5)) + 3;
      const s = T - 9;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(x + 3, y + 4, s, s);
      ctx.fillStyle = C['4f4d49'];
      ctx.fillRect(x + 1, y + 2, s, s);
      ctx.fillStyle = C['9a978f'];
      ctx.fillRect(x, y, s, s);
      ctx.fillStyle = C['74726c'];
      for (let k = 6; k < s - 2; k += 8) ctx.fillRect(x + 2, y + k, s - 4, 1);
      ctx.fillStyle = C['c8c4ba'];
      ctx.fillRect(x, y, s, 1);
      ctx.fillRect(x, y, 1, s);
      ctx.fillStyle = C['7a5aa8'];
      ctx.fillRect(x - 1, y - 1, s + 2, 1);
      ctx.fillRect(x - 1, y + s, s + 2, 1);
      ctx.fillRect(x - 1, y - 1, 1, s + 2);
      ctx.fillRect(x + s, y - 1, 1, s + 2);
    }
    // pass walls with battlements (top-down)
    for (const wx of [passL, passR]) {
      const top = py(1);
      const bot = py(GEO.height - 0.3);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(wx - 2, top + 3, 9, bot - top);
      ctx.fillStyle = C['74726c'];
      ctx.fillRect(wx - 4, top, 8, bot - top);
      ctx.fillStyle = C['9a978f'];
      for (let y = top; y < bot - 4; y += 8) ctx.fillRect(wx - 5, y, 10, 4);
      ctx.fillStyle = C['4f4d49'];
      ctx.fillRect(wx + 4, top, 1, bot - top);
    }
    // entrance arch at the top of the pass: two stone posts and a tiled beam (pixel, 1:1)
    {
      const ax = px(cx + 0.5);
      const ay = py(1);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(ax - 25, ay + 4, 54, 8);
      ctx.fillStyle = C['74726c'];
      ctx.fillRect(ax - 27, ay - 2, 8, 22);
      ctx.fillRect(ax + 19, ay - 2, 8, 22);
      ctx.fillStyle = C['9a978f'];
      ctx.fillRect(ax - 27, ay - 2, 2, 22);
      ctx.fillRect(ax + 19, ay - 2, 2, 22);
      ctx.fillStyle = C['3a3f52'];
      ctx.fillRect(ax - 31, ay - 8, 62, 7);
      ctx.fillStyle = C['8a2a22'];
      ctx.fillRect(ax - 29, ay - 2, 58, 3);
      ctx.fillStyle = C['c8c4ba'];
      for (let x = ax - 31; x < ax + 31; x += 4) ctx.fillRect(x, ay - 8, 2, 1);
    }

    // ---------------------------------------------------------------- river (bottom right): sand bank, shallows, foam
    const shore: Pt[] = [
      { x: px(bx + 0.6), y: H + 20 },
      { x: px(bx + 0.9), y: py(GEO.height + 0.55) },
      { x: px(bx + 3.2), y: py(GEO.height + 0.2) },
      { x: px(bx + 6.5), y: py(GEO.height + 0.45) },
      { x: px(GEO.width - 0.6), y: py(GEO.height + 0.05) },
      { x: px(GEO.width + 0.5), y: py(GEO.gridH + 3.4) },
      { x: px(GEO.width + 1.0), y: py(GEO.gridH + 2.4) },
      { x: W + 20, y: py(GEO.gridH + 2.1) },
      { x: W + 20, y: H + 20 },
    ];
    const shorePath = new Path2D();
    smoothPath(shorePath, shore, true);
    ctx.save();
    ctx.lineWidth = 14;
    ctx.strokeStyle = pat(sandTile());
    ctx.stroke(shorePath);
    ctx.clip(shorePath);
    ctx.fillStyle = pat(waterTile());
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = C['4f9bd0'];
    ctx.lineWidth = 22;
    ctx.stroke(shorePath);
    ctx.strokeStyle = C['8fd0e0'];
    ctx.lineWidth = 8;
    ctx.stroke(shorePath);
    ctx.restore();
    ctx.save();
    ctx.clip(shorePath);
    ctx.strokeStyle = C['eef5f0'];
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4, 2, 5]);
    ctx.stroke(shorePath);
    ctx.restore();

    // ---------------------------------------------------------------- what stands on the ground (shadows first)
    const blocked = (x: number, y: number) => {
      const tx = (x - px(0)) / T;
      const ty = (y - py(0)) / T;
      if (tx > -0.2 && tx < GEO.width + 0.2 && ty > -0.1 && ty < GEO.gridH + 2.1) return true; // loops, cells, pass
      if (ty > GEO.gridH + 2 && ty < GEO.gridH + 4.1 && ((tx > -0.1 && tx < ringW) || (tx > bx - 0.1 && tx < GEO.width))) return true; // barracks
      if (tx > cx - 1.4 && tx < cx + 2.4 && ty > -0.2) return true; // the pass
      if (tx > cx - 3.2 && tx < cx + 4.2 && ty > GEO.height - 1.6) return true; // castle + its panels
      if (ctx.isPointInPath(shorePath, x, y) || ctx.isPointInPath(shorePath, x, y + 6)) return true;
      return Math.abs(ty - midRow - 0.5) < 0.6 && (tx < 0 || tx > GEO.width - 0.5); // spawn lanes
    };
    // enemy camps at the two spawn gates: gate, 2 tents (different variants), banners, campfire
    const camps = [
      { side: 0, gate: { x: px(-margin.left + 0.5), y: py(midRow + 1.05) }, flip: false },
      { side: 1, gate: { x: px(GEO.width + margin.right - 0.5), y: py(midRow + 1.05) }, flip: true },
    ];
    const campSpots: Pt[] = [];
    const tents: { x: number; y: number; flip: boolean; tint: number }[] = [];
    const fires: Pt[] = [];
    for (const cp of camps) {
      const dir = cp.flip ? -1 : 1;
      tents.push({ x: cp.gate.x + dir * 2, y: py(1.45), flip: cp.flip, tint: 0xffffff });
      tents.push({ x: cp.gate.x + dir * 10, y: py(GEO.gridH + 1.75), flip: !cp.flip, tint: 0xd8c8b0 });
      fires.push({ x: cp.gate.x + dir * 30, y: py(midRow - 0.75) });
      campSpots.push(cp.gate, { x: cp.gate.x, y: py(1.45) }, { x: cp.gate.x, y: py(GEO.gridH + 1.75) }, fires[fires.length - 1]);
    }
    const oval = (x: number, y: number, w: number, h: number, a = 0.32) => {
      ctx.fillStyle = `rgba(0,0,0,${a})`;
      ctx.beginPath();
      ctx.ellipse(x + 3, y + 1, w / 2, h / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const t of tents) oval(t.x, t.y - 2, 60, 14);
    for (const cp of camps) oval(cp.gate.x, cp.gate.y - 2, 80, 14);
    for (const f of fires) {
      oval(f.x, f.y, 20, 7);
      ctx.fillStyle = C['74726c'];
      for (let k = 0; k < 8; k++) ctx.fillRect(Math.round(f.x + Math.cos((k / 8) * Math.PI * 2) * 7) - 1, Math.round(f.y + Math.sin((k / 8) * Math.PI * 2) * 3) - 1, 3, 2);
      ctx.fillStyle = C['5a3f28'];
      ctx.fillRect(f.x - 6, f.y - 1, 12, 2);
      ctx.fillRect(f.x - 1, f.y - 4, 2, 7);
    }

    // trees: pixel canopies (lit top-left, dark bottom-right, 1px outline), shadow bottom-right
    const tree = (x: number, y: number, rad: number, south: boolean) => {
      const pal = south ? GREEN : AUTUMN;
      const leaf = south ? GREEN.leaf : r() < 0.25 ? ['8c6a30', 'a37d3a', 'd0ac5c'] : AUTUMN.leaf; // some yellow-brown variants
      oval(x + rad * 0.5, y, rad * 2.2, rad * 0.9, 0.3);
      ctx.fillStyle = C['5a3f28'];
      ctx.fillRect(Math.round(x) - 1, Math.round(y) - 5, 3, 6);
      const cxp = Math.round(x);
      const cyp = Math.round(y - 4 - rad * 0.8);
      for (let dy = -rad - 1; dy <= rad + 1; dy++) {
        for (let dx = -rad - 1; dx <= rad + 1; dx++) {
          const d = Math.sqrt(dx * dx + dy * dy * 1.15);
          if (d > rad + 0.5) continue;
          let col: string;
          if (d > rad - 0.6) col = pal.outline;
          else if (dx + dy < -rad * 0.55) col = leaf[2];
          else if (dx + dy > rad * 0.35) col = leaf[0];
          else col = hash(cxp + dx, cyp + dy, 9) < 0.12 ? leaf[2] : leaf[1];
          ctx.fillStyle = C[col];
          ctx.fillRect(cxp + dx, cyp + dy, 1, 1);
        }
      }
    };
    const free = (x: number, y: number, rad: number) =>
      !blocked(x, y) && !blocked(x, y - rad * 2) && campSpots.every((s) => Math.hypot(s.x - x, s.y - y) > 44 + rad);
    const isSouth = (x: number) => r() < season(x);
    // top edge: pixel mountain range (3 ridges, lit from the top-left, snow on the high peaks,
    // foothills in the season's grass shades) filling the whole band, so there is no sky
    const bandBottom = py(0) - 4;
    const ridge = (x: number, base: number, amp: number, seed: number) =>
      base -
      amp *
        (0.55 * Math.abs(Math.sin(x / 61 + seed)) +
          0.3 * Math.abs(Math.sin(x / 23 + seed * 2.1)) +
          0.15 * vnoise(x, 0, 4096, 16, seed));
    const layers = [
      { base: 46, amp: 52, seed: 1.3, lit: 'c8c4ba', mid: '9a978f', dark: '74726c', snow: 14 },
      { base: 70, amp: 44, seed: 4.7, lit: '9a978f', mid: '74726c', dark: '4f4d49', snow: 6 },
      { base: bandBottom, amp: 26, seed: 8.2, lit: '', mid: '', dark: '', snow: 0 }, // foothills
    ];
    // the farthest range: pale rock, dithered, behind everything (no sky)
    for (let y = 0; y <= bandBottom; y++) {
      for (let x = 0; x < W; x++) {
        ctx.fillStyle = C[(x + y) % 2 === 0 && hash(x >> 4, y >> 3, 41) < 0.5 ? '9a978f' : 'c8c4ba'];
        ctx.fillRect(x, y, 1, 1);
      }
    }
    for (const L of layers) {
      for (let x = 0; x < W; x++) {
        const y0 = Math.round(ridge(x, L.base, L.amp, L.seed));
        const slope = ridge(x + 1, L.base, L.amp, L.seed) - ridge(x - 1, L.base, L.amp, L.seed);
        const foot = L.lit === '';
        const sw = season(x);
        for (let y = Math.max(0, y0); y <= bandBottom; y++) {
          let col: string;
          if (foot) {
            const g = sw > bayer(x, y) ? GREEN.grass : AUTUMN.grass;
            col = y - y0 < 2 ? g[0] : (x + y) % 2 === 0 && y - y0 < 6 ? g[1] : g[2];
          } else {
            const depth = y - y0;
            const litFace = slope > 0; // ridge falls to the right: that face looks up-left
            if (L.snow && depth < L.snow - (y0 - 4) / 8 && y0 < L.base - L.amp * 0.55) col = depth < 2 ? 'eef5f0' : litFace ? 'eef5f0' : 'c8c4ba';
            else if (depth < 1) col = '1e1a16';
            else col = litFace ? (depth < 10 ? L.lit : L.mid) : (x + y) % 2 === 0 && depth > 12 ? L.dark : L.mid;
            // rock strata
            if (!litFace && hash(x >> 3, y >> 2, 31) < 0.08) col = L.dark;
          }
          ctx.fillStyle = C[col];
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    // a few trees on the foothills (front), so the range sits on the land
    for (let x = 8; x < W; x += 26 + Math.floor(r() * 22)) {
      const y = bandBottom - 2 - r() * 10;
      tree(x, y, 6 + Math.floor(r() * 3), isSouth(x));
    }
    // groves in the margins (never on roads, cells, barracks, pass, castle, water or camps)
    const spots: Pt[] = [];
    for (let i = 0; i < 900; i++) spots.push({ x: r() * W, y: py(0) + r() * (H - py(0)) });
    spots.sort((a, b) => a.y - b.y);
    const placed: Pt[] = [];
    for (const sp of spots) {
      const south = sp.x > px(cx + 0.5);
      if (r() > (south ? 0.5 : 0.32)) continue;
      const rad = 6 + Math.floor(r() * 5);
      if (!free(sp.x, sp.y, rad) || placed.some((p) => Math.hypot(p.x - sp.x, p.y - sp.y) < rad * 2.1)) continue;
      placed.push(sp);
      tree(sp.x, sp.y, rad, isSouth(sp.x));
    }
    // fallen leaves: dense in the north, thinning out across the pass
    for (let i = 0; i < 2600; i++) {
      const x = r() * W;
      const y = py(-0.2) + r() * (H - py(-0.2));
      if (r() < season(x) * 1.15 || ctx.isPointInPath(shorePath, x, y)) continue;
      const tx = (x - px(0)) / T;
      const ty = (y - py(0)) / T;
      const onCells = (tx > 1 && tx < ringW - 1 && ty > 1 && ty < GEO.gridH + 1) || (tx > bx + 1 && tx < bx + ringW - 1 && ty > 1 && ty < GEO.gridH + 1);
      if (onCells && r() < 0.85) continue; // keep the placement cells calm
      ctx.fillStyle = C[AUTUMN.leaf[Math.floor(r() * 3)]];
      ctx.fillRect(Math.round(x), Math.round(y), 2, 1);
    }

    // ---------------------------------------------------------------- barracks: woven mats (light top-left)
    const mat = pat(matTile());
    for (const zone of [0, 1]) {
      for (let i = 0; i < 9; i++) {
        const x = px(GEO.zoneOffsetX[zone] + i) + 3;
        const y = barY + 3;
        const s = T - 6;
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x + 2, y + 3, s, s);
        ctx.fillStyle = mat;
        ctx.fillRect(x, y, s, s);
        ctx.fillStyle = C['5a3f28'];
        ctx.fillRect(x, y + s - 1, s, 1);
        ctx.fillRect(x + s - 1, y, 1, s);
        ctx.fillStyle = C['e2cf98'];
        ctx.fillRect(x, y, s, 1);
        ctx.fillRect(x, y, 1, s);
        ctx.fillStyle = C['8a2a22']; // tied corners
        for (const [qx, qy] of [[x + 2, y + 2], [x + s - 4, y + 2], [x + 2, y + s - 4], [x + s - 4, y + s - 4]]) ctx.fillRect(qx, qy, 2, 2);
      }
    }

    // castle and brazier contact shadows (bottom-right)
    oval(px(GEO.castle.x) + 8, py(GEO.castle.y - 0.5) + 114, 170, 16, 0.35);
    for (const wx of [passL, passR]) for (const row of [2.6, 6.2]) oval(wx, py(row) - 1, 26, 7);

    // ---------------------------------------------------------------- one palette for everything
    snapToPalette(canvas);
    if (this.scene.textures.exists(GROUND)) this.scene.textures.remove(GROUND);
    this.scene.textures.addCanvas(GROUND, canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.scene.add.image(0, 0, GROUND).setOrigin(0, 0).setDepth(D.ground);

    // water shimmer: two pixel frames swapped every 600 ms
    SHIMMER.forEach((key, f) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      for (let i = 0; i < 260; i++) {
        const x = Math.round(px(bx) + hash(i, f, 21) * (W - px(bx)));
        const y = Math.round(py(GEO.gridH + 2) + hash(i, f, 22) * (H - py(GEO.gridH + 2)));
        if (!g.isPointInPath(shorePath, x, y) || !g.isPointInPath(shorePath, x, y - 10)) continue;
        g.fillStyle = C[i % 3 ? '8fd0e0' : 'eef5f0'];
        g.fillRect(x, y, 3 + (i % 2), 1);
      }
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      this.scene.textures.addCanvas(key, c)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.shimmer.push(this.scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(D.water).setVisible(f === 0));
    });

    // ---------------------------------------------------------------- props (palette-snapped atlas, 1:1)
    for (const wx of [passL, passR]) {
      for (const row of [2.6, 6.2]) {
        this.img(wx, py(row), 'brazier', D.decor, 0.5, 1);
        this.flame(wx, py(row) - 20, row * 3 + wx);
      }
    }
    this.makeCastleTexture();
    this.castle = this.scene.add
      .image(Math.round(px(GEO.castle.x)), Math.round(py(GEO.castle.y - 0.5) - 8), CASTLE, 'castle_0')
      .setOrigin(0.5, 0)
      .setDepth(D.castle);
    this.castleFx = this.scene.add.graphics().setDepth(D.castle + 2);
    for (const [dx, dy, ph] of [[-34, 38, 0], [30, 38, 1.7], [-10, 16, 2.9], [14, 18, 0.8]]) {
      const f = this.img(this.castle.x + dx, this.castle.y + dy, 'flame_0', D.castle + 1, 0.5, 1).setVisible(false);
      this.castleFlames.push(f);
      this.anims.push({ img: f, prefix: 'flame_', period: 100, phase: ph });
    }
    for (const t of tents) this.img(t.x, t.y, 'tent', D.decor, 0.5, 1).setFlipX(t.flip).setTint(t.tint);
    for (const f of fires) this.flame(f.x, f.y - 1, f.x);
    for (const cp of camps) {
      this.img(cp.gate.x, cp.gate.y, 'gate', D.decor + 1, 0.5, 1).setFlipX(cp.flip);
      const dir = cp.flip ? -1 : 1;
      this.gateBanners.push(this.banner(cp.gate.x + dir * 26, py(midRow - 0.6), cp.side));
      this.gateBanners.push(this.banner(cp.gate.x + dir * 4, py(GEO.gridH + 0.4), cp.side + 2));
    }
    this.img(px(bx + 6.4), py(GEO.height + 1.75), 'dock', D.decor, 0.5, 1);

    // ambient: dust drifting in the north, fireflies by the southern groves
    this.ambient = this.scene.add.graphics().setDepth(D.decor + 3);
    this.northEdge = px(cx);
    for (let i = 0; i < 40; i++) {
      const south = i % 2 === 1;
      this.motes.push({ x: south ? px(cx + 1) + r() * (W - px(cx + 1)) : r() * px(cx), y: r() * H, south, ph: r() * 10 });
    }

    // debug: native-resolution snapshot of the whole map (WebP data URL), for docs/screenshots
    (window as unknown as { __mapShot: () => Promise<string> }).__mapShot = () =>
      new Promise((res) => this.scene.game.renderer.snapshot((img) => res((img as HTMLImageElement).src), 'image/webp', 0.92));
    return true;
  }

  private makeCastleTexture() {
    if (this.scene.textures.exists(CASTLE)) return;
    const c = document.createElement('canvas');
    c.width = CASTLE_W * 3;
    c.height = CASTLE_H;
    const g = c.getContext('2d')!;
    for (let st = 0; st < 3; st++) drawCastle(g, st * CASTLE_W, st);
    snapToPalette(c);
    const t = this.scene.textures.addCanvas(CASTLE, c)!;
    for (let st = 0; st < 3; st++) t.add(`castle_${st}`, 0, st * CASTLE_W, 0, CASTLE_W, CASTLE_H);
    t.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  /** Hard-edged white oval (unit bases and shadows are this, tinted). */
  private makeOvalTexture() {
    if (this.scene.textures.exists(PX_OVAL)) return;
    const w = 32;
    const h = 10;
    const c = pixelTile(w, h, (x, y) => {
      const dx = (x + 0.5 - w / 2) / (w / 2);
      const dy = (y + 0.5 - h / 2) / (h / 2);
      return dx * dx + dy * dy <= 1 ? 'eef5f0' : null;
    });
    this.scene.textures.addCanvas(PX_OVAL, c)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }

  private flame(x: number, y: number, phase: number) {
    const img = this.img(x, y, 'flame_0', D.decor + 2, 0.5, 1);
    this.anims.push({ img, prefix: 'flame_', period: 110, phase });
  }

  private banner(x: number, y: number, phase: number) {
    const img = this.img(x, y, 'banner_0', D.decor + 1, 0.5, 1);
    this.anims.push({ img, prefix: 'banner_', period: 190, phase });
    return img;
  }

  /** Castle took damage: short white flash. */
  hit(now: number) {
    this.flashUntil = now + 120;
  }

  /** Castle sprite bounds (UI places the HP panel next to it). */
  castleBounds(): Phaser.Geom.Rectangle | null {
    return this.castle ? this.castle.getBounds() : null;
  }

  update(now: number, castleHp: number, faction: number) {
    for (const a of this.anims) a.img.setFrame(`${a.prefix}${Math.floor(now / a.period + a.phase) % 4}`);
    if (this.castle) {
      const state = castleHp > 60 ? 0 : castleHp >= 30 ? 1 : 2;
      this.castle.setFrame(`castle_${state}`);
      if (now < this.flashUntil) this.castle.setTintFill(0xffffff);
      else this.castle.clearTint();
      for (const f of this.castleFlames) f.setVisible(state === 2);
      const fx = this.castleFx!;
      fx.clear();
      if (state > 0) {
        // rising smoke: pixel puffs that grow and fade on a loop
        const n = state === 2 ? 7 : 4;
        for (let i = 0; i < n; i++) {
          const t = (now / 2600 + i / n) % 1;
          const x = Math.round(this.castle.x + (i % 2 ? 16 : -18) + Math.sin(t * 6 + i) * 6);
          const y = Math.round(this.castle.y + 20 - t * 60);
          const s = Math.round(4 + t * 10);
          fx.fillStyle(state === 2 ? 0x3a2e24 : 0x74726c, 0.5 * (1 - t));
          fx.fillRect(x - s / 2, y - s / 2, s, s);
        }
      }
    }
    if (faction !== this.faction) {
      this.faction = faction;
      const c = LOOK.factionColor[faction % LOOK.factionColor.length];
      for (const b of this.gateBanners) b.setTint(c);
    }
    const frame = Math.floor(now / 600) % 2;
    this.shimmer.forEach((s, i) => s.setVisible(i === frame));
    const am = this.ambient;
    if (am) {
      am.clear();
      for (const m of this.motes) {
        if (m.south) {
          const a = 0.25 + 0.35 * Math.sin(now / 500 + m.ph);
          am.fillStyle(0xeaff9a, Math.max(0, a));
          am.fillRect(Math.round(m.x + Math.sin(now / 1300 + m.ph) * 10), Math.round(m.y + Math.cos(now / 1700 + m.ph) * 6), 1, 1);
        } else {
          const t = (now / 9000 + m.ph) % 1;
          am.fillStyle(0xe2cf98, 0.4 * Math.sin(t * Math.PI));
          am.fillRect(Math.round((m.x + t * 260) % this.northEdge), Math.round(m.y + Math.sin(t * 12 + m.ph) * 5), 2, 1);
        }
      }
    }
  }
}
