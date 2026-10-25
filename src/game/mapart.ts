// Map art: one hand-composed ground layer (painted once into a canvas texture: soft-blended
// terrain, curved roads, natural shoreline, scattered details, raised center platforms) plus
// sprites for props, the castle states and small animations, all from the WebP atlas
// (art/map/atlas.*). Rendering only: reads GEO for the layout and the sim state for castle HP /
// faction.

import Phaser from 'phaser';
import { LOOK } from '../../config/balance';
import { cellNextToRoad, cellPos, GEO } from '../sim';

const URLS = import.meta.glob('../../art/map/atlas.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const ATLAS = 'mapart';
const GROUND = 'mapground';
const atlasUrl = (ext: string) => Object.entries(URLS).find(([p]) => p.endsWith(ext))?.[1];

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

const D = { ground: -30, decorShadow: -22, decor: -20, castle: -15 };
const A_COLOR = 0xf9a825;
const B_COLOR = 0x4fc3f7;

/** Small deterministic RNG so the painted map looks the same on every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Subdivide a polyline/polygon and push points sideways by smooth noise (irregular edges). */
function roughen(pts: Pt[], step: number, amp: number, r: () => number, closed: boolean): Pt[] {
  const out: Pt[] = [];
  const n = closed ? pts.length : pts.length - 1;
  let phase = r() * 10;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const k = Math.max(1, Math.round(len / step));
    const nx = -(b.y - a.y) / (len || 1);
    const ny = (b.x - a.x) / (len || 1);
    for (let j = 0; j < k; j++) {
      const t = j / k;
      phase += 0.9 + r() * 0.4;
      const off = (Math.sin(phase) * 0.6 + (r() - 0.5) * 0.8) * amp * (closed || (i > 0 || j > 0) ? 1 : 0);
      out.push({ x: a.x + (b.x - a.x) * t + nx * off, y: a.y + (b.y - a.y) * t + ny * off });
    }
  }
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}

/** Smooth closed/open path through points (quadratic curves via midpoints). */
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
  private shimmer?: Phaser.GameObjects.Graphics;
  private waterSpots: Pt[] = [];
  private flashUntil = 0;
  private faction = -1;
  private castleFx?: Phaser.GameObjects.Graphics;
  private castleFlames: Phaser.GameObjects.Image[] = [];
  private shadows!: Phaser.GameObjects.Graphics;
  private ambient?: Phaser.GameObjects.Graphics;
  private motes: { x: number; y: number; south: boolean; ph: number }[] = [];
  private northEdge = 0; // screen x where the northern camp ends (dust stays west of it)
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

  private img(x: number, y: number, frame: string, depth: number, ox = 0.5, oy = 0.5) {
    return this.scene.add.image(Math.round(x), Math.round(y), ATLAS, frame).setOrigin(ox, oy).setDepth(depth);
  }

  /** A prop standing on the ground: soft contact shadow at its base. */
  private prop(x: number, y: number, frame: string, opts: { scale?: number; flip?: boolean; depth?: number } = {}) {
    const im = this.img(x, y, frame, opts.depth ?? D.decor, 0.5, 1)
      .setScale(opts.scale ?? 1)
      .setFlipX(!!opts.flip);
    const w = im.displayWidth;
    this.shadows.fillStyle(0x1a140c, 0.28);
    this.shadows.fillEllipse(x + 2, y - 1, w * 0.78, Math.max(6, w * 0.16));
    return im;
  }

  // ------------------------------------------------------------------ painting helpers

  private atlasCanvas(names: string[], cols: number, size: number): HTMLCanvasElement {
    const src = this.scene.textures.get(ATLAS).getSourceImage() as HTMLImageElement;
    const c = document.createElement('canvas');
    c.width = size * cols;
    c.height = size * Math.ceil(names.length / cols);
    const g = c.getContext('2d')!;
    names.forEach((n, i) => {
      const f = this.scene.textures.getFrame(ATLAS, n);
      g.drawImage(src, f.cutX, f.cutY, f.cutWidth, f.cutHeight, (i % cols) * size, Math.floor(i / cols) * size, size, size);
    });
    return c;
  }

  /** 144x144 seamless texture rebuilt from its 3x3 atlas tiles. */
  private texture(id: string): HTMLCanvasElement {
    return this.atlasCanvas(
      Array.from({ length: 9 }, (_, i) => `tex_${id}_${i}`),
      3,
      this.L.T,
    );
  }

  private frameCanvas(name: string): HTMLCanvasElement {
    const f = this.scene.textures.getFrame(ATLAS, name);
    const src = this.scene.textures.get(ATLAS).getSourceImage() as HTMLImageElement;
    const c = document.createElement('canvas');
    c.width = f.cutWidth;
    c.height = f.cutHeight;
    c.getContext('2d')!.drawImage(src, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
    return c;
  }

  /**
   * Paint `fill` (pattern/color) through a soft-edged mask: the shape is drawn blurred into a
   * mask, then the fill is kept only where the mask is (smooth, irregular transitions).
   */
  private soft(
    ctx: CanvasRenderingContext2D,
    shape: (g: CanvasRenderingContext2D) => void,
    fill: string | CanvasPattern,
    blur: number,
    alpha = 1,
    op: GlobalCompositeOperation = 'source-over',
  ) {
    const { width, height } = ctx.canvas;
    const m = document.createElement('canvas');
    m.width = width;
    m.height = height;
    const g = m.getContext('2d')!;
    g.filter = blur > 0 ? `blur(${blur}px)` : 'none';
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    shape(g);
    g.filter = 'none';
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = fill;
    g.fillRect(0, 0, width, height);
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = op;
    ctx.drawImage(m, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ draw

  /** Static map + animated props. Returns false when the atlas is missing (fallback to shapes). */
  draw(): boolean {
    if (!this.ready) return false;
    this.scene.textures.get(ATLAS).setFilter(Phaser.Textures.FilterMode.NEAREST);
    const { T, px, py, margin } = this.L;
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
    const pat = (id: string) => ctx.createPattern(this.texture(id), 'repeat')!;
    const tc = (tx: number, ty: number) => ({ x: px(tx + 0.5), y: py(ty + 0.5) }); // tile center

    // ---------------------------------------------------------------- terrain: two camps
    ctx.fillStyle = pat('grass_b');
    ctx.fillRect(0, 0, W, H);
    // zone A side (north plains), irregular soft border running down the pass and under the castle
    const aEdge = roughen(
      [
        { x: 0, y: 0 },
        { x: px(cx + 0.5), y: 0 },
        { x: px(cx + 0.5), y: py(GEO.height - 0.6) },
        { x: px(cx - 1.2), y: py(GEO.height + 0.6) },
        { x: px(cx - 2.5), y: H },
        { x: 0, y: H },
      ],
      14,
      9,
      r,
      true,
    );
    this.soft(ctx, (g) => (g.beginPath(), smoothPath(g, aEdge, true), g.fill()), pat('grass_a'), 7);

    // color variation: big soft blotches of light and shade so repeats do not show
    for (let i = 0; i < 90; i++) {
      const x = r() * W;
      const y = r() * H;
      const rad = 30 + r() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const light = r() < 0.5;
      g.addColorStop(0, light ? 'rgba(255,240,190,0.10)' : 'rgba(30,25,10,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // ---------------------------------------------------------------- the pass (paved ground)
    const passL = px(cx - 1);
    const passR = px(cx + 2);
    this.soft(
      ctx,
      (g) => {
        g.beginPath();
        g.rect(passL - 3, py(0.6), passR - passL + 6, py(GEO.height + 0.2) - py(0.6));
        g.fill();
      },
      pat('paving'),
      2,
    );
    ctx.fillStyle = 'rgba(20,18,16,0.18)';
    ctx.fillRect(passL, py(1), passR - passL, py(GEO.height) - py(1));

    // ---------------------------------------------------------------- roads (curved strokes, soft edges)
    const loop = (ox: number) => {
      const a = tc(ox, 0);
      const b = tc(ox + ringW - 1, GEO.gridH + 1);
      return [
        { x: a.x, y: a.y },
        { x: b.x, y: a.y },
        { x: b.x, y: b.y },
        { x: a.x, y: b.y },
      ];
    };
    const strokeRoad = (pts: Pt[], closed: boolean, fill: CanvasPattern, width: number) => {
      const rough = roughen(pts, 10, 2.2, r, closed);
      // darker worn shoulder under the road, then the road surface
      this.soft(ctx, (g) => (g.beginPath(), smoothPath(g, rough, closed), (g.lineWidth = width + 8), (g.lineJoin = 'round'), (g.lineCap = 'round'), g.stroke()), 'rgba(40,28,14,1)', 5, 0.28);
      this.soft(ctx, (g) => (g.beginPath(), smoothPath(g, rough, closed), (g.lineWidth = width), (g.lineJoin = 'round'), (g.lineCap = 'round'), g.stroke()), fill, 2.2);
    };
    const RW = T * 0.9;
    strokeRoad(loop(0), true, pat('road_a'), RW);
    strokeRoad(loop(bx), true, pat('road_b'), RW);
    // lanes from the spawn gates
    strokeRoad([{ x: 0, y: tc(0, midRow).y }, tc(0, midRow)], false, pat('road_a'), RW);
    strokeRoad([tc(GEO.width - 1, midRow), { x: W, y: tc(0, midRow).y }], false, pat('road_b'), RW);
    // wheel ruts on the northern road
    ctx.strokeStyle = 'rgba(70,48,24,0.35)';
    ctx.lineWidth = 2;
    for (const off of [-8, 8]) {
      const p = loop(0).map((q, i) => ({ x: q.x + (i === 0 || i === 3 ? off : -off), y: q.y + (i < 2 ? off : -off) }));
      ctx.beginPath();
      smoothPath(ctx, roughen(p, 12, 1.2, r, true), true);
      ctx.setLineDash([18, 6, 30, 9]);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // the enemy path inside the pass: a darker worn road down the middle
    const passTop = py(0.55);
    const passBottom = py(GEO.height - 0.1);
    this.soft(
      ctx,
      (g) => {
        g.beginPath();
        smoothPath(g, roughen([{ x: px(cx + 0.5), y: passTop }, { x: px(cx + 0.5), y: passBottom }], 10, 1.5, r, false), false);
        g.lineWidth = T * 0.82;
        g.lineCap = 'round';
        g.stroke();
      },
      'rgba(58,52,46,1)',
      3,
      0.55,
    );
    ctx.strokeStyle = 'rgba(25,22,20,0.35)';
    ctx.lineWidth = 1;
    for (const off of [-T * 0.38, T * 0.38]) {
      ctx.beginPath();
      ctx.moveTo(px(cx + 0.5) + off, passTop + 8);
      ctx.lineTo(px(cx + 0.5) + off, passBottom - 4);
      ctx.stroke();
    }

    // ---------------------------------------------------------------- wooden bridge
    const bridgeX0 = px(ringW) - 6;
    const bridgeX1 = px(bx) + 6;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(bridgeX0 + 3, py(0) + 8, bridgeX1 - bridgeX0, T - 6);
    ctx.fillStyle = pat('planks');
    ctx.fillRect(bridgeX0, py(0) + 4, bridgeX1 - bridgeX0, T - 8);
    ctx.fillStyle = '#4e3426';
    ctx.fillRect(bridgeX0, py(0) + 2, bridgeX1 - bridgeX0, 4);
    ctx.fillRect(bridgeX0, py(1) - 6, bridgeX1 - bridgeX0, 4);
    for (let x = bridgeX0; x <= bridgeX1; x += T / 2) {
      ctx.fillRect(x - 2, py(0), 5, 9);
      ctx.fillRect(x - 2, py(1) - 9, 5, 9);
    }

    // ---------------------------------------------------------------- river (bottom right), natural shoreline
    const shoreBase = [
      { x: px(bx + 0.6), y: H + 20 },
      { x: px(bx + 0.9), y: py(GEO.height + 0.55) },
      { x: px(bx + 3.2), y: py(GEO.height + 0.15) },
      { x: px(bx + 6.5), y: py(GEO.height + 0.4) },
      { x: px(GEO.width - 0.6), y: py(GEO.height - 0.05) },
      { x: px(GEO.width + 0.4), y: py(GEO.gridH + 2.6) },
      { x: px(GEO.width + 0.9), y: py(GEO.gridH + 1.2) },
      { x: W + 20, y: py(GEO.gridH + 0.9) },
      { x: W + 20, y: H + 20 },
    ];
    const shore = roughen(shoreBase, 16, 7, r, true);
    const shorePath = new Path2D();
    smoothPath(shorePath, shore, true);
    // sand bank, wet sand, deep blue water with a turquoise shallow band, double foam line
    this.soft(ctx, (g) => ((g.lineWidth = 26), g.stroke(shorePath), g.fill(shorePath)), '#e2cf98', 4);
    this.soft(ctx, (g) => ((g.lineWidth = 10), g.stroke(shorePath), g.fill(shorePath)), '#a68f5e', 3, 0.7);
    ctx.save();
    ctx.clip(shorePath);
    ctx.fillStyle = '#1f62ad';
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = pat('water');
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    this.soft(ctx, (g) => ((g.lineWidth = 46), g.stroke(shorePath)), '#4fc3d9', 10, 0.85);
    this.soft(ctx, (g) => ((g.lineWidth = 18), g.stroke(shorePath)), '#8fe3ea', 5, 0.6);
    const deep = ctx.createLinearGradient(0, py(GEO.height - 0.5), 0, H);
    deep.addColorStop(0, 'rgba(8,30,80,0)');
    deep.addColorStop(1, 'rgba(8,30,80,0.35)');
    ctx.fillStyle = deep;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke(shorePath);
    ctx.save();
    ctx.clip(shorePath);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 7, 4, 8]);
    ctx.lineWidth = 9;
    ctx.globalAlpha = 0.35;
    ctx.stroke(shorePath);
    ctx.restore();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    // rocks in the water with foam rings
    for (let i = 0; i < 26; i++) {
      const x = px(bx) + r() * (W - px(bx));
      const y = py(GEO.gridH + 1.5) + r() * (H - py(GEO.gridH + 1.5));
      if (!ctx.isPointInPath(shorePath, x, y) || ctx.isPointInPath(shorePath, x, y - 40) === false) continue;
      const rw = 4 + r() * 7;
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(x, y + rw * 0.35, rw + 4, rw * 0.55 + 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#5d6670';
      ctx.beginPath();
      ctx.ellipse(x, y, rw, rw * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#8c96a0';
      ctx.beginPath();
      ctx.ellipse(x - rw * 0.25, y - rw * 0.25, rw * 0.55, rw * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 40; i++) {
      const x = px(bx) + r() * (W - px(bx));
      const y = py(GEO.gridH + 1) + r() * (H - py(GEO.gridH + 1));
      if (ctx.isPointInPath(shorePath, x, y) && ctx.isPointInPath(shorePath, x, y - 14)) this.waterSpots.push({ x, y }); // not at the edge
    }

    // ---------------------------------------------------------------- placement cells (faint stone squares)
    const paving = this.texture('paving');
    for (const zone of [0, 1]) {
      for (let c = 0; c < GEO.cellCount; c++) {
        const p = cellPos(GEO, zone, c);
        const x = px(p.x - 0.5) + 3;
        const y = py(p.y - 0.5) + 3;
        ctx.globalAlpha = 0.2;
        ctx.drawImage(paving, (x % 96) | 0, (y % 96) | 0, T - 6, T - 6, x, y, T - 6, T - 6);
        ctx.globalAlpha = 1;
        // melee-only cells (next to the road) get a warm border, the others a cool grey one
        ctx.strokeStyle = cellNextToRoad(GEO, c) ? 'rgba(214,160,96,0.6)' : 'rgba(160,180,186,0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, T - 7, T - 7);
      }
    }

    // ---------------------------------------------------------------- center cells: raised stone platforms
    for (const c of GEO.centerCells) {
      const x = px(c.x - 0.5) + 3;
      const y = py(c.y - 0.5) + 2;
      const s = T - 7;
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; // drop shadow (raised)
      ctx.fillRect(x + 3, y + 5, s, s);
      ctx.fillStyle = '#5c5751'; // side face
      ctx.fillRect(x, y + 4, s, s);
      ctx.drawImage(paving, 10, 10, s, s, x, y, s, s); // top face
      ctx.fillStyle = 'rgba(255,250,240,0.18)';
      ctx.fillRect(x, y, s, s);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; // lit top-left edge
      ctx.fillRect(x, y, s, 2);
      ctx.fillRect(x, y, 2, s);
      ctx.strokeStyle = 'rgba(179,157,219,0.95)'; // purple edge: placeable
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, s - 2, s - 2);
    }

    // ---------------------------------------------------------------- scattered details
    const blocked = (x: number, y: number) => {
      const tx = (x - px(0)) / T;
      const ty = (y - py(0)) / T;
      if (tx > -0.1 && tx < GEO.width + 0.1 && ty > -0.1 && ty < GEO.gridH + 2.1) return true; // loops, cells, pass
      if (ty > GEO.gridH + 2 && ty < GEO.gridH + 4.0 && ((tx > -0.1 && tx < ringW) || (tx > bx - 0.1 && tx < GEO.width))) return true; // barracks
      if (tx > cx - 1.4 && tx < cx + 2.4 && ty > -0.2) return true; // the pass and its walls
      if (tx > cx - 2.6 && tx < cx + 3.6 && ty > GEO.height - 1.4) return true; // castle
      if (ctx.isPointInPath(shorePath, x, y)) return true;
      return Math.abs(ty - midRow - 0.5) < 0.55 && (tx < 0 || tx > GEO.width - 0.5); // spawn lanes
    };
    for (let i = 0; i < 520; i++) {
      const x = r() * W;
      const y = py(-0.6) + r() * (H - py(-0.6));
      if (blocked(x, y)) continue;
      const north = x < px(cx + 0.5);
      const k = r();
      if (k < 0.45) {
        // grass tuft
        ctx.strokeStyle = north ? 'rgba(120,98,40,0.85)' : 'rgba(46,92,40,0.85)';
        ctx.lineWidth = 1;
        for (let j = 0; j < 4; j++) {
          ctx.beginPath();
          ctx.moveTo(x + j * 2 - 3, y);
          ctx.lineTo(x + j * 2 - 3 + (r() - 0.5) * 4, y - 4 - r() * 4);
          ctx.stroke();
        }
      } else if (k < 0.7) {
        // stone with a soft shadow
        const rw = 2 + r() * 3;
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.ellipse(x + 1, y + 1.5, rw + 1, rw * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = r() < 0.5 ? '#8a8378' : '#9b958a';
        ctx.beginPath();
        ctx.ellipse(x, y, rw, rw * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fillRect(x - rw * 0.5, y - rw * 0.4, 2, 1);
      } else if (k < 0.85) {
        // flowers (south) / dry seed heads (north)
        const cols = north ? ['#d8c27a', '#c9a35a'] : ['#f2efe6', '#f3d36b', '#e7a1b0'];
        for (let j = 0; j < 3; j++) {
          ctx.fillStyle = cols[Math.floor(r() * cols.length)];
          ctx.fillRect(Math.round(x + (r() - 0.5) * 8), Math.round(y + (r() - 0.5) * 6), 2, 2);
        }
      } else if (north && k < 0.92) {
        // puddle
        ctx.fillStyle = 'rgba(70,82,92,0.45)';
        ctx.beginPath();
        ctx.ellipse(x, y, 6 + r() * 6, 2.5 + r() * 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(200,220,230,0.35)';
        ctx.fillRect(x - 3, y - 1, 4, 1);
      }
    }
    // pebbles along the shore
    for (let i = 0; i < shore.length; i += 3) {
      const p = shore[i];
      if (p.x < 0 || p.x > W || p.y > H - 4) continue;
      ctx.fillStyle = i % 2 ? '#8d877c' : '#a29b8e';
      ctx.beginPath();
      ctx.ellipse(p.x + (r() - 0.5) * 10, p.y - 8 - r() * 6, 2 + r() * 2, 1.5 + r(), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // ---------------------------------------------------------------- fences around the two fields
    // north: dark wooden stakes; south: pale green bamboo
    for (const [ox, south] of [[0, false], [bx, true]] as const) {
      const x0 = px(ox + 1) + 1;
      const x1 = px(ox + ringW - 1) - 1;
      const y0 = py(1) + 1;
      const y1 = py(GEO.gridH + 1) - 1;
      const rail = south ? '#9bbf5a' : '#6b4a2b';
      const post = south ? '#6e9440' : '#4a2f19';
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x0 + 1, y0 + 2, x1 - x0, y1 - y0);
      ctx.strokeStyle = rail;
      ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.fillStyle = post;
      const step = south ? 9 : 12;
      for (let x = x0; x <= x1; x += step) {
        ctx.fillRect(x - 1, y0 - 3, 3, 6);
        ctx.fillRect(x - 1, y1 - 3, 3, 6);
      }
      for (let y = y0; y <= y1; y += step) {
        ctx.fillRect(x0 - 3, y - 1, 6, 3);
        ctx.fillRect(x1 - 3, y - 1, 6, 3);
      }
    }

    // ---------------------------------------------------------------- trees, bamboo, bushes, boulders (half-res pixels)
    const lo = document.createElement('canvas');
    lo.width = W / 2;
    lo.height = H / 2;
    const lg = lo.getContext('2d')!;
    // keep clear of props placed below (tents, gates, banners, torches, camp items, dock)
    const avoid = [
      [-1.0, 0.8], [-1.0, GEO.gridH + 1.1], [-1.6, midRow - 0.8], [-0.35, midRow - 0.8], [-0.35, midRow + 1.3],
      [0.5, GEO.height + 0.7], [1.9, GEO.height + 0.9], [3.5, GEO.height + 1.1], [5.3, GEO.height + 1.0], [6.4, GEO.height + 0.6],
      [GEO.width + 1.0, 0.8], [GEO.width + 0.35, midRow - 0.8], [GEO.width + 0.35, midRow + 1.3], [bx + 6.4, GEO.height + 1.2],
      [-1.5, midRow + 0.2], [GEO.width + 1.5, midRow + 0.2], [-1.6, -0.6], [-0.7, -0.8], [GEO.width + 1.3, -0.7], [GEO.width + 0.4, -0.5],
      [-1.4, GEO.height + 2.2],
    ].map(([tx, ty]) => ({ x: px(tx), y: py(ty) }));
    const free = (x: number, y: number, rad: number) =>
      !blocked(x, y) && !blocked(x, y - rad) && x > 4 && x < W - 4 && avoid.every((a) => Math.hypot(a.x - x, a.y - y) > T * 0.95 + rad);
    const AUTUMN = { dark: '#5a2e12', mid: ['#c9781f', '#b35a1c', '#d99a2b'], light: '#f2c45a', trunk: '#4a2c16' };
    const LUSH = { dark: '#16451f', mid: ['#2f8f3a', '#3aa845', '#268032'], light: '#7fdb5e', trunk: '#4b3420' };
    const blob = (x: number, y: number, rr: number, c: string) => {
      lg.fillStyle = c;
      lg.beginPath();
      lg.arc(x, y, rr, 0, Math.PI * 2);
      lg.fill();
    };
    const tree = (x: number, y: number, size: number, pal: typeof LUSH) => {
      const X = x / 2;
      const Y = y / 2;
      const S = size / 2;
      lg.fillStyle = 'rgba(20,14,6,0.35)';
      lg.beginPath();
      lg.ellipse(X + 1, Y, S * 0.85, S * 0.32, 0, 0, Math.PI * 2);
      lg.fill();
      lg.fillStyle = pal.trunk;
      lg.fillRect(Math.round(X - 1), Math.round(Y - S * 0.75), 2, Math.round(S * 0.75));
      const parts = [[0, -1.2, 0.62], [-0.42, -0.9, 0.5], [0.42, -0.9, 0.5], [0, -0.78, 0.55]];
      const mid = pal.mid[Math.floor(r() * pal.mid.length)];
      for (const [dx, dy, rr] of parts) blob(X + dx * S, Y + dy * S, rr * S + 1, pal.dark);
      for (const [dx, dy, rr] of parts) blob(X + dx * S, Y + dy * S, rr * S, mid);
      for (const [dx, dy, rr] of parts.slice(0, 3)) blob(X + dx * S - rr * S * 0.3, Y + dy * S - rr * S * 0.3, rr * S * 0.38, pal.light);
    };
    const deadTree = (x: number, y: number, size: number) => {
      const X = x / 2;
      const Y = y / 2;
      const S = size / 2;
      lg.strokeStyle = '#4a3220';
      lg.lineWidth = 2;
      lg.beginPath();
      lg.moveTo(X, Y);
      lg.lineTo(X, Y - S);
      lg.moveTo(X, Y - S * 0.55);
      lg.lineTo(X - S * 0.4, Y - S * 0.95);
      lg.moveTo(X, Y - S * 0.7);
      lg.lineTo(X + S * 0.45, Y - S * 1.1);
      lg.stroke();
      lg.lineWidth = 1;
      lg.beginPath();
      lg.moveTo(X - S * 0.25, Y - S * 0.8);
      lg.lineTo(X - S * 0.5, Y - S * 0.85);
      lg.stroke();
    };
    const bamboo = (x: number, y: number) => {
      const X = x / 2;
      const Y = y / 2;
      for (let k = 0; k < 5; k++) {
        const bxk = X + (k - 2) * 2.2 + (r() - 0.5);
        const h = 12 + r() * 9;
        lg.fillStyle = k % 2 ? '#5f9e34' : '#79b843';
        lg.fillRect(Math.round(bxk), Math.round(Y - h), 1.5, Math.round(h));
        lg.fillStyle = '#3d6b22';
        for (let j = 4; j < h; j += 5) lg.fillRect(Math.round(bxk), Math.round(Y - j), 2, 1);
        lg.fillStyle = '#8fd65a';
        lg.fillRect(Math.round(bxk + 1), Math.round(Y - h), 3, 1);
      }
    };
    const boulder = (x: number, y: number, size: number) => {
      const X = x / 2;
      const Y = y / 2;
      const S = size / 2;
      lg.fillStyle = 'rgba(30,20,8,0.3)';
      lg.beginPath();
      lg.ellipse(X + 1, Y + 1, S, S * 0.4, 0, 0, Math.PI * 2);
      lg.fill();
      lg.fillStyle = '#5e4632';
      lg.beginPath();
      lg.ellipse(X, Y - S * 0.35, S + 0.8, S * 0.7 + 0.8, 0, 0, Math.PI * 2);
      lg.fill();
      lg.fillStyle = '#b08752';
      lg.beginPath();
      lg.ellipse(X, Y - S * 0.35, S, S * 0.7, 0, 0, Math.PI * 2);
      lg.fill();
      lg.fillStyle = '#d6b07a';
      lg.beginPath();
      lg.ellipse(X - S * 0.3, Y - S * 0.55, S * 0.45, S * 0.25, 0, 0, Math.PI * 2);
      lg.fill();
    };
    // candidate spots: the scenery margins, sorted top to bottom so lower things overlap upper ones
    const spots: { x: number; y: number; south: boolean; k: number }[] = [];
    for (let i = 0; i < 1400; i++) {
      const x = r() * W;
      const y = py(-0.75) + r() * (H - py(-0.75));
      spots.push({ x, y, south: x > px(cx + 0.5), k: r() });
    }
    spots.sort((a, b) => a.y - b.y);
    const placed: Pt[] = [];
    for (const sp of spots) {
      // the south is dense and lush, the north sparse and dry
      const density = sp.south ? 0.62 : 0.3;
      if (sp.k > density) continue;
      const size = sp.south ? 18 + r() * 14 : 14 + r() * 12;
      if (!free(sp.x, sp.y, size * 0.6) || placed.some((p) => Math.hypot(p.x - sp.x, p.y - sp.y) < size * 0.55)) continue;
      placed.push(sp);
      const v = r();
      if (sp.south) {
        if (v < 0.62) tree(sp.x, sp.y, size, LUSH);
        else if (v < 0.9) bamboo(sp.x, sp.y);
        else tree(sp.x, sp.y, size * 0.55, LUSH);
      } else {
        if (v < 0.45) tree(sp.x, sp.y, size, AUTUMN);
        else if (v < 0.7) deadTree(sp.x, sp.y, size);
        else boulder(sp.x, sp.y, 6 + r() * 6);
      }
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lo, 0, 0, W, H);

    // ---------------------------------------------------------------- distant mountains + mist (top band)
    const mt = this.frameCanvas('mountains');
    const bandH = margin.top * T * 1.05;
    const band = document.createElement('canvas');
    band.width = W;
    band.height = Math.ceil(bandH);
    const bg = band.getContext('2d')!;
    bg.imageSmoothingEnabled = false;
    bg.drawImage(mt, 0, 0, mt.width, mt.height * 0.8, 0, 0, W, bandH);
    // fade the bottom of the mountains into the camps (no hard horizon line)
    bg.globalCompositeOperation = 'destination-in';
    const fade = bg.createLinearGradient(0, 0, 0, bandH);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(0.62, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    bg.fillStyle = fade;
    bg.fillRect(0, 0, W, bandH);
    ctx.drawImage(band, 0, 0);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = `rgba(226,232,228,${0.08 + i * 0.03})`;
      ctx.fillRect(0, bandH * (0.3 + i * 0.1), W, bandH * 0.08);
    }

    // ---------------------------------------------------------------- soft light: top-left warm, bottom-right shade
    const light = ctx.createLinearGradient(0, 0, W, H);
    light.addColorStop(0, 'rgba(255,236,190,0.07)');
    light.addColorStop(1, 'rgba(10,15,30,0.12)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, W, H);

    // two moods: the north warm, dusty and golden; the south fresh, green and cool
    this.soft(ctx, (g) => (g.beginPath(), smoothPath(g, aEdge, true), g.fill()), 'rgba(255,150,40,1)', 30, 0.2, 'soft-light');
    this.soft(ctx, (g) => (g.beginPath(), smoothPath(g, aEdge, true), g.fill()), 'rgba(120,70,20,1)', 30, 0.08, 'multiply');
    this.soft(ctx, (g) => (g.rect(0, 0, W, H), g.fill(), (g.globalCompositeOperation = 'destination-out'), g.beginPath(), smoothPath(g, aEdge, true), g.fill()), 'rgba(40,190,170,1)', 30, 0.16, 'soft-light');
    const graded = document.createElement('canvas');
    graded.width = W;
    graded.height = H;
    const gctx = graded.getContext('2d')!;
    gctx.filter = 'saturate(1.35) contrast(1.06)';
    gctx.drawImage(canvas, 0, 0);

    if (this.scene.textures.exists(GROUND)) this.scene.textures.remove(GROUND);
    this.scene.textures.addCanvas(GROUND, graded);
    this.scene.add.image(0, 0, GROUND).setOrigin(0, 0).setDepth(D.ground);
    this.shadows = this.scene.add.graphics().setDepth(D.decorShadow);

    // ---------------------------------------------------------------- the pass: walls with battlements
    const g = this.scene.add.graphics().setDepth(D.decor - 1);
    const wallTop = py(GEO.corridorTop) + 4;
    const wallBottom = py(GEO.height - 0.3);
    for (const wx of [passL, passR]) {
      g.fillStyle(0x000000, 0.25);
      g.fillRect(wx - 3, wallTop + 4, 12, wallBottom - wallTop);
      g.fillStyle(0x5f5b56, 1);
      g.fillRect(wx - 5, wallTop, 10, wallBottom - wallTop);
      g.fillStyle(0x86817a, 1);
      for (let y = wallTop; y < wallBottom - 4; y += 10) g.fillRect(wx - 6, y, 12, 5); // merlons
      g.lineStyle(1, 0x2e2b28, 1);
      g.strokeRect(wx - 5.5, wallTop, 11, wallBottom - wallTop);
    }
    for (const wx of [passL, passR]) {
      for (const row of [2.6, 6.2]) {
        this.prop(wx, py(row), 'brazier');
        this.flame(wx, py(row) - 20, row * 3 + wx);
      }
    }
    // entrance arch below the bridge (the bridge row stays fully visible)
    const archW = T * 1.3;
    const arch = this.img(px(cx + 0.5), py(1.98), 'arch', D.decor, 0.5, 1);
    arch.setScale(archW / arch.width);

    // ---------------------------------------------------------------- castle (bottom of the pass)
    this.castle = this.img(px(GEO.castle.x), py(GEO.castle.y - 0.5) - 6, 'castle_0', D.castle, 0.5, 0);
    this.shadows.fillStyle(0x1a140c, 0.3);
    this.shadows.fillEllipse(this.castle.x, this.castle.y + this.castle.height - 4, this.castle.width * 0.95, 14);
    this.castleFx = this.scene.add.graphics().setDepth(D.castle + 2);
    const ctop = this.castle.y;
    for (const [dx, dy, ph] of [[-22, 22, 0], [18, 30, 1.7], [-4, 4, 2.9], [30, 64, 0.8]]) {
      const f = this.img(this.castle.x + dx, ctop + dy, 'flame_0', D.castle + 1, 0.5, 1).setScale(1.6).setVisible(false);
      this.castleFlames.push(f);
      this.anims.push({ img: f, prefix: 'flame_', period: 100, phase: ph });
    }

    // ---------------------------------------------------------------- trees
    for (const [tx, ty] of [[-1.6, -0.15], [-0.7, -0.35], [GEO.width + 1.3, -0.25], [GEO.width + 0.4, -0.05], [-1.4, GEO.height + 2.7]]) {
      this.prop(px(tx), py(ty), 'pine');
    }

    // ---------------------------------------------------------------- zone A: northern camp
    // low fences so the mountains behind stay visible
    const fenceScale = 0.62;
    const palW = this.scene.textures.getFrame(ATLAS, 'palisade').width * fenceScale;
    for (let x = px(0); x < px(ringW - 0.2); x += palW - 2) this.img(x, py(0) - 1, 'palisade', D.decor, 0, 1).setScale(fenceScale);
    this.prop(px(-1.0), py(1.3), 'tent');
    this.prop(px(-1.0), py(GEO.gridH + 1.6), 'tent', { flip: true });
    this.torch(px(-1.6), py(midRow - 0.4));
    this.banner(px(-0.35), py(midRow - 0.35), A_COLOR, 0);
    this.banner(px(-0.35), py(midRow + 1.75), A_COLOR, 2);
    this.prop(px(0.5), py(GEO.height + 1.1), 'rack');
    this.prop(px(1.9), py(GEO.height + 1.3), 'cart');
    this.prop(px(3.5), py(GEO.height + 1.55), 'tent');
    this.prop(px(5.3), py(GEO.height + 1.75), 'watchtower');
    this.torch(px(6.4), py(GEO.height + 1.0));

    // ---------------------------------------------------------------- zone B: southern riverside camp
    const bamW = this.scene.textures.getFrame(ATLAS, 'bamboo').width * fenceScale;
    for (let x = px(bx + 0.2); x < px(bx + ringW); x += bamW - 2) this.img(x, py(0) - 1, 'bamboo', D.decor, 0, 1).setScale(fenceScale);
    this.prop(px(GEO.width + 1.0), py(1.3), 'tent', { flip: true });
    this.banner(px(GEO.width + 0.35), py(midRow - 0.35), B_COLOR, 1);
    this.banner(px(GEO.width + 0.35), py(midRow + 1.75), B_COLOR, 3);
    this.img(px(bx + 6.4), py(GEO.height + 1.75), 'dock', D.decor, 0.5, 1);
    // reeds along the shoreline
    for (let i = 4; i < shore.length; i += 7) {
      const p = shore[i];
      if (p.x < px(bx) || p.x > W - 8 || p.y > H - 10) continue;
      this.prop(p.x + (r() - 0.5) * 6, p.y - 4, 'reeds', { scale: 0.65 + r() * 0.35 });
    }

    // ---------------------------------------------------------------- spawn gates (enemy banners)
    for (const [tx, flip] of [[-margin.left, false], [GEO.width + margin.right - 1, true]] as const) {
      const gx = px(tx + 0.5);
      this.prop(gx, py(midRow + 1.05), 'gate', { flip, depth: D.decor + 1 });
      this.gateBanners.push(this.banner(gx + (flip ? -26 : 26), py(midRow - 0.6), 0xffffff, tx > 0 ? 1 : 3));
    }

    this.shimmer = this.scene.add.graphics().setDepth(D.ground + 1);
    this.ambient = this.scene.add.graphics().setDepth(D.decor + 3);
    this.northEdge = px(cx);
    for (let i = 0; i < 46; i++) {
      const south = i % 2 === 1;
      this.motes.push({ x: south ? px(cx + 1) + r() * (W - px(cx + 1)) : r() * px(cx), y: r() * H, south, ph: r() * 10 });
    }
    // debug: native-resolution snapshot of the whole map (WebP data URL), for docs/screenshots
    (window as unknown as { __mapShot: () => Promise<string> }).__mapShot = () =>
      new Promise((res) => this.scene.game.renderer.snapshot((img) => res((img as HTMLImageElement).src), 'image/webp', 0.92));
    return true;
  }

  private flame(x: number, y: number, phase: number) {
    const img = this.img(x, y, 'flame_0', D.decor + 2, 0.5, 1);
    this.anims.push({ img, prefix: 'flame_', period: 110, phase });
  }

  private torch(x: number, y: number) {
    this.prop(x, y, 'torch');
    const top = y - this.scene.textures.getFrame(ATLAS, 'torch').height + 6;
    this.flame(x, top, x);
  }

  private banner(x: number, y: number, tint: number, phase: number) {
    this.shadows.fillStyle(0x1a140c, 0.25);
    this.shadows.fillEllipse(x + 2, y - 1, 14, 5);
    const img = this.img(x, y, 'banner_0', D.decor + 1, 0.5, 1).setTint(tint);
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
        // rising smoke: puffs grow and fade on a loop
        const n = state === 2 ? 7 : 4;
        for (let i = 0; i < n; i++) {
          const t = (now / 2600 + i / n) % 1;
          const x = this.castle.x + (i % 2 ? 16 : -18) + Math.sin(t * 6 + i) * 6;
          const y = this.castle.y + 20 - t * 60;
          fx.fillStyle(state === 2 ? 0x2b2622 : 0x6e6a66, 0.45 * (1 - t));
          fx.fillCircle(x, y, 5 + t * 12);
        }
      }
    }
    if (faction !== this.faction) {
      this.faction = faction;
      const c = LOOK.factionColor[faction % LOOK.factionColor.length];
      for (const b of this.gateBanners) b.setTint(c);
    }
    // ambient: dust blowing across the northern camp, fireflies over the southern trees
    const am = this.ambient;
    if (am) {
      am.clear();
      for (const m of this.motes) {
        if (m.south) {
          const a = 0.25 + 0.35 * Math.sin(now / 500 + m.ph);
          am.fillStyle(0xeaff9a, Math.max(0, a));
          am.fillRect(m.x + Math.sin(now / 1300 + m.ph) * 10, m.y + Math.cos(now / 1700 + m.ph) * 6, 2, 2);
        } else {
          const t = (now / 9000 + m.ph) % 1;
          const x = (m.x + t * 260) % this.northEdge;
          am.fillStyle(0xe8c98a, 0.35 * Math.sin(t * Math.PI));
          am.fillRect(x, m.y + Math.sin(t * 12 + m.ph) * 5, 2, 1);
        }
      }
    }
    // river shimmer: short light dashes drifting on the water
    const sh = this.shimmer;
    if (sh) {
      sh.clear();
      this.waterSpots.forEach((w, i) => {
        const t = (now / 1800 + i * 0.37) % 1;
        sh.fillStyle(0xe8f6ff, 0.4 * Math.sin(t * Math.PI));
        sh.fillRect(w.x - 6 + t * 12, w.y, 7, 1);
      });
    }
  }
}
