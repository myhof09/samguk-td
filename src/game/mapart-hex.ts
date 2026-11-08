// 축성 map art, composed in code from the geometry (src/sim/map.ts buildMapHex) and existing art: the forest, the
// enemy camp gate and the barracks bar of the 1인 / 2인 경쟁 map (art/map/gptvs.webp, the user's GPT art) around a
// dirt yard with soft edges; the hex ground tiles, the palisade border and the spawn flag from Codex
// (art/map/hex/*.png, log.json); the castle is the 2인 경쟁 map's GPT castle. Walls: the scene places one image per
// wall (hexwall0..2: intact / cracked / almost broken).

import Phaser from 'phaser';
import { GEOHEX } from '../sim';
import { HEX_R } from '../sim/map';
import { MapArt, type MapLayout } from './mapart';

const URLS = import.meta.glob('../../art/map/gptvs{,_castle}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const TILES = import.meta.glob('../../art/map/hex/{ground_*,wall_*,border_*,flag}.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const CASTLE = 'gptvs_castle';
const BG = 'gptvs';
const FOREST = 'hexforest';
/** The texture key of a hex art file: art/map/hex/ground_2.png -> hexart_ground_2. */
const tileKey = (name: string) => `hexart_${name}`;
/** 축성: a wall's picture by HP left (intact / cracked / almost broken). */
export const wallKey = (k: number) => tileKey(`wall_${k > 0.66 ? 0 : k > 0.33 ? 1 : 2}`);
const GROUND = 'hexground';
const CASTLE_W = 192;

/** The corners of a pointy-top hex of corner radius r around (x, y). */
export function hexCorners(x: number, y: number, r: number): { x: number; y: number }[] {
  const out = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 90);
    out.push({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
  }
  return out;
}

/** A crop of `img` whose left / right ends (`side` px), top (`top` px) and bottom (`bottom` px) fade out. */
function feathered(img: CanvasImageSource, sx: number, sy: number, w: number, h: number, side: number, top: number, bottom: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  g.globalCompositeOperation = 'destination-in';
  const hz = g.createLinearGradient(0, 0, w, 0);
  hz.addColorStop(0, 'rgba(0,0,0,0)');
  hz.addColorStop(side / w, 'rgba(0,0,0,1)');
  hz.addColorStop(1 - side / w, 'rgba(0,0,0,1)');
  hz.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hz;
  g.fillRect(0, 0, w, h);
  const vt = g.createLinearGradient(0, 0, 0, h);
  vt.addColorStop(0, 'rgba(0,0,0,0)');
  vt.addColorStop(top / h, 'rgba(0,0,0,1)');
  vt.addColorStop(1 - bottom / h, 'rgba(0,0,0,1)');
  vt.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = vt;
  g.fillRect(0, 0, w, h);
  return c;
}

/** A crop of `img` as a tile that repeats without seams: its last `ov` px faded over its first ones, both ways. */
function seamless(img: CanvasImageSource, sx: number, sy: number, w: number, h: number, ov: number): HTMLCanvasElement {
  const strip = (src: HTMLCanvasElement, horizontal: boolean): HTMLCanvasElement => {
    const tw = horizontal ? src.width - ov : src.width;
    const th = horizontal ? src.height : src.height - ov;
    const out = document.createElement('canvas');
    out.width = tw;
    out.height = th;
    const o = out.getContext('2d')!;
    o.drawImage(src, 0, 0);
    // the cut-off end, faded in over the start
    const end = document.createElement('canvas');
    end.width = horizontal ? ov : tw;
    end.height = horizontal ? th : ov;
    const e = end.getContext('2d')!;
    e.drawImage(src, horizontal ? -tw : 0, horizontal ? 0 : -th);
    const g = horizontal ? e.createLinearGradient(0, 0, ov, 0) : e.createLinearGradient(0, 0, 0, ov);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    e.globalCompositeOperation = 'destination-in';
    e.fillStyle = g;
    e.fillRect(0, 0, end.width, end.height);
    o.drawImage(end, 0, 0);
    return out;
  };
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  return strip(strip(c, true), false);
}

export class MapArtHex {
  playArea = new Phaser.Geom.Rectangle();
  private castle?: Phaser.GameObjects.Image;
  private flashUntil = 0;
  private base: MapArt; // the 2-player art's atlas: the enemy base oval

  constructor(private scene: Phaser.Scene, private L: MapLayout & { W: number; H: number }) {
    this.base = new MapArt(scene, L);
  }

  static preload(scene: Phaser.Scene) {
    for (const [p, url] of Object.entries(URLS)) scene.load.image(p.endsWith('_castle.webp') ? CASTLE : BG, url);
    for (const [p, url] of Object.entries(TILES)) scene.load.image(tileKey(p.split('/').pop()!.replace('.png', '')), url);
  }

  static urls = () => [...Object.values(URLS), ...Object.values(TILES)];

  get ready() {
    return this.base.ready && [CASTLE, BG, tileKey('ground_0'), tileKey('wall_0'), tileKey('flag'), tileKey('border_mid')].every((k) => this.scene.textures.exists(k));
  }

  private img(name: string): HTMLImageElement {
    return this.scene.textures.get(name.startsWith('gpt') ? name : tileKey(name)).getSourceImage() as HTMLImageElement;
  }

  draw(): boolean {
    if (!this.ready) return false;
    this.base.makeOvalTexture();
    const { T, px, py, W, H } = this.L;
    const h = GEOHEX.hex!;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(W);
    canvas.height = Math.ceil(H);
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const bg = this.img(BG);
    // the forest: a trees-and-rocks patch of the 1인 map made seamless (each edge cross-faded into the opposite one),
    // repeated far past the world as one tile sprite (one cheap layer, no big canvas)
    if (!this.scene.textures.exists(FOREST)) this.scene.textures.addCanvas(FOREST, seamless(bg, 90, 560, 450, 155, 64));
    const pad = 30 * T;
    this.scene.add.tileSprite(-pad, -pad, W + 2 * pad, H + 2 * pad, FOREST).setOrigin(0, 0).setDepth(-31);
    const xs = h.cells.map((c) => c.x);
    const ys = h.cells.map((c) => c.y);
    const R = HEX_R * T;
    const x0 = px(Math.min(...xs) - 0.62);
    const x1 = px(Math.max(...xs) + 0.62);
    const y0 = py(h.flag.y - 0.2);
    const y1 = py(GEOHEX.castle.y - 0.3);
    // the enemy camp's gate behind the flag (the 1인 map's camp, its gate over the flag)
    // (drawn after the yard, its ends and top faded into the forest and its foot into the yard: no hard crop edges)
    const gate = { x: 80, y: 0, w: 470, h: 104, gx: 258 };
    const camp = feathered(bg, gate.x, gate.y, gate.w, gate.h, 70, 16, 14);
    const campAt = { x: px(h.flag.x) - (gate.gx - gate.x), y: y0 - gate.h + 22 };
    // the yard: packed dirt, its edge fading into the forest
    ctx.save();
    ctx.shadowColor = 'rgba(70, 52, 30, 0.9)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#5d4529';
    ctx.fillRect(x0 + 4, y0, x1 - x0 - 8, y1 - y0);
    ctx.restore();
    ctx.drawImage(camp, campAt.x, campAt.y);
    // the road from the flag into the top hex, and from the bottom hex to the castle gate
    ctx.fillStyle = '#9c7a44';
    ctx.fillRect(px(h.flag.x) - T * 0.3, y0 - 6, T * 0.6, py(ys[h.spawnCell]) - y0 + 6);
    ctx.fillRect(px(GEOHEX.castle.x) - T * 0.3, py(ys[h.castleCell]), T * 0.6, py(GEOHEX.castle.y) - py(ys[h.castleCell]));
    // every hex: a Codex ground tile (variant by position); the flag's and the castle's hexes (never buildable) darker
    // with a red rim
    const tw = T;
    const th = (T * 111) / 96;
    h.cells.forEach((c, i) => {
      const v = (h.rc[i][0] * 7 + h.rc[i][1] * 13 + ((h.rc[i][0] * h.rc[i][1]) % 5)) % 4;
      ctx.drawImage(this.img(`ground_${v}`), px(c.x) - tw / 2, py(c.y) - th / 2, tw, th);
      if (i === h.spawnCell || i === h.castleCell) {
        const pts = hexCorners(px(c.x), py(c.y), R - 2);
        ctx.beginPath();
        pts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = 'rgba(30, 15, 5, 0.32)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(190, 50, 40, 0.8)';
        ctx.stroke();
      }
    });
    // the palisades left and right (the field's bounds), capped at both ends
    const bw = 20;
    const bh = 48;
    for (const x of [x0 - bw / 2 - 2, x1 - bw / 2 + 2]) {
      ctx.drawImage(this.img('border_top'), x, y0 - 8, bw, (bh * 112) / 96);
      for (let y = y0 - 8 + (bh * 112) / 96; y < y1 - bh; y += bh) ctx.drawImage(this.img('border_mid'), x, y, bw, bh);
      ctx.drawImage(this.img('border_bottom'), x, y1 - bh, bw, bh);
    }
    // the flag: the enemies' way in
    ctx.drawImage(this.img('flag'), px(h.flag.x) - 16 + T * 0.32, py(h.flag.y) - 52 + T * 0.3, 32, 55.5);
    // barracks: the 1인 map's barracks bar, three slots a row
    const bar = { x: 96, y: 446, w: 430, h: 50 };
    const sw = bar.w / 9;
    h.slots.forEach((q, k) => {
      ctx.drawImage(bg, bar.x + (k % 9) * sw, bar.y, sw, bar.h, px(q.x), py(q.y) - 1, T, T + 2);
    });
    this.playArea.setTo(x0, y0, x1 - x0, y1 - y0);
    if (this.scene.textures.exists(GROUND)) this.scene.textures.remove(GROUND);
    this.scene.textures.addCanvas(GROUND, canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.scene.add.image(0, 0, GROUND).setOrigin(0, 0).setDepth(-30);
    this.scene.textures.get(CASTLE).setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.castle = this.scene.add
      .image(px(GEOHEX.castle.x) - CASTLE_W / 2, py(GEOHEX.castle.y) - 42, CASTLE)
      .setOrigin(0, 0)
      .setDepth(-15);
    return true;
  }

  update(now: number, castleHp: number) {
    const c = this.castle;
    if (!c) return;
    const state = castleHp > 60 ? 0 : castleHp >= 30 ? 1 : 2;
    if (castleHp <= 0) c.setTint(0x6b6560);
    else if (now < this.flashUntil) c.setTint(0xff5a4a);
    else if (state) c.setTint(state === 1 ? 0xd9cbbd : 0xc09078);
    else c.clearTint();
  }

  hit(now: number) {
    this.flashUntil = now + 220;
  }

  castleBounds(): Phaser.Geom.Rectangle | null {
    return this.castle?.getBounds() ?? null;
  }

  /** Top y of the castle's HP bar (over its gate). */
  castleBarTop(): number | null {
    return this.castle ? this.castle.y + 30 : null;
  }
}
