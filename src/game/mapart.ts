// Arena map: two clean raised boards (홍군 sandstone, 청군 slate) on stone walkway platforms over calm dark water, a
// stone causeway down the middle to the castle, a stone bridge on the top row. AI-made pixel tiles and props
// (art/arena, FLUX.2 klein with the approved unit renders as the style reference), composed in code on the unchanged
// layout. Rendering only: reads GEO for the layout and the sim state for castle HP / faction.

import Phaser from 'phaser';
import { LOOK } from '../../config/balance';
import { cellPos, GEO } from '../sim';

const URLS = import.meta.glob('../../art/map/arena.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const ATLAS = 'arena';
const GROUND = 'arenaground';
const WATER = ['arenawater0', 'arenawater1'];
export const PX_OVAL = 'pxoval'; // hard-edged oval for unit bases and shadows
const atlasUrl = (ext: string) => Object.entries(URLS).find(([p]) => p.endsWith(ext))?.[1];

export interface MapLayout {
  T: number;
  px: (tx: number) => number;
  py: (ty: number) => number;
  barY: number;
  margin: { left: number; right: number; top: number; bottom: number }; // in tiles
}

const D = { water: -31, ground: -30, decor: -20, castle: -15 };
// team trims: thin line inside each board's carved border
const TRIM = ['#b8322a', '#3d6fb8'];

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

interface Prop {
  frame: string;
  x: number; // bottom-center
  y: number;
  flip?: boolean;
  shadow?: number; // shadow width factor (0 = none)
}

export class MapArt {
  private castle?: Phaser.GameObjects.Image;
  private banners: Phaser.GameObjects.Image[] = [];
  private gates: Phaser.GameObjects.Image[] = [];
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
    const ringW = GEO.gridW + 2;
    const ringH = GEO.gridH + 2;
    this.playArea.setTo(px(0), py(0), GEO.width * T, (GEO.height - 0.2) * T);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    const pat = (name: string, dx = 0, dy = 0) => {
      const p = ctx.createPattern(this.frameCanvas(name), 'repeat')!;
      p.setTransform(new DOMMatrix().translate(dx, dy));
      return p;
    };
    const R = (x: number, y: number, w: number, h: number) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
    type Box = ReturnType<typeof R>;

    // ---------------------------------------------------------------- layout boxes (canvas px)
    const ring = (zone: 0 | 1) => R(px(GEO.zoneOffsetX[zone]), py(0), ringW * T, ringH * T);
    const board = (zone: 0 | 1) => R(px(GEO.zoneOffsetX[zone] + 1), py(1), GEO.gridW * T, GEO.gridH * T);
    const deck = (zone: 0 | 1) => R(px(GEO.zoneOffsetX[zone]), barY - 18, ringW * T, T + 26); // barracks strip + label
    const castleF = this.has('castle_0') ? this.scene.textures.getFrame(ATLAS, 'castle_0') : null;
    const castleBottom = Math.round(py(GEO.castle.y + 2.55));
    const causeway = R(px(cx - 1), py(1), 3 * T, castleBottom - (castleF ? castleF.cutHeight * 0.45 : T) - py(1));
    const laneY = py(midRow);
    const lanes = [R(0, laneY, px(0), T), R(px(GEO.width), laneY, W - px(GEO.width), T)];
    const bridge = R(px(ringW), py(0), (GEO.width - 2 * ringW) * T, T);
    const plaza = castleF ? R(px(GEO.castle.x) - castleF.cutWidth / 2 - 10, castleBottom - castleF.cutHeight * 0.45, castleF.cutWidth + 20, castleF.cutHeight * 0.45 + 8) : null;

    // the stone terrace: both rings with their barracks decks, the causeway, the lanes and the castle plaza
    const terrace: Box[] = [ring(0), ring(1), causeway, ...lanes];
    for (const z of [0, 1] as const) {
      const r = ring(z);
      const d = deck(z);
      terrace.push(R(r.x, r.y + r.h - 4, r.w, d.y + d.h - (r.y + r.h) + 4));
    }
    if (plaza) terrace.push(plaza);

    // ---------------------------------------------------------------- shadows on the water (light from the top-left)
    ctx.save();
    ctx.filter = 'blur(6px)';
    ctx.fillStyle = 'rgba(0,8,14,0.55)';
    for (const b of [...terrace, bridge]) ctx.fillRect(b.x + 7, b.y + 9, b.w, b.h);
    ctx.restore();

    // ---------------------------------------------------------------- terrace: front wall (stone face) under every edge, then the walkway
    const WALL = 12; // visible height of the platform's front face
    for (const b of terrace) {
      ctx.fillStyle = pat('wall', 0, b.y + b.h);
      ctx.fillRect(b.x, b.y + b.h, b.w, WALL);
      const g = ctx.createLinearGradient(0, b.y + b.h, 0, b.y + b.h + WALL);
      g.addColorStop(0, 'rgba(0,0,0,0.15)');
      g.addColorStop(1, 'rgba(0,0,0,0.5)');
      ctx.fillStyle = g;
      ctx.fillRect(b.x, b.y + b.h, b.w, WALL);
    }
    for (const b of terrace) {
      ctx.fillStyle = pat('walk');
      ctx.fillRect(b.x, b.y, b.w, b.h);
      // calmer and a step darker than the boards: the walkway frames them instead of competing
      ctx.fillStyle = 'rgba(52,50,50,0.42)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }
    // the walkway's own edge: a lighter lip at the top / left, a dark line at the bottom / right
    for (const b of terrace) {
      ctx.fillStyle = 'rgba(255,240,220,0.18)';
      ctx.fillRect(b.x, b.y, b.w, 2);
      ctx.fillRect(b.x, b.y, 2, b.h);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(b.x, b.y + b.h - 2, b.w, 2);
      ctx.fillRect(b.x + b.w - 2, b.y, 2, b.h);
    }
    // the road the enemies walk: a soft darker worn band along the ring centre lines, the lanes and the pass
    ctx.save();
    ctx.strokeStyle = 'rgba(30,20,12,0.16)';
    ctx.lineWidth = T * 0.62;
    ctx.lineJoin = 'round';
    ctx.filter = 'blur(5px)';
    for (const z of [0, 1] as const) {
      const r = ring(z);
      ctx.strokeRect(r.x + T / 2, r.y + T / 2, r.w - T, r.h - T);
    }
    ctx.beginPath();
    ctx.moveTo(0, laneY + T / 2);
    ctx.lineTo(px(0) + T / 2, laneY + T / 2);
    ctx.moveTo(px(GEO.width) - T / 2, laneY + T / 2);
    ctx.lineTo(W, laneY + T / 2);
    ctx.moveTo(px(cx + 0.5), py(0.5));
    ctx.lineTo(px(cx + 0.5), causeway.y + causeway.h);
    ctx.stroke();
    ctx.restore();

    // ---------------------------------------------------------------- boards: raised paving, carved border, team trim, faint cell grid
    const pave = ['pave_red', 'pave_slate'];
    const BORDER = 5;
    for (const z of [0, 1] as const) {
      const b = board(z);
      // the board's side face on the walkway below it, and its soft shadow to the bottom-right
      ctx.save();
      ctx.filter = 'blur(3px)';
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(b.x + 4, b.y + 6, b.w + BORDER, b.h + BORDER + 3);
      ctx.restore();
      ctx.fillStyle = pat('wall', 0, b.y + b.h + BORDER);
      ctx.fillRect(b.x - BORDER, b.y + b.h + BORDER, b.w + 2 * BORDER, 5);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(b.x - BORDER, b.y + b.h + BORDER, b.w + 2 * BORDER, 5);
      // carved stone border
      ctx.fillStyle = pat('wall', b.x, b.y);
      ctx.fillRect(b.x - BORDER, b.y - BORDER, b.w + 2 * BORDER, b.h + 2 * BORDER);
      ctx.fillStyle = 'rgba(255,245,230,0.22)';
      ctx.fillRect(b.x - BORDER, b.y - BORDER, b.w + 2 * BORDER, 1);
      ctx.fillRect(b.x - BORDER, b.y - BORDER, 1, b.h + 2 * BORDER);
      // paving
      ctx.fillStyle = pat(pave[z], b.x, b.y);
      ctx.fillRect(b.x, b.y, b.w, b.h);
      // trim inside the border
      ctx.fillStyle = TRIM[z];
      ctx.fillRect(b.x - 1, b.y - 1, b.w + 2, 1);
      ctx.fillRect(b.x - 1, b.y + b.h, b.w + 2, 1);
      ctx.fillRect(b.x - 1, b.y - 1, 1, b.h + 2);
      ctx.fillRect(b.x + b.w, b.y - 1, 1, b.h + 2);
      // inner shade under the top / left border (the paving sits a step below the border)
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(b.x, b.y, b.w, 2);
      ctx.fillRect(b.x, b.y, 2, b.h);
    }
    // centre cells: neutral slate paving, each side with its team trim
    for (const c of GEO.centerCells) {
      const x = px(c.x - 0.5);
      const y = py(c.y - 0.5);
      ctx.fillStyle = pat('pave_slate', x, y);
      ctx.fillRect(x + 2, y + 2, T - 4, T - 4);
      ctx.fillStyle = 'rgba(220,225,230,0.12)';
      ctx.fillRect(x + 2, y + 2, T - 4, T - 4);
      ctx.fillStyle = TRIM[c.x < cx + 0.5 ? 0 : 1];
      ctx.globalAlpha = 0.75;
      ctx.fillRect(x + 2, y + 2, T - 4, 1);
      ctx.fillRect(x + 2, y + T - 3, T - 4, 1);
      ctx.fillRect(x + 2, y + 2, 1, T - 4);
      ctx.fillRect(x + T - 3, y + 2, 1, T - 4);
      ctx.globalAlpha = 1;
    }
    // faint cell grid on the boards
    for (const zone of [0, 1]) {
      for (let c = 0; c < GEO.cellCount; c++) {
        const p = cellPos(GEO, zone, c);
        const x = px(p.x - 0.5);
        const y = py(p.y - 0.5);
        ctx.fillStyle = 'rgba(20,12,6,0.22)';
        ctx.fillRect(x, y, T, 1);
        ctx.fillRect(x, y, 1, T);
        ctx.fillStyle = 'rgba(255,240,220,0.07)';
        ctx.fillRect(x + 1, y + 1, T - 1, 1);
        ctx.fillRect(x + 1, y + 1, 1, T - 1);
      }
    }

    // ---------------------------------------------------------------- barracks: a wooden deck with nine slot frames (a weapon rack strip)
    for (const z of [0, 1] as const) {
      const x0 = px(GEO.zoneOffsetX[z]);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(x0 + 3, barY + 5, 9 * T, T);
      ctx.fillStyle = pat('planks', x0, barY);
      ctx.fillRect(x0, barY, 9 * T, T);
      ctx.fillStyle = 'rgba(255,230,200,0.16)';
      ctx.fillRect(x0, barY, 9 * T, 1);
      for (let i = 0; i < 9; i++) {
        const x = px(GEO.zoneOffsetX[z] + i);
        ctx.fillStyle = 'rgba(25,14,6,0.55)';
        ctx.fillRect(x + 3, barY + 3, T - 6, 2);
        ctx.fillRect(x + 3, barY + T - 5, T - 6, 2);
        ctx.fillRect(x + 3, barY + 3, 2, T - 6);
        ctx.fillRect(x + T - 5, barY + 3, 2, T - 6);
        ctx.fillStyle = TRIM[z];
        ctx.globalAlpha = 0.5;
        ctx.fillRect(x + 5, barY + 5, T - 10, 1);
        ctx.globalAlpha = 1;
      }
    }

    // ---------------------------------------------------------------- stone bridge on the top row between the rings: walkway deck, a
    // carved parapet with posts on its far side, the deck edge darker where it meets the rings
    {
      const b = bridge;
      ctx.fillStyle = pat('walk', b.x, b.y);
      ctx.fillRect(b.x - 4, b.y, b.w + 8, b.h);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(b.x - 4, b.y, b.w + 8, b.h);
      ctx.fillStyle = pat('wall', b.x, b.y - 9);
      ctx.fillRect(b.x - 6, b.y - 9, b.w + 12, 9);
      ctx.fillStyle = 'rgba(255,245,230,0.25)';
      ctx.fillRect(b.x - 6, b.y - 9, b.w + 12, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(b.x - 6, b.y - 1, b.w + 12, 1);
      for (let x = b.x - 6; x <= b.x + b.w + 2; x += Math.round(b.w / 4)) {
        ctx.fillStyle = pat('wall', x, b.y - 14);
        ctx.fillRect(x, b.y - 14, 6, 14);
        ctx.fillStyle = 'rgba(255,245,230,0.3)';
        ctx.fillRect(x, b.y - 14, 6, 1);
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(x + 5, b.y - 13, 1, 13);
      }
    }

    if (this.scene.textures.exists(GROUND)) this.scene.textures.remove(GROUND);
    this.scene.textures.addCanvas(GROUND, canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.scene.add.image(0, 0, GROUND).setOrigin(0, 0).setDepth(D.ground);

    // ---------------------------------------------------------------- water: dark tiled water, a stream from the top edge under the
    // bridge, soft mist and darker edges, two frames (shimmer)
    const mist = document.createElement('canvas');
    mist.width = W;
    mist.height = H;
    const mg = mist.getContext('2d')!;
    const mimg = mg.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = 0.6 * vnoise(x, y, 90, 41) + 0.4 * vnoise(x, y, 33, 42);
        const edge = Math.min(x, W - 1 - x, y, H - 1 - y) / 120; // 0 at the canvas edge
        const k = (y * W + x) * 4;
        const fog = Math.max(0, n - 0.45) * 0.55;
        const dark = Math.max(0, 1 - edge) * 0.35;
        // mist: light blue-grey veils; edges: darker
        mimg.data[k] = 190 * fog / (fog + dark + 1e-6);
        mimg.data[k + 1] = 205 * fog / (fog + dark + 1e-6);
        mimg.data[k + 2] = 215 * fog / (fog + dark + 1e-6);
        mimg.data[k + 3] = Math.round(255 * Math.min(0.6, fog + dark));
      }
    }
    mg.putImageData(mimg, 0, 0);
    WATER.forEach((key, f) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      g.fillStyle = g.createPattern(this.frameCanvas(f ? 'water_b' : 'water'), 'repeat')!;
      g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(4,14,22,0.28)'; // calmer, darker than the boards
      g.fillRect(0, 0, W, H);
      g.drawImage(mist, 0, 0);
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      this.scene.textures.addCanvas(key, c)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
      this.water.push(this.scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(D.water).setVisible(f === 0));
    });

    // ---------------------------------------------------------------- props
    const props: Prop[] = [];
    const add = (frame: string, x: number, y: number, o: Partial<Prop> = {}) => {
      if (this.has(frame)) props.push({ frame, x: Math.round(x), y: Math.round(y), shadow: 1, ...o });
    };
    // spawn gates on the lanes at the map edges
    add('gate', px(-margin.left + 0.75), laneY + T + 4, { shadow: 0.7 });
    add('gate', px(GEO.width + margin.right - 0.75), laneY + T + 4, { shadow: 0.7, flip: true });
    // board corners: 홍군 red banners + bronze braziers, 청군 blue banners + stone lanterns, on small stone plinths over the water
    const corner = (z: 0 | 1) => {
      const r = ring(z);
      const outer = z === 0 ? r.x : r.x + r.w;
      const dir = z === 0 ? -1 : 1;
      const banner = z === 0 ? 'banner_red' : 'banner_blue';
      const light = z === 0 ? 'brazier' : 'lantern';
      add(banner, outer + dir * 18, r.y + T * 1.6, { shadow: 0.4 });
      add(banner, outer + dir * 18, r.y + r.h + 10, { shadow: 0.4 });
      add(light, outer + dir * 20, laneY - 18, { shadow: 0.5 });
      add(light, outer + dir * 20, laneY + T + 40, { shadow: 0.5 });
    };
    corner(0);
    corner(1);
    // weapon racks at the outer ends of the barracks decks
    add('rack', px(-0.4), barY + T - 2, { shadow: 0.5 });
    add('rack', px(GEO.width + 0.4), barY + T - 2, { shadow: 0.5, flip: true });
    // a few trees, rocks and reeds at the edges of the water (outside the HUD corners)
    add('pine', px(-1.3), py(-0.1));
    add('willow', px(GEO.width + 1.2), py(-0.15), { flip: true });
    add('pine', px(GEO.width + 1.4), py(GEO.gridH + 3.6));
    add('willow', px(cx - 3.2), H - 4);
    add('pine', px(cx + 5.6), H - 2, { flip: true });
    add('rocks', px(-1.2), py(GEO.gridH + 2.2));
    add('rocks', px(cx + 3.2), py(GEO.height + 1.9), { flip: true });
    add('reeds', px(cx - 2.2), py(GEO.height + 1.2));
    add('reeds', px(GEO.width + 0.9), py(GEO.gridH + 2.4), { flip: true });
    add('reeds', px(-0.9), py(0.2), { flip: true });

    // soft shadows (bottom-right of each prop) on a layer just above the ground
    const sh = this.scene.add.graphics().setDepth(D.ground + 0.5);
    for (const p of props) {
      if (!p.shadow) continue;
      const f = this.scene.textures.getFrame(ATLAS, p.frame);
      const w = f.cutWidth * 0.8 * p.shadow;
      sh.fillStyle(0x000000, 0.28);
      sh.fillEllipse(p.x + 6, p.y - 2, w, w * 0.32);
    }
    for (const p of props) {
      const img = this.scene.add.image(p.x, p.y, ATLAS, p.frame).setOrigin(0.5, 1).setDepth(D.decor + p.y / 1000).setFlipX(!!p.flip);
      if (p.frame === 'brazier') this.fires.push(img);
      if (p.frame === 'gate') this.gates.push(img);
      if (p.frame.startsWith('banner')) this.banners.push(img);
    }

    // castle: three states (intact / damaged / burning), at the end of the causeway
    const castleFrame = this.has('castle_0') ? 'castle_0' : 'castle';
    this.castle = this.scene.add.image(Math.round(px(GEO.castle.x)), castleBottom, ATLAS, castleFrame).setOrigin(0.5, 1).setDepth(D.castle);

    // debug: native-resolution snapshot of the whole map (WebP data URL), for docs/screenshots
    (window as unknown as { __mapShot: () => Promise<string> }).__mapShot = () =>
      new Promise((res) => this.scene.game.renderer.snapshot((img) => res((img as HTMLImageElement).src), 'image/webp', 0.92));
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
    // braziers flicker, banners sway a little
    for (const [i, f] of this.fires.entries()) f.setScale(1, 1 + 0.05 * Math.sin(now / 90 + i * 2));
    for (const [i, b] of this.banners.entries()) b.setScale(1 + 0.02 * Math.sin(now / 700 + i), 1);
    // spawn gates take the colour of this round's enemy faction (a faint tint)
    if (faction !== this.faction) {
      this.faction = faction;
      const c = Phaser.Display.Color.IntegerToColor(LOOK.factionColor[faction % LOOK.factionColor.length]);
      const t = Phaser.Display.Color.GetColor(Math.round(200 + c.red * 0.22), Math.round(200 + c.green * 0.22), Math.round(200 + c.blue * 0.22));
      for (const g of this.gates) g.setTint(t);
    }
    const frame = Math.floor(now / 700) % 2;
    this.water.forEach((w, i) => w.setVisible(i === frame));
  }
}
