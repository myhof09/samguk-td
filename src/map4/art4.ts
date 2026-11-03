// 4-player map art (prototype): the arena map's look (same atlas: walkway stone, carved boards, slate paving, water,
// castle, gates, pillars, banners) composed on the 2 x 2 layout of geo4.ts. Rendering only.

import Phaser from 'phaser';
import type { Map4, P } from './geo4';
import { paintRoads, paintStone } from '../game/roadpaint';

const URLS = import.meta.glob('../../art/map/arena.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
// the 4-player map composed from the user's GPT art (art/map/build_gpt4p.py): background + its castle sprite
const GPT_URLS = import.meta.glob('../../art/map/gpt4p{,_castle}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const GPT_BOX = Object.values(import.meta.glob('../../art/map/gpt4p_castle.json', { eager: true, import: 'default' }))[0] as
  | { x: number; y: number; w: number; h: number }
  | undefined;
const GPT4 = 'gpt4p';
const GPT4_CASTLE = 'gpt4p_castle';
export const ATLAS4 = 'arena';
const url = (ext: string) => Object.entries(URLS).find(([p]) => p.endsWith(ext))?.[1];

/** Team colors: 1 홍 · 2 청 · 3 황 · 4 녹. */
export const TEAM4 = [
  { name: '홍', css: '#b8322a', hex: 0xb8322a, board: 'board_red', tint: '' },
  { name: '청', css: '#3d6fb8', hex: 0x3d6fb8, board: 'board_slate', tint: '' },
  { name: '황', css: '#d4a52a', hex: 0xd4a52a, board: 'board_red', tint: 'rgba(214,170,50,0.32)' },
  { name: '녹', css: '#2f9e4f', hex: 0x2f9e4f, board: 'board_slate', tint: 'rgba(60,150,80,0.30)' },
];
const SHARED_TRIM = '#e9dcb8';

function hash(x: number, y: number, s = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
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

/** The 4-player map's files (prefetched for a later mode switch). */
export const art4Urls = () => [url('.webp'), url('.json'), ...Object.values(GPT_URLS)].filter((u): u is string => !!u);

export function preloadArt4(scene: Phaser.Scene) {
  const img = url('.webp');
  const json = url('.json');
  if (img && json) scene.load.atlas(ATLAS4, img, json);
  for (const [p, u] of Object.entries(GPT_URLS)) scene.load.image(p.endsWith('_castle.webp') ? GPT4_CASTLE : GPT4, u);
}

export interface Layout4 {
  T: number;
  M: number; // margin tiles around the map (the lanes reach out to the edge)
  W: number;
  H: number;
  px: (x: number) => number;
  py: (y: number) => number;
  barY?: (zone: number) => number; // the game: each player's barracks deck under its zone (px, top)
  sea?: number; // the game: plain water this far (px) past the map on every side (a panned or zoomed-out camera never shows black)
}

/** The preview page's layout: the map with M tiles of water around it. */
export function layout4(m: Map4, T: number, M: number): Layout4 {
  return { T, M, W: (m.width + 2 * M) * T, H: (m.height + 2 * M + 1) * T, px: (x) => Math.round((x + M) * T), py: (y) => Math.round((y + M) * T) };
}

export interface Drawn4 {
  W: number;
  H: number;
  px: (x: number) => number;
  py: (y: number) => number;
  castle?: Phaser.GameObjects.Image;
  gate?: number; // the castle HP bar's top (over the art's gate)
}

/** Draws the map (and the barracks decks when the layout has them). */
export function drawMap4(scene: Phaser.Scene, m: Map4, L: Layout4): Drawn4 {
  // the game's world (the GPT art is made for it: 2 tiles of margin, 1584 x 1344): the composed art
  if (L.barY && scene.textures.exists(GPT4) && scene.textures.exists(GPT4_CASTLE) && GPT_BOX && L.W === 1584) return drawGpt4(scene, m, L);
  const { T, M, W, H, px, py } = L;
  const frame = (name: string): HTMLCanvasElement => {
    const f = scene.textures.getFrame(ATLAS4, name);
    const c = document.createElement('canvas');
    c.width = f.cutWidth;
    c.height = f.cutHeight;
    c.getContext('2d')!.drawImage(f.source.image as HTMLImageElement, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, f.cutWidth, f.cutHeight);
    return c;
  };
  const cache = new Map<string, HTMLCanvasElement>();
  const fc = (n: string) => cache.get(n) ?? (cache.set(n, frame(n)), cache.get(n)!);

  // ---------------------------------------------------------------- water (2 frames: shimmer)
  const mist = document.createElement('canvas');
  mist.width = W;
  mist.height = H;
  const mg = mist.getContext('2d')!;
  const mi = mg.createImageData(W, H);
  for (let y = 0; y < H; y += 1)
    for (let x = 0; x < W; x += 1) {
      const n = 0.6 * vnoise(x, y, 90, 41) + 0.4 * vnoise(x, y, 33, 42);
      const edge = Math.min(x, W - 1 - x, y, H - 1 - y) / 120;
      const k = (y * W + x) * 4;
      const fog = Math.max(0, n - 0.45) * 0.55;
      const dark = L.sea ? 0 : Math.max(0, 1 - edge) * 0.35; // no dark rim when the water goes on past the map
      mi.data[k] = (190 * fog) / (fog + dark + 1e-6);
      mi.data[k + 1] = (205 * fog) / (fog + dark + 1e-6);
      mi.data[k + 2] = (215 * fog) / (fog + dark + 1e-6);
      mi.data[k + 3] = Math.round(255 * Math.min(0.6, fog + dark));
    }
  mg.putImageData(mi, 0, 0);
  const water: Phaser.GameObjects.Image[] = [];
  ['m4water0', 'm4water1'].forEach((k, f) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.fillStyle = g.createPattern(fc(f ? 'water_b' : 'water'), 'repeat')!;
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(4,14,22,0.28)';
    g.fillRect(0, 0, W, H);
    g.drawImage(mist, 0, 0);
    if (scene.textures.exists(k)) scene.textures.remove(k);
    scene.textures.addCanvas(k, c)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
    water.push(scene.add.image(0, 0, k).setOrigin(0, 0).setDepth(-31).setVisible(f === 0));
  });
  if (L.sea) {
    const sea = L.sea;
    ['m4sea0', 'm4sea1'].forEach((k, f) => {
      if (scene.textures.exists(k)) scene.textures.remove(k);
      const t = fc(f ? 'water_b' : 'water');
      scene.textures.addCanvas(k, t)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
      const ts = scene.add.tileSprite(-sea, -sea, W + 2 * sea, H + 2 * sea, k).setOrigin(0, 0).setDepth(-33).setVisible(f === 0);
      ts.setTilePosition((((-sea) % t.width) + t.width) % t.width, (((-sea) % t.height) + t.height) % t.height);
      water.push(ts as unknown as Phaser.GameObjects.Image);
    });
    scene.add.rectangle(-sea, -sea, W + 2 * sea, H + 2 * sea, 0x040e16, 0.28).setOrigin(0, 0).setDepth(-32);
  }
  scene.time.addEvent({ delay: 700, loop: true, callback: () => water.forEach((w) => w.setVisible(!w.visible)) });

  // ---------------------------------------------------------------- the stone platform: rings, lanes, shared roads and cells, plaza
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const pat = (name: string, dx = 0, dy = 0) => {
    const p = ctx.createPattern(fc(name), 'repeat')!;
    p.setTransform(new DOMMatrix().translate(dx, dy));
    return p;
  };
  const key = (x: number, y: number) => `${x},${y}`;
  const plat = new Map<string, 'ring' | 'road'>();
  const midRow = Math.floor((m.gridH + 1) / 2);
  for (const z of m.zones) {
    for (let y = z.oy; y < z.oy + m.ringH; y++) for (let x = z.ox; x < z.ox + m.ringW; x++) plat.set(key(x, y), 'ring');
    // the lane from the map edge to the entrance
    const y = z.oy + midRow;
    const [a, b] = z.outerLeft ? [-M, z.ox - 1] : [z.ox + m.ringW, m.width + M - 1];
    for (let x = a; x <= b; x++) plat.set(key(x, y), 'ring');
  }
  for (const t of m.roadTiles) plat.set(t, 'road');
  for (const c of m.sharedCells) plat.set(key(Math.floor(c.x), Math.floor(c.y)), 'road');
  // castle plaza (left middle) and the inside of the central loop
  for (const p of m.plaza) plat.set(key(p.x, p.y), 'road');
  const tiles = [...plat.entries()].map(([k, kind]) => {
    const [x, y] = k.split(',').map(Number);
    return { x, y, kind };
  });
  const isPlat = (x: number, y: number) => plat.has(key(x, y));
  // shadows on the water
  ctx.save();
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = 'rgba(0,8,14,0.55)';
  for (const t of tiles) ctx.fillRect(px(t.x) + 7, py(t.y) + 9, T, T);
  ctx.restore();
  // front walls under exposed bottom edges
  const WALL = 12;
  for (const t of tiles) {
    if (isPlat(t.x, t.y + 1)) continue;
    const x = px(t.x);
    const y = py(t.y + 1);
    ctx.fillStyle = pat('wall', 0, y);
    ctx.fillRect(x, y, T, WALL);
    const g = ctx.createLinearGradient(0, y, 0, y + WALL);
    g.addColorStop(0, 'rgba(0,0,0,0.15)');
    g.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, T, WALL);
  }
  // walkway stone (warm on the rings and lanes, grey on the shared roads), lips on the open edges
  for (const t of tiles) {
    const x = px(t.x);
    const y = py(t.y);
    const stone = t.kind === 'ring' ? 'walk2' : 'walk';
    ctx.fillStyle = pat(stone);
    ctx.fillRect(x, y, T, T);
    ctx.fillStyle = stone === 'walk2' ? 'rgba(40,32,26,0.3)' : 'rgba(52,50,50,0.42)';
    ctx.fillRect(x, y, T, T);
    ctx.fillStyle = 'rgba(255,240,220,0.18)';
    if (!isPlat(t.x, t.y - 1)) ctx.fillRect(x, y, T, 2);
    if (!isPlat(t.x - 1, t.y)) ctx.fillRect(x, y, 2, T);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    if (!isPlat(t.x, t.y + 1)) ctx.fillRect(x, y + T - 2, T, 2);
    if (!isPlat(t.x + 1, t.y)) ctx.fillRect(x + T - 2, y, 2, T);
  }
  // the road the enemies walk: rounded dirt roads along every zone's route (lane, loop, exit, shared road), the same
  // style as the 2-player map
  paintRoads(ctx, W, H, {
    lines: m.zones.map((z) => [{ x: z.outerLeft ? 0 : W, y: py(z.path[0].y) }, ...z.path.map((p) => ({ x: px(p.x), y: py(p.y) }))]),
    halfWidth: 20,
    corner: 30,
  });
  // the central loop: a carved rim round its inside (the island of shared cells the enemies circle)
  {
    const lp = m.loop;
    const x0 = px(lp.x0 + 1) - 3;
    const y0 = py(lp.y0 + 1) - 3;
    const w = (lp.x1 - lp.x0 - 1) * T + 6;
    const h = (lp.y1 - lp.y0 - 1) * T + 6;
    ctx.fillStyle = pat('rimstone', x0, y0);
    for (const [x, y, ww, hh] of [[x0, y0, w, 6], [x0, y0 + h - 6, w, 6], [x0, y0, 6, h], [x0 + w - 6, y0, 6, h]]) ctx.fillRect(x, y, ww, hh);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x0 + 6, y0 + 6, w - 12, 1);
    ctx.fillRect(x0 + 6, y0 + 6, 1, h - 12);
  }

  // ---------------------------------------------------------------- the four boards (carved rim, team trim, tiles)
  m.zones.forEach((z, i) => raisedBoard(ctx, { x: px(z.ox + 1), y: py(z.oy + 1), w: m.gridW * T, h: m.gridH * T }, TEAM4[i], pat));
  // the board cells' grid
  for (const z of m.zones)
    for (let gy = 1; gy <= m.gridH; gy++)
      for (let gx = 1; gx <= m.gridW; gx++) {
        const x = px(z.ox + gx);
        const y = py(z.oy + gy);
        ctx.fillStyle = 'rgba(14,8,4,0.4)';
        ctx.fillRect(x, y, T, 1);
        ctx.fillRect(x, y, 1, T);
        ctx.fillStyle = 'rgba(255,240,220,0.12)';
        ctx.fillRect(x + 1, y + 1, T - 1, 1);
        ctx.fillRect(x + 1, y + 1, 1, T - 1);
      }
  // ---------------------------------------------------------------- shared cells: slate paving, a neutral (light) trim
  for (const c of m.sharedCells) {
    const x = px(c.x - 0.5);
    const y = py(c.y - 0.5);
    ctx.fillStyle = pat('pave_slate', x, y);
    ctx.fillRect(x + 2, y + 2, T - 4, T - 4);
    ctx.fillStyle = 'rgba(220,225,230,0.12)';
    ctx.fillRect(x + 2, y + 2, T - 4, T - 4);
    ctx.strokeStyle = SHARED_TRIM;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 2.5, y + 2.5, T - 5, T - 5);
    ctx.globalAlpha = 1;
  }

  // barracks decks: a wooden strip of slot frames under each zone, the team's color on the frames
  if (L.barY) {
    m.zones.forEach((z, i) => {
      const x0 = px(z.ox);
      const y0 = L.barY!(i);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(x0 + 3, y0 + 5, 9 * T, T);
      ctx.fillStyle = pat('planks', x0, y0);
      ctx.fillRect(x0, y0, 9 * T, T);
      ctx.fillStyle = 'rgba(255,230,200,0.16)';
      ctx.fillRect(x0, y0, 9 * T, 1);
      for (let k = 0; k < 9; k++) {
        const x = x0 + k * T;
        ctx.fillStyle = 'rgba(25,14,6,0.55)';
        ctx.fillRect(x + 3, y0 + 3, T - 6, 2);
        ctx.fillRect(x + 3, y0 + T - 5, T - 6, 2);
        ctx.fillRect(x + 3, y0 + 3, 2, T - 6);
        ctx.fillRect(x + T - 5, y0 + 3, 2, T - 6);
        ctx.fillStyle = TEAM4[i].css;
        ctx.globalAlpha = 0.6;
        ctx.fillRect(x + 5, y0 + 5, T - 10, 1);
        ctx.globalAlpha = 1;
      }
    });
  }
  if (scene.textures.exists('m4ground')) scene.textures.remove('m4ground');
  scene.textures.addCanvas('m4ground', canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
  scene.add.image(0, 0, 'm4ground').setOrigin(0, 0).setDepth(-30);

  // ---------------------------------------------------------------- props: gates at the entrances, corner pillars, banners, castle
  const add = (f: string, x: number, y: number, o: { flip?: boolean; tint?: number; shadow?: number } = {}) => {
    if (!scene.textures.get(ATLAS4).has(f)) return;
    const fr = scene.textures.getFrame(ATLAS4, f);
    if (o.shadow !== 0) scene.add.ellipse(x + 6, y - 2, fr.cutWidth * 0.8 * (o.shadow ?? 1), fr.cutWidth * 0.26 * (o.shadow ?? 1), 0x000000, 0.28).setDepth(-29.5);
    const img = scene.add.image(x, y, ATLAS4, f).setOrigin(0.5, 1).setDepth(-20 + y / 10000).setFlipX(!!o.flip);
    if (o.tint !== undefined) img.setTint(o.tint);
  };
  m.zones.forEach((z, i) => {
    const y = py(z.oy + midRow) + T + 4;
    add('gate', z.outerLeft ? px(-M + 0.75) : px(m.width + M - 0.75), y, { flip: !z.outerLeft, shadow: 0.7 });
    const r = { x: px(z.ox), y: py(z.oy), w: m.ringW * T, h: m.ringH * T };
    const pillar = i % 2 === 0 ? 'pillar_brazier' : 'pillar_lantern';
    for (const x of [r.x + 16, r.x + r.w - 16]) {
      add(pillar, x, r.y + 18, { shadow: 0.7 });
      add(pillar, x, r.y + r.h + 2, { shadow: 0.7 });
    }
    const banner = i === 1 || i === 3 ? 'banner_blue' : 'banner_red';
    const tint = i === 2 ? 0xffe08a : i === 3 ? 0x9be0a8 : undefined;
    const bx = px(z.ox + 1);
    const by = py(z.oy + 1);
    add(banner, bx - 5, by - 4, { shadow: 0.4, tint });
    add(banner, bx + m.gridW * T + 5, by - 4, { shadow: 0.4, flip: true, tint });
  });
  add('pine', px(-M + 0.6), py(-0.2));
  add('willow', px(m.width + M - 0.6), py(-0.2), { flip: true });
  add('rocks', px(m.castle.x - 3.2), py(m.castle.y + 2.2));
  add('reeds', px(m.castle.x + 2.9), py(m.castle.y + 2.1), { flip: true });
  const castleY = py(m.castle.y + 1.6);
  const castle = scene.textures.get(ATLAS4).has('castle_0') ? scene.add.image(px(m.castle.x), castleY, ATLAS4, 'castle_0').setOrigin(0.5, 1).setDepth(-15) : undefined;
  return { W, H, px, py, castle };
}

/**
 * The 4-player map from the user's GPT art (art/map/build_gpt4p.py): forest, rivers, bridges, plazas, bars and the
 * camps' props are in the picture; drawn here from the geometry: the roads every zone's enemies walk (rounded,
 * organic, src/game/roadpaint.ts), the shared cells (paved from the central stone patch), the castle sprite.
 */
function drawGpt4(scene: Phaser.Scene, m: Map4, L: Layout4): Drawn4 {
  const { T, W, H, px, py } = L;
  const src = scene.textures.get(GPT4).getSourceImage() as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, 0, 0);
  // roads: from the bridge ends (the map edge tiles) along every zone's path
  paintRoads(ctx, W, H, {
    lines: m.zones.map((z) => [{ x: z.outerLeft ? px(0) - 4 : px(m.width) + 4, y: py(z.path[0].y) }, ...z.path.map((p) => ({ x: px(p.x), y: py(p.y) }))]),
    halfWidth: 20,
    corner: 30,
  });
  // shared cells: mossy stone strips (rounded, paved from the central patch, src/game/roadpaint.ts), a faint cell grid
  const patch = ctx.getImageData(px(m.loop.x0 + 1), py(m.loop.y0 + 1), 3 * T, 3 * T);
  const cells = m.sharedCells.map((c) => ({ x: px(c.x - 0.5), y: py(c.y - 0.5), w: T, h: T }));
  paintStone(ctx, W, H, cells, (x, y) => {
    const k = ((y % (3 * T)) * 3 * T + (x % (3 * T))) * 4;
    return [patch.data[k], patch.data[k + 1], patch.data[k + 2]];
  });
  for (const c of cells) {
    ctx.fillStyle = 'rgba(30,22,14,0.35)';
    ctx.fillRect(c.x, c.y, T, 1);
    ctx.fillRect(c.x, c.y, 1, T);
  }
  if (scene.textures.exists('m4ground')) scene.textures.remove('m4ground');
  scene.textures.addCanvas('m4ground', canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
  scene.add.image(0, 0, 'm4ground').setOrigin(0, 0).setDepth(-30);
  if (L.sea) scene.add.rectangle(-L.sea, -L.sea, W + 2 * L.sea, H + 2 * L.sea, 0x1d3a18, 1).setOrigin(0, 0).setDepth(-33); // forest green past the map
  scene.textures.get(GPT4_CASTLE).setFilter(Phaser.Textures.FilterMode.NEAREST);
  const castle = scene.add.image(GPT_BOX!.x, GPT_BOX!.y, GPT4_CASTLE).setOrigin(0, 0).setDepth(-15);
  return { W, H, px, py, castle, gate: GPT_BOX!.y + 70 };
}

/** The 4-player map in the game scene: the same face as src/game/mapart.ts's MapArt (castle states, hit flash). */
export class MapArt4 {
  playArea = new Phaser.Geom.Rectangle();
  private castle?: Phaser.GameObjects.Image;
  private flashUntil = 0;
  private gate = 0;

  constructor(private scene: Phaser.Scene, private m: Map4, private L: Layout4) {}

  get ready() {
    return this.scene.textures.exists(ATLAS4);
  }

  draw(): boolean {
    if (!this.ready) return false;
    const d = drawMap4(this.scene, this.m, this.L);
    this.castle = d.castle;
    this.gate = d.gate ?? 0;
    this.playArea.setTo(this.L.px(0), this.L.py(0), this.m.width * this.L.T, this.m.height * this.L.T);
    return true;
  }

  update(now: number, castleHp: number, _faction?: number) {
    if (!this.castle) return;
    const state = castleHp > 60 ? 0 : castleHp >= 30 ? 1 : 2;
    if (!this.gate && this.scene.textures.get(ATLAS4).has(`castle_${state}`)) this.castle.setFrame(`castle_${state}`);
    if (now < this.flashUntil) this.castle.setTint(0xff5a4a);
    else if (this.gate && state) this.castle.setTint(state === 1 ? 0xd9cbbd : 0xc09078); // one picture, darker when hurt
    else this.castle.clearTint();
  }

  hit(now: number) {
    this.flashUntil = now + 220;
  }

  castleBounds(): Phaser.Geom.Rectangle | null {
    return this.castle ? this.castle.getBounds() : null;
  }

  /** Top y of the castle HP bar on the GPT map (over the gate). */
  castleBarTop(): number | null {
    return this.gate || null;
  }
}

type Pat = (name: string, dx?: number, dy?: number) => CanvasPattern;

/** The arena's carved board (same look as src/game/mapart.ts raisedBoard), any team color. */
function raisedBoard(ctx: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }, team: (typeof TEAM4)[number], pat: Pat) {
  const RIM = 10;
  const FACE = 12;
  const o = { x: b.x - RIM, y: b.y - RIM, w: b.w + 2 * RIM, h: b.h + 2 * RIM };
  ctx.save();
  ctx.filter = 'blur(4px)';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(o.x + 9, o.y + 11, o.w, o.h + FACE);
  ctx.restore();
  ctx.fillStyle = pat('wall', 0, o.y + o.h);
  ctx.fillRect(o.x, o.y + o.h, o.w, FACE);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(o.x, o.y + o.h, o.w, FACE);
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
  frame(0, 'rgba(0,0,0,0.6)', true);
  frame(3, 'rgba(0,0,0,0.45)');
  frame(3, 'rgba(255,250,240,0.16)', true);
  for (let x = o.x + 8; x + 4 < o.x + o.w - 6; x += 12)
    for (const y of [o.y + 3, o.y + o.h - 7]) {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(x, y, 4, 1);
      ctx.fillRect(x, y + 3, 4, 1);
      ctx.fillRect(x, y, 1, 4);
      ctx.fillRect(x + 3, y, 1, 4);
    }
  ctx.fillStyle = pat(team.board, b.x, b.y);
  ctx.fillRect(b.x, b.y, b.w, b.h);
  if (team.tint) {
    ctx.fillStyle = team.tint;
    ctx.fillRect(b.x, b.y, b.w, b.h);
  }
  const inner = ctx.createLinearGradient(b.x, b.y, b.x, b.y + 10);
  inner.addColorStop(0, 'rgba(0,0,0,0.35)');
  inner.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = inner;
  ctx.fillRect(b.x, b.y, b.w, 10);
  ctx.fillStyle = team.css;
  ctx.fillRect(b.x - 2, b.y - 2, b.w + 4, 2);
  ctx.fillRect(b.x - 2, b.y + b.h, b.w + 4, 2);
  ctx.fillRect(b.x - 2, b.y, 2, b.h);
  ctx.fillRect(b.x + b.w, b.y, 2, b.h);
}

export type { P };
