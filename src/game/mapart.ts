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
// polish under review (?arena2): raised boards with a carved rim, a warm flagstone walkway, a curbed causeway, a
// clearer bridge, corner pillars; the default look stays until it is approved
const V2 = typeof location !== 'undefined' && new URLSearchParams(location.search).has('arena2');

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

type Pat = (name: string, dx?: number, dy?: number) => CanvasPattern;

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
      const stone = V2 && b !== causeway && b !== plaza ? 'walk2' : 'walk';
      ctx.fillStyle = pat(stone);
      ctx.fillRect(b.x, b.y, b.w, b.h);
      // calmer and a step darker than the boards: the walkway frames them instead of competing
      ctx.fillStyle = V2 && stone === 'walk2' ? 'rgba(40,32,26,0.3)' : 'rgba(52,50,50,0.42)';
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }
    // causeway (v2): carved curbs along both long sides
    if (V2) {
      for (const x of [causeway.x, causeway.x + causeway.w - 6]) {
        ctx.fillStyle = pat('rimstone', x, causeway.y);
        ctx.fillRect(x, causeway.y, 6, causeway.h);
        ctx.fillStyle = 'rgba(255,245,230,0.25)';
        ctx.fillRect(x, causeway.y, 1, causeway.h);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(x + 5, causeway.y, 1, causeway.h);
      }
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
    ctx.strokeStyle = V2 ? 'rgba(38,24,12,0.3)' : 'rgba(30,20,12,0.16)';
    ctx.lineWidth = T * (V2 ? 0.5 : 0.62);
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
    const pave = V2 ? ['board_red', 'board_slate'] : ['pave_red', 'pave_slate'];
    const BORDER = 5;
    if (V2) for (const z of [0, 1] as const) this.raisedBoard(ctx, board(z), z, pat);
    else for (const z of [0, 1] as const) {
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
        ctx.fillStyle = V2 ? 'rgba(14,8,4,0.4)' : 'rgba(20,12,6,0.22)';
        ctx.fillRect(x, y, T, 1);
        ctx.fillRect(x, y, 1, T);
        ctx.fillStyle = V2 ? 'rgba(255,240,220,0.12)' : 'rgba(255,240,220,0.07)';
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
    if (V2) this.bridge2(ctx, bridge, pat);
    else {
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
    // (v2) bigger corner pillars at the four outer corners of each ring (홍군 braziers, 청군 lanterns), banners on the
    // board rim's top corners
    const corner2 = (z: 0 | 1) => {
      const r = ring(z);
      const b = board(z);
      const pillar = z === 0 ? 'pillar_brazier' : 'pillar_lantern';
      for (const x of [r.x + 16, r.x + r.w - 16]) {
        add(pillar, x, r.y + 18, { shadow: 0.7 });
        add(pillar, x, r.y + r.h + 2, { shadow: 0.7 });
      }
      const banner = z === 0 ? 'banner_red' : 'banner_blue';
      add(banner, b.x - 5, b.y - 4, { shadow: 0.4 });
      add(banner, b.x + b.w + 5, b.y - 4, { shadow: 0.4, flip: true });
    };
    if (V2) {
      corner2(0);
      corner2(1);
    } else {
      corner(0);
      corner(1);
    }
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
      if (p.frame === 'brazier' || p.frame === 'pillar_brazier') this.fires.push(img);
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

  /**
   * (v2) A raised board: drop shadow onto the walkway, a front face, a carved granite rim (bevel, groove, a row of
   * small 回 motifs), the team trim, tile paving whose tiles sit on the cells, a soft inner shade for depth.
   */
  private raisedBoard(ctx: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }, z: 0 | 1, pat: Pat) {
    const RIM = 10;
    const FACE = 12;
    const o = { x: b.x - RIM, y: b.y - RIM, w: b.w + 2 * RIM, h: b.h + 2 * RIM };
    ctx.save();
    ctx.filter = 'blur(4px)';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(o.x + 9, o.y + 11, o.w, o.h + FACE);
    ctx.restore();
    // front face
    ctx.fillStyle = pat('wall', 0, o.y + o.h);
    ctx.fillRect(o.x, o.y + o.h, o.w, FACE);
    const g = ctx.createLinearGradient(0, o.y + o.h, 0, o.y + o.h + FACE);
    g.addColorStop(0, 'rgba(0,0,0,0.3)');
    g.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = g;
    ctx.fillRect(o.x, o.y + o.h, o.w, FACE);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(o.x, o.y + o.h + FACE - 1, o.w, 1);
    // rim: granite, outer bevel, groove
    ctx.fillStyle = pat('rimstone', o.x, o.y);
    ctx.fillRect(o.x, o.y, o.w, o.h);
    const frame = (inset: number, col: string, rb = false) => {
      ctx.fillStyle = col;
      const x = o.x + inset;
      const y = o.y + inset;
      const w = o.w - 2 * inset;
      const h = o.h - 2 * inset;
      if (!rb) {
        ctx.fillRect(x, y, w, 1);
        ctx.fillRect(x, y, 1, h);
      } else {
        ctx.fillRect(x, y + h - 1, w, 1);
        ctx.fillRect(x + w - 1, y, 1, h);
      }
    };
    frame(0, 'rgba(255,250,240,0.4)');
    frame(1, 'rgba(255,250,240,0.18)');
    frame(0, 'rgba(0,0,0,0.6)', true);
    frame(1, 'rgba(0,0,0,0.3)', true);
    frame(3, 'rgba(0,0,0,0.45)');
    frame(4, 'rgba(255,250,240,0.16)');
    frame(3, 'rgba(255,250,240,0.16)', true);
    // 回 motifs along the rim
    const motif = (x: number, y: number) => {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(x, y, 4, 1);
      ctx.fillRect(x, y + 3, 4, 1);
      ctx.fillRect(x, y, 1, 4);
      ctx.fillRect(x + 3, y, 1, 4);
      ctx.fillStyle = 'rgba(255,250,240,0.22)';
      ctx.fillRect(x + 1, y + 1, 2, 2);
    };
    for (let x = o.x + 8; x + 4 < o.x + o.w - 6; x += 12) {
      motif(x, o.y + 3);
      motif(x, o.y + o.h - 7);
    }
    for (let y = o.y + 14; y + 4 < o.y + o.h - 10; y += 12) {
      motif(o.x + 3, y);
      motif(o.x + o.w - 7, y);
    }
    // paving (tiles on the cells), the paving's own step below the rim, team trim
    ctx.fillStyle = pat(z === 0 ? 'board_red' : 'board_slate', b.x, b.y);
    ctx.fillRect(b.x, b.y, b.w, b.h);
    const inner = ctx.createLinearGradient(b.x, b.y, b.x, b.y + 10);
    inner.addColorStop(0, 'rgba(0,0,0,0.35)');
    inner.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = inner;
    ctx.fillRect(b.x, b.y, b.w, 10);
    const innerL = ctx.createLinearGradient(b.x, b.y, b.x + 8, b.y);
    innerL.addColorStop(0, 'rgba(0,0,0,0.28)');
    innerL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = innerL;
    ctx.fillRect(b.x, b.y, 8, b.h);
    // soft vignette: the middle of the board a touch lighter than its edges
    const v = ctx.createRadialGradient(b.x + b.w / 2, b.y + b.h / 2, b.h * 0.3, b.x + b.w / 2, b.y + b.h / 2, b.w * 0.62);
    v.addColorStop(0, 'rgba(255,245,230,0.05)');
    v.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = v;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = TRIM[z];
    ctx.fillRect(b.x - 2, b.y - 2, b.w + 4, 2);
    ctx.fillRect(b.x - 2, b.y + b.h, b.w + 4, 2);
    ctx.fillRect(b.x - 2, b.y, 2, b.h);
    ctx.fillRect(b.x + b.w, b.y, 2, b.h);
  }

  /**
   * (v2) The top bridge: a stream in stone banks from the top edge runs under it (a dark arch in the parapet), a
   * slab deck lighter than the walkway, a pierced parapet with capped posts on the far side, its shadow on the deck.
   */
  private bridge2(ctx: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }, pat: Pat) {
    const cxm = b.x + b.w / 2;
    const half = 22;
    const top = b.y - 16;
    // stream banks (the water itself is the water layer showing through)
    for (const x of [cxm - half - 6, cxm + half]) {
      ctx.fillStyle = pat('rimstone', x, 0);
      ctx.fillRect(x, 0, 6, top);
      ctx.fillStyle = 'rgba(255,245,230,0.22)';
      ctx.fillRect(x, 0, 1, top);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x + 5, 0, 1, top);
    }
    // the left bank's shadow on the stream (light from the top-left)
    ctx.fillStyle = 'rgba(0,10,16,0.35)';
    ctx.fillRect(cxm - half, 0, 5, top);
    // deck: slabs, lighter than the walkway, dark seams
    ctx.fillStyle = pat('walk', b.x, b.y);
    ctx.fillRect(b.x - 6, b.y, b.w + 12, b.h);
    ctx.fillStyle = 'rgba(235,230,220,0.14)';
    ctx.fillRect(b.x - 6, b.y, b.w + 12, b.h);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let x = b.x - 6; x < b.x + b.w + 6; x += 16) ctx.fillRect(x, b.y, 1, b.h);
    // the parapet's shadow across the deck
    const sh = ctx.createLinearGradient(0, b.y, 0, b.y + 10);
    sh.addColorStop(0, 'rgba(0,0,0,0.4)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh;
    ctx.fillRect(b.x - 6, b.y, b.w + 12, 10);
    // parapet: granite wall with openings, an arch over the stream, capped posts
    ctx.fillStyle = pat('rimstone', b.x, top);
    ctx.fillRect(b.x - 10, top, b.w + 20, 16);
    ctx.fillStyle = 'rgba(255,250,240,0.35)';
    ctx.fillRect(b.x - 10, top, b.w + 20, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(b.x - 10, top + 15, b.w + 20, 1);
    for (let x = b.x - 4; x < b.x + b.w + 4; x += 12) {
      if (Math.abs(x + 3 - cxm) < half + 4) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x, top + 4, 6, 7);
      ctx.fillStyle = 'rgba(255,250,240,0.12)';
      ctx.fillRect(x, top + 10, 6, 1);
    }
    ctx.fillStyle = 'rgba(4,12,18,0.85)';
    ctx.beginPath();
    ctx.ellipse(cxm, top + 16, half, 12, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,250,240,0.25)';
    ctx.fillRect(cxm - half, top + 15, half * 2, 1);
    for (const x of [b.x - 12, cxm - half - 8, cxm + half, b.x + b.w + 4]) {
      ctx.fillStyle = pat('rimstone', x, top - 6);
      ctx.fillRect(x, top - 6, 8, 22);
      ctx.fillStyle = 'rgba(255,250,240,0.4)';
      ctx.fillRect(x, top - 6, 8, 2);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(x + 7, top - 4, 1, 20);
    }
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
