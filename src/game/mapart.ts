// Map v6: AI-made pixel tiles and props (art/map6, same pipeline as the approved unit sprites), composed in code on
// the unchanged layout. Tiles repeat seamlessly; props are separate cut-out sprites placed by hand-picked spots.
// Rendering only: reads GEO for the layout and the sim state for castle HP / faction.

import Phaser from 'phaser';
import { LOOK } from '../../config/balance';
import { cellPos, GEO } from '../sim';

const URLS = import.meta.glob('../../art/map/atlas6.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const ATLAS = 'map6';
const GROUND = 'map6ground';
const WATER = ['map6water0', 'map6water1'];
export const PX_OVAL = 'pxoval'; // hard-edged oval for unit bases and shadows
const atlasUrl = (ext: string) => Object.entries(URLS).find(([p]) => p.endsWith(ext))?.[1];

export interface MapLayout {
  T: number;
  px: (tx: number) => number;
  py: (ty: number) => number;
  barY: number;
  margin: { left: number; right: number; top: number; bottom: number }; // in tiles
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

function hash(x: number, y: number, s = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in 0..1 (cell size in px). */
function vnoise(x: number, y: number, cell: number, s = 0): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = x / cell - gx;
  const fy = y / cell - gy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(gx, gy, s);
  const b = hash(gx + 1, gy, s);
  const c = hash(gx, gy + 1, s);
  const d = hash(gx + 1, gy + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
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

interface Prop {
  frame: string;
  x: number; // bottom-center
  y: number;
  flip?: boolean;
  tint?: number;
  shadow?: number; // shadow width factor (0 = none)
  free?: boolean; // part of the layout itself (bridge, camp gates): skips the keep-clear check
}

export class MapArt {
  private castle?: Phaser.GameObjects.Image;
  private gateBanners: Phaser.GameObjects.Image[] = [];
  private water: Phaser.GameObjects.Image[] = [];
  private fires: Phaser.GameObjects.Image[] = [];
  private flashUntil = 0;
  private faction = -1;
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

  /** One atlas frame as a canvas (for patterns and drawing into the ground). */
  private frameCanvas(name: string): HTMLCanvasElement {
    const f = this.scene.textures.getFrame(ATLAS, name);
    const c = document.createElement('canvas');
    c.width = f.cutWidth;
    c.height = f.cutHeight;
    c.getContext('2d')!.drawImage(f.source.image as HTMLImageElement, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
    return c;
  }

  private has(name: string) {
    return this.scene.textures.get(ATLAS).has(name);
  }

  // ------------------------------------------------------------------ draw

  /** Static map + animated props. Returns false when the atlas is missing (fallback to shapes). */
  draw(): boolean {
    if (!this.ready) return false;
    this.makeOvalTexture();
    const { T, px, py, margin, barY } = this.L;
    const W = (GEO.width + margin.left + margin.right) * T;
    const H = (GEO.height + margin.top + margin.bottom) * T;
    const cx = GEO.corridorX;
    const midRow = Math.floor((GEO.gridH + 1) / 2);
    const bx = GEO.zoneOffsetX[1];
    const ringW = GEO.gridW + 2;
    const r = rng(20261027);
    this.playArea.setTo(px(0), py(0), GEO.width * T, (GEO.height - 0.2) * T);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const pat = (name: string) => ctx.createPattern(this.frameCanvas(name), 'repeat')!;
    const tc = (tx: number, ty: number) => ({ x: px(tx + 0.5), y: py(ty + 0.5) });

    // season: 0 = autumn (west), 1 = green (east); a wide, noisy blend across the middle
    const season = (x: number, y: number) => {
      const t = (x - px(cx - 4)) / (px(cx + 5) - px(cx - 4)) + (vnoise(x, y, 70, 3) - 0.5) * 0.5;
      return Math.min(1, Math.max(0, t));
    };
    /** Clumpy threshold (patches of a few px, not salt-and-pepper) for blending two textures. */
    const clump = (x: number, y: number, s: number) => 0.65 * vnoise(x, y, 7, s) + 0.35 * vnoise(x, y, 19, s + 1);
    const tiled = (name: string) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      g.fillStyle = g.createPattern(this.frameCanvas(name), 'repeat')!;
      g.fillRect(0, 0, W, H);
      return c;
    };
    /** Paint a layer of two tiles blended by the season in clumps (no straight line). */
    const seasonal = (autumn: string, green: string, clip: (g: CanvasRenderingContext2D) => void) => {
      const a = tiled(autumn);
      const g = tiled(green);
      const gg = g.getContext('2d')!;
      const img = gg.getImageData(0, 0, W, H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (clump(x, y, 7) >= season(x, y)) img.data[(y * W + x) * 4 + 3] = 0;
        }
      }
      gg.putImageData(img, 0, 0);
      a.getContext('2d')!.drawImage(g, 0, 0);
      ctx.save();
      ctx.beginPath();
      clip(ctx);
      ctx.clip();
      ctx.drawImage(a, 0, 0);
      ctx.restore();
    };
    /** Alpha of a shape drawn in white (stroked at `width`, or filled when width is 0). */
    const mask = (shape: (g: CanvasRenderingContext2D) => void, width: number) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      g.strokeStyle = g.fillStyle = '#fff';
      g.lineJoin = 'round';
      g.lineCap = 'butt';
      g.lineWidth = Math.max(1, width);
      g.beginPath();
      shape(g);
      if (width > 0) g.stroke();
      else g.fill();
      return g.getImageData(0, 0, W, H).data;
    };
    /** Filled shape grown / shrunk by `d` px (stroke of the outline added or cut). */
    const maskFill = (shape: (g: CanvasRenderingContext2D) => void, d: number) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      g.fillStyle = g.strokeStyle = '#fff';
      g.lineJoin = 'round';
      g.beginPath();
      shape(g);
      g.fill();
      if (d !== 0) {
        g.globalCompositeOperation = d > 0 ? 'source-over' : 'destination-out';
        g.lineWidth = Math.abs(d) * 2;
        g.stroke();
      }
      return g.getImageData(0, 0, W, H).data;
    };
    const edgePts: Pt[] = []; // just outside the paths: grass tufts go here
    /**
     * Textured path: the tile inside the shape, a ragged pixel edge (clumpy noise either side of the outline)
     * and a soft darker worn rim. width = stroke width, or 0 for a filled shape. grow = how far the edge wanders.
     */
    const paintPath = (shape: (g: CanvasRenderingContext2D) => void, width: number, frame: string, seed: number, grow = 5) => {
      const m = (d: number) => (width > 0 ? mask(shape, Math.max(1, width + d * 2)) : maskFill(shape, d));
      const outer = m(grow);
      const core = m(0);
      const inner = m(-grow);
      const inner2 = m(-grow - 5);
      const tex = tiled(frame).getContext('2d')!.getImageData(0, 0, W, H).data;
      const img = ctx.getImageData(0, 0, W, H);
      const d = img.data;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          const i = k * 4 + 3;
          if (outer[i] < 128) continue;
          const n = clump(x, y, seed);
          const on = inner[i] > 128 || (core[i] > 128 ? n > 0.3 : n > 0.68); // nibbles in, bumps out
          if (!on) {
            if (hash(x, y, seed) < 0.01) edgePts.push({ x, y });
            continue;
          }
          const rim = inner2[i] > 128 ? 1 : inner[i] > 128 ? 0.9 : 0.8; // darker toward the edge, two soft steps
          d[k * 4] = tex[k * 4] * rim;
          d[k * 4 + 1] = tex[k * 4 + 1] * rim;
          d[k * 4 + 2] = tex[k * 4 + 2] * rim;
        }
      }
      ctx.putImageData(img, 0, 0);
    };
    /** Lower the contrast of an area toward its local average (calm ground under the units). */
    const calm = (x: number, y: number, w: number, h: number, keep: number, lift = 1, add = 0) => {
      const blur = document.createElement('canvas');
      blur.width = w + 40;
      blur.height = h + 40;
      const bg = blur.getContext('2d')!;
      bg.filter = 'blur(10px)';
      bg.drawImage(canvas, x - 20, y - 20, w + 40, h + 40, 0, 0, w + 40, h + 40);
      const avg = bg.getImageData(20, 20, w, h).data;
      const img = ctx.getImageData(x, y, w, h);
      for (let i = 0; i < img.data.length; i += 4) {
        for (let c = 0; c < 3; c++) img.data[i + c] = Math.round((avg[i + c] + (img.data[i + c] - avg[i + c]) * keep) * lift + add);
      }
      ctx.putImageData(img, x, y);
    };
    const grassA = this.has('grass_autumn_calm') ? 'grass_autumn_calm' : 'grass_autumn';
    const grassG = this.has('grass_green_calm') ? 'grass_green_calm' : 'grass_green';

    // ---------------------------------------------------------------- grass everywhere
    seasonal(grassA, grassG, (g) => g.rect(0, 0, W, H));

    // ---------------------------------------------------------------- top: forest edge (top-down canopy, no sky)
    const forestEdge = (x: number) => py(0) - 14 - vnoise(x, 0, 38, 11) * 22;
    seasonal('forest_autumn', 'forest_green', (g) => {
      g.moveTo(0, 0);
      for (let x = 0; x <= W; x += 4) g.lineTo(x, forestEdge(x));
      g.lineTo(W, 0);
      g.closePath();
    });
    // soft shadow along the forest edge (light from the top-left)
    for (let x = 0; x < W; x += 2) {
      const y = forestEdge(x);
      const grd = ctx.createLinearGradient(0, y, 0, y + 12);
      grd.addColorStop(0, 'rgba(0,0,0,0.28)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(x, y, 2, 12);
    }

    // ---------------------------------------------------------------- enemy road: textured packed dirt, ragged worn edge
    const RW = Math.round(T * 0.9);
    const laneY = tc(0, midRow).y;
    const roads = (g: CanvasRenderingContext2D) => {
      for (const ox of [0, bx]) {
        const a = tc(ox, 0);
        const b = tc(ox + ringW - 1, GEO.gridH + 1);
        g.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, 18);
      }
      g.moveTo(-10, laneY);
      g.lineTo(tc(0, midRow).x, laneY);
      g.moveTo(tc(GEO.width - 1, midRow).x, laneY);
      g.lineTo(W + 10, laneY);
      g.moveTo(px(ringW) - 10, tc(0, 0).y); // bridge approach
      g.lineTo(px(bx) + 10, tc(0, 0).y);
    };
    paintPath(roads, RW, 'road', 21);

    // ---------------------------------------------------------------- the pass: stone road down to the castle, same ragged edge
    const castleTop = py(GEO.castle.y - 0.6);
    paintPath((g) => (g.moveTo(px(cx + 0.5), tc(0, 0).y), g.lineTo(px(cx + 0.5), castleTop + 30)), T - 8, 'stone', 23, 3);

    // ---------------------------------------------------------------- placement cells: the calmest ground, thin worn edge
    // zone A (autumn) a bit lighter and cleaner: its dark ochre grass made units hard to read
    calm(px(GEO.zoneOffsetX[0] + 1), py(1), GEO.gridW * T, GEO.gridH * T, 0.22, 1.1, 8);
    calm(px(GEO.zoneOffsetX[1] + 1), py(1), GEO.gridW * T, GEO.gridH * T, 0.35);
    for (const c of GEO.centerCells) calm(px(c.x - 0.5), py(c.y - 0.5), T, T, 0.35);
    const border = (x: number, y: number, s: number, col: string) => {
      ctx.fillStyle = col;
      ctx.fillRect(x, y, s, 1);
      ctx.fillRect(x, y + s - 1, s, 1);
      ctx.fillRect(x, y, 1, s);
      ctx.fillRect(x + s - 1, y, 1, s);
    };
    for (const zone of [0, 1]) {
      for (let c = 0; c < GEO.cellCount; c++) {
        const p = cellPos(GEO, zone, c);
        border(px(p.x - 0.5) + 1, py(p.y - 0.5) + 1, T - 2, 'rgba(30,22,10,0.3)');
      }
    }
    for (const c of GEO.centerCells) border(px(c.x - 0.5) + 1, py(c.y - 0.5) + 1, T - 2, 'rgba(30,22,10,0.3)');

    // ---------------------------------------------------------------- barracks: trampled ground with woven mats
    for (const zone of [0, 1]) {
      const x0 = px(GEO.zoneOffsetX[zone]);
      paintPath((g) => g.roundRect(x0 + 4, barY + 4, 9 * T - 8, T - 8, 10), 0, 'earth', 31 + zone, 3);
      if (!this.has('mat')) continue;
      const f = this.frameCanvas('mat');
      for (let i = 0; i < 9; i++) {
        ctx.drawImage(f, Math.round(px(GEO.zoneOffsetX[zone] + i + 0.5) - f.width / 2), Math.round(barY + T / 2 - f.height / 2));
      }
    }

    // ---------------------------------------------------------------- water: stream from the forest, under the bridge, a stone channel
    // along the pass, then out into the lake (bottom right); shared 2-frame shimmer with the lake
    const streamX = px(cx + 0.5);
    const chanX = px(cx + 1) - 8;
    const stream = new Path2D();
    for (let y = 0; y <= py(0.9); y += 4) stream.lineTo(streamX - 20 + Math.sin(y / 17) * 4, y);
    stream.lineTo(chanX - 5, py(1.15));
    stream.lineTo(chanX + 5, py(1.15));
    for (let y = py(0.9); y >= 0; y -= 4) stream.lineTo(streamX + 20 + Math.sin(y / 17) * 4, y);
    stream.closePath();
    const chanBend = castleTop - 14;
    const channel: Pt[] = [
      { x: chanX, y: py(1) },
      { x: chanX, y: chanBend - 14 },
      { x: chanX + 14, y: chanBend },
      { x: px(bx + 0.4), y: chanBend + 2 },
      { x: px(bx + 0.9), y: py(GEO.height + 0.9) },
    ];
    const chanPath = new Path2D();
    smoothPath(chanPath, channel, false);
    ctx.save();
    ctx.strokeStyle = pat('sand');
    ctx.lineWidth = 8;
    ctx.stroke(stream);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = pat('stone');
    ctx.stroke(chanPath);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.stroke(chanPath);
    ctx.restore();

    // ---------------------------------------------------------------- lake (bottom right): sand shore, tiled water, 2-frame shimmer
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
    ctx.lineWidth = 16;
    ctx.strokeStyle = pat('sand');
    ctx.stroke(shorePath);
    ctx.restore();
    WATER.forEach((key, f) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      g.fillStyle = g.createPattern(this.frameCanvas(f ? 'water_b' : 'water'), 'repeat')!;
      g.strokeStyle = g.fillStyle;
      g.fill(shorePath);
      g.fill(stream);
      g.lineJoin = 'round';
      g.lineWidth = 8;
      g.stroke(chanPath);
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      this.scene.textures.addCanvas(key, c)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.water.push(this.scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(D.water).setVisible(f === 0));
    });

    // ---------------------------------------------------------------- farm fields (bottom left)
    const fields = [
      [16, py(GEO.height + 0.35), 190, 92],
      [220, py(GEO.height + 0.1), 170, 70],
      [220, py(GEO.height + 1.75), 150, 64],
    ];
    for (const [x, y, w, h] of fields) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x + 3, y + 3, w, h);
      ctx.fillStyle = pat('sand');
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
      ctx.fillStyle = pat('farmland');
      ctx.fillRect(x, y, w, h);
    }

    // ---------------------------------------------------------------- props
    // nothing may cover cells, barracks (and their label), the pass, the road or the UI panels beside the castle
    const R = (x: number, y: number, w: number, h: number) => new Phaser.Geom.Rectangle(x, y, w, h);
    const castleF = this.has('castle_0') ? this.scene.textures.getFrame(ATLAS, 'castle_0') : null;
    const blocked: Phaser.Geom.Rectangle[] = [
      ...[0, bx].map((ox) => R(px(ox), py(0), ringW * T, (GEO.gridH + 2) * T)), // loops + cells
      ...[0, bx].map((ox) => R(px(ox), barY - 16, 9 * T, T + 16)), // barracks + label
      R(px(cx - 1), py(0), 3 * T, py(GEO.height) - py(0)), // pass + center cells
    ];
    if (castleF) {
      // same placement as the HP / center panels in the scene (castle bounds, panels at 55% height)
      const cw = castleF.cutWidth;
      const ch = castleF.cutHeight;
      const cb = R(Math.round(px(GEO.castle.x)) - cw / 2, Math.round(py(GEO.castle.y + 2.55)) - ch, cw, ch);
      const midY = cb.y + ch * 0.55;
      blocked.push(R(cb.right + 4, midY - 22, 120, 44), R(cb.x - 100, midY - 22, 96, 44));
    }
    const props: Prop[] = [];
    const add = (frame: string, x: number, y: number, o: Partial<Prop> = {}) => {
      if (!this.has(frame)) return;
      const f = this.scene.textures.getFrame(ATLAS, frame);
      const box = R(x - f.cutWidth / 2, y - f.cutHeight, f.cutWidth, f.cutHeight);
      if (!o.free && blocked.some((b) => Phaser.Geom.Intersects.RectangleToRectangle(b, box))) return;
      props.push({ frame, x: Math.round(x), y: Math.round(y), shadow: 1, ...o });
    };
    // bridge over the stream
    add('bridge', streamX, py(1) + 4, { shadow: 0, free: true });
    // enemy camps at the spawn gates, fully inside the margins: gate tower on the lane, tents, banners, fire, palisade
    const campXs = [px(-margin.left + 1), px(GEO.width + margin.right - 1)];
    campXs.forEach((gx, side) => {
      const flip = side === 1;
      add('gate_tower', gx, laneY + 22, { flip, free: true });
      add('tent_a', gx - (flip ? -6 : 6), py(1.1), { flip });
      add('tent_b', gx + (flip ? -4 : 4), py(GEO.gridH + 2.0), { flip: !flip });
      add('campfire', gx + (flip ? 18 : -18), laneY + 66, { shadow: 0.6 });
      add('palisade', gx, py(-0.1), { flip });
      add('banner', gx + (flip ? -30 : 30), py(midRow - 0.8), { shadow: 0.4 });
      add('banner', gx + (flip ? -30 : 30), py(midRow + 2.2), { shadow: 0.4 });
    });
    // village with farms (bottom left)
    add('house_a', 70, py(GEO.height + 2.95));
    add('house_b', 300, py(GEO.height + 0.05));
    add('house_a', 440, py(GEO.height + 2.95), { flip: true });
    add('haystack', 186, py(GEO.height + 2.6));
    add('haystack', 395, py(GEO.height + 1.55));
    // fishing village at the lake
    add('fish_hut', px(bx + 3.4), py(GEO.height + 0.45));
    add('house_b', px(bx + 7.6), py(GEO.height + 0.1), { flip: true });
    add('dock', px(bx + 5.4), py(GEO.height + 1.9), { shadow: 0 });
    add('boat', px(bx + 7.3), py(GEO.height + 2.45), { shadow: 0 });
    // trees: season-sized groves on fixed spots (west autumn, east green, mixed in the middle), never identical neighbours
    const spots: Pt[] = [
      // under the forest edge (both corners), left / right margins between the camps, around the farms and the lake
      { x: 30, y: py(-0.25) }, { x: 1170, y: py(-0.25) },
      { x: 26, y: py(GEO.gridH + 3.55) }, { x: 44, y: py(GEO.height - 0.3) },
      { x: 470, y: py(GEO.height + 0.5) }, { x: 120, y: H - 6 }, { x: 330, y: H - 2 },
      { x: 500, y: H - 4 }, { x: 405, y: py(GEO.height + 2.0) },
      { x: px(bx + 1.6), y: py(GEO.height + 0.35) }, { x: px(GEO.width + 1.5), y: py(GEO.gridH + 2.55) },
      { x: px(GEO.width + 0.6), y: py(GEO.gridH + 2.3) },
    ];
    let prev = '';
    for (const s of spots) {
      const autumn = hash(s.x, s.y, 5) >= season(s.x, s.y);
      const opts = (autumn ? ['tree_autumn_a', 'tree_autumn_b', 'tree_autumn_c'] : ['tree_green_a', 'tree_green_b', 'tree_green_c']).filter((n) => n !== prev);
      const frame = opts[Math.floor(r() * opts.length)];
      prev = frame;
      const tint = 0xffffff - Math.floor(r() * 3) * 0x080808; // slight shade variation
      add(frame, s.x, s.y, { flip: r() < 0.5, tint });
    }
    // small decor: rocks and flowers by the paths, fallen leaves fading out across the middle
    for (let i = 0; i < 40; i++) {
      const x = r() * W;
      const y = py(-0.2) + r() * (H - py(-0.2));
      if (!this.freeSpot(x, y, shorePath, ctx, barY)) continue;
      const autumn = hash(x, y, 9) >= season(x, y);
      add(autumn && r() < 0.4 ? 'leaves' : r() < 0.5 ? 'rocks' : 'flowers', x, y, { shadow: 0, flip: r() < 0.5 });
    }
    // grass tufts along the outside of the roads (ground level, never on a cell or a barracks slot)
    const cells: Phaser.Geom.Rectangle[] = [
      ...[0, bx].map((ox) => R(px(ox + 1), py(1), GEO.gridW * T, GEO.gridH * T)),
      ...[0, bx].map((ox) => R(px(ox), barY - 16, 9 * T, T + 16)),
      R(px(cx - 1), py(1), 3 * T, (GEO.corridorBottom - GEO.corridorTop + 1) * T),
    ];
    const placed: Pt[] = [];
    edgePts.sort((a, b) => hash(a.x, a.y, 3) - hash(b.x, b.y, 3)); // spread over the whole map, not scan order
    for (const e of edgePts) {
      const frame = hash(e.x, e.y, 13) >= season(e.x, e.y) ? 'tuft_dry' : 'tuft';
      if (!this.has(frame) || placed.length > 140) break;
      const f = this.frameCanvas(frame);
      const box = R(e.x - f.width / 2, e.y - f.height + 3, f.width, f.height);
      if (cells.some((b) => Phaser.Geom.Intersects.RectangleToRectangle(b, box))) continue;
      if (placed.some((q) => Math.abs(q.x - e.x) < 22 && Math.abs(q.y - e.y) < 16)) continue;
      placed.push(e);
      ctx.drawImage(f, Math.round(box.x), Math.round(box.y));
    }

    // soft shadows (bottom-right of each prop: light from the top-left), into the ground
    for (const p of props) {
      if (!p.shadow) continue;
      const f = this.scene.textures.getFrame(ATLAS, p.frame);
      const w = f.cutWidth * 0.8 * p.shadow;
      const grd = ctx.createRadialGradient(p.x + 6, p.y - 2, 1, p.x + 6, p.y - 2, w / 2);
      grd.addColorStop(0, 'rgba(0,0,0,0.38)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.save();
      ctx.translate(p.x + 6, p.y - 2);
      ctx.scale(1, 0.35);
      ctx.translate(-(p.x + 6), -(p.y - 2));
      ctx.beginPath();
      ctx.arc(p.x + 6, p.y - 2, w / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (this.scene.textures.exists(GROUND)) this.scene.textures.remove(GROUND);
    this.scene.textures.addCanvas(GROUND, canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.scene.add.image(0, 0, GROUND).setOrigin(0, 0).setDepth(D.ground);

    for (const p of props) {
      const img = this.scene.add.image(p.x, p.y, ATLAS, p.frame).setOrigin(0.5, 1).setDepth(D.decor + p.y / 1000).setFlipX(!!p.flip);
      if (p.tint) img.setTint(p.tint);
      if (p.frame === 'banner') this.gateBanners.push(img);
      if (p.frame === 'campfire') this.fires.push(img);
    }

    // castle: three states (intact / damaged / burning), at the end of the pass
    const castleFrame = this.has('castle_0') ? 'castle_0' : 'castle';
    this.castle = this.scene.add
      .image(Math.round(px(GEO.castle.x)), Math.round(py(GEO.castle.y + 2.55)), ATLAS, castleFrame)
      .setOrigin(0.5, 1)
      .setDepth(D.castle);

    // debug: native-resolution snapshot of the whole map (WebP data URL), for docs/screenshots
    (window as unknown as { __mapShot: () => Promise<string> }).__mapShot = () =>
      new Promise((res) => this.scene.game.renderer.snapshot((img) => res((img as HTMLImageElement).src), 'image/webp', 0.92));
    return true;
  }

  /** Free ground for small decor: not on roads, cells, the pass, barracks, water or the castle. */
  private freeSpot(x: number, y: number, shorePath: Path2D, ctx: CanvasRenderingContext2D, barY: number) {
    const { T, px, py } = this.L;
    const tx = (x - px(0)) / T;
    const ty = (y - py(0)) / T;
    if (tx > -0.5 && tx < GEO.width + 0.5 && ty > -0.4 && ty < GEO.gridH + 2.4) return false;
    if (y > barY - 6 && y < barY + T + 6) return false;
    if (tx > GEO.corridorX - 2 && tx < GEO.corridorX + 3) return false;
    if (ctx.isPointInPath(shorePath, x, y)) return false;
    return true;
  }

  /** Hard-edged white oval (unit bases and shadows are this, tinted). */
  private makeOvalTexture() {
    if (this.scene.textures.exists(PX_OVAL)) return;
    const w = 32;
    const h = 10;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#eef5f0';
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (x + 0.5 - w / 2) / (w / 2);
        const dy = (y + 0.5 - h / 2) / (h / 2);
        if (dx * dx + dy * dy <= 1) g.fillRect(x, y, 1, 1);
      }
    }
    this.scene.textures.addCanvas(PX_OVAL, c)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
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
    if (this.castle) {
      const state = castleHp > 60 ? 0 : castleHp >= 30 ? 1 : 2;
      if (this.has(`castle_${state}`)) this.castle.setFrame(`castle_${state}`);
      if (now < this.flashUntil) this.castle.setTintFill(0xffffff);
      else this.castle.clearTint();
    }
    // campfires flicker
    for (const [i, f] of this.fires.entries()) f.setScale(1, 1 + 0.06 * Math.sin(now / 90 + i * 2));
    if (faction !== this.faction) {
      this.faction = faction;
      const c = LOOK.factionColor[faction % LOOK.factionColor.length];
      for (const b of this.gateBanners) b.setTint(c);
    }
    const frame = Math.floor(now / 600) % 2;
    this.water.forEach((w, i) => w.setVisible(i === frame));
  }
}
