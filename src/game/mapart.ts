// Map art (batch 2): ground tiles, roads with grass edges, bridge, the stone pass (center corridor),
// castle states, decorations and small animations, all from one WebP atlas (art/map/atlas.*).
// Rendering only: reads GEO for the layout and the sim state for castle HP / faction.

import Phaser from 'phaser';
import { BALANCE, LOOK } from '../../config/balance';
import { cellNextToRoad, cellPos, GEO } from '../sim';

const URLS = import.meta.glob('../../art/map/atlas.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const ATLAS = 'mapart';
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

const D = { ground: -30, road: -29, edge: -28, cell: -27, wall: -26, decor: -20, castle: -15 };
const A_COLOR = 0xf9a825;
const B_COLOR = 0x4fc3f7;

export class MapArt {
  private anims: Anim[] = [];
  private castle?: Phaser.GameObjects.Image;
  private gateBanners: Phaser.GameObjects.Image[] = [];
  private shimmer?: Phaser.GameObjects.Graphics;
  private water: { x: number; y: number; w: number; h: number }[] = [];
  private flashUntil = 0;
  private faction = -1;
  private castleFx?: Phaser.GameObjects.Graphics;
  private castleFlames: Phaser.GameObjects.Image[] = [];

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

  /** Static map + animated props. Returns false when the atlas is missing (fallback to shapes). */
  draw(): boolean {
    if (!this.ready) return false;
    this.scene.textures.get(ATLAS).setFilter(Phaser.Textures.FilterMode.NEAREST);
    const { T, px, py, margin } = this.L;
    const x0 = -margin.left;
    const x1 = GEO.width + margin.right;
    const y0 = -margin.top;
    const y1 = GEO.height + margin.bottom;
    const cx = GEO.corridorX;
    const midRow = Math.floor((GEO.gridH + 1) / 2);
    const bx = GEO.zoneOffsetX[1];
    const ringW = GEO.gridW + 2;
    const sub = (x: number, y: number) => (((y % 3) + 3) % 3) * 3 + (((x % 3) + 3) % 3);

    // ---------------------------------------------------------------- road set
    type Kind = 'a' | 'b' | 'bridge' | 'pass';
    const road = new Map<string, Kind>();
    const key = (x: number, y: number) => `${x},${y}`;
    for (const [ox, kind] of [[0, 'a'], [bx, 'b']] as const) {
      for (let x = 0; x < ringW; x++) for (const y of [0, GEO.gridH + 1]) road.set(key(ox + x, y), kind);
      for (let y = 1; y <= GEO.gridH; y++) for (const x of [0, ringW - 1]) road.set(key(ox + x, y), kind);
    }
    for (let x = ringW; x < bx; x++) road.set(key(x, 0), 'bridge');
    for (let y = GEO.corridorTop; y <= GEO.height - 1; y++) road.set(key(cx, y), 'pass');
    // entry lanes from the spawn gates into each loop
    for (let i = 1; i <= margin.left; i++) road.set(key(-i, midRow), 'a');
    for (let i = 0; i < margin.right; i++) road.set(key(GEO.width + i, midRow), 'b');
    const isRoad = (x: number, y: number) => road.has(key(x, y));
    const center = new Set(GEO.centerCells.map((c) => key(Math.floor(c.x), Math.floor(c.y))));

    // water (river edge, bottom right)
    const isWater = (x: number, y: number) => (x >= bx + 1 && y >= GEO.height) || (x >= GEO.width + 1 && y >= GEO.gridH + 1);

    // ---------------------------------------------------------------- ground
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const k = key(x, y);
        const side = x < cx || (x === cx && y < 0) ? 'a' : 'b';
        let tex = side === 'a' ? 'grass_a' : 'grass_b';
        if (isWater(x, y)) {
          tex = 'water';
          this.water.push({ x: px(x), y: py(y), w: T, h: T });
        }
        const r = road.get(k);
        // wheel ruts follow the road: rotated tiles on horizontal stretches
        if (r === 'a') tex = !isRoad(x, y - 1) && !isRoad(x, y + 1) ? 'road_a_h' : 'road_a';
        else if (r === 'b') tex = 'road_b';
        else if (r === 'bridge') tex = 'planks';
        else if (r === 'pass' || center.has(k)) tex = 'paving';
        const im = this.img(px(x), py(y), `tex_${tex}_${sub(x, y)}`, D.ground, 0, 0);
        if (r === 'pass') im.setTint(0xb8b4ac);
        // grass creeping over road borders where the road does not continue
        if (r === 'a' || r === 'b') {
          const mask = (isRoad(x, y - 1) ? 1 : 0) | (isRoad(x + 1, y) ? 2 : 0) | (isRoad(x, y + 1) ? 4 : 0) | (isRoad(x - 1, y) ? 8 : 0);
          if (mask !== 15) this.img(px(x), py(y), `edge_grass_${r}_${mask}_${sub(x, y)}`, D.edge, 0, 0);
        }
      }
    }

    // ---------------------------------------------------------------- bridge rails
    const g = this.scene.add.graphics().setDepth(D.wall);
    g.fillStyle(0x5d4030, 1);
    g.fillRect(px(ringW), py(0), (bx - ringW) * T, 4);
    g.fillRect(px(ringW), py(1) - 4, (cx - ringW) * T, 4);
    g.fillRect(px(cx + 1), py(1) - 4, (bx - cx - 1) * T, 4);
    for (let x = ringW; x <= bx; x++) {
      g.fillRect(px(x) - 2, py(0) - 2, 5, 8);
      if (x <= cx || x >= cx + 1) g.fillRect(px(x) - 2, py(1) - 6, 5, 8);
    }

    // ---------------------------------------------------------------- placement cells
    for (const zone of [0, 1]) {
      for (let c = 0; c < GEO.cellCount; c++) {
        const p = cellPos(GEO, zone, c);
        const x = px(p.x - 0.5);
        const y = py(p.y - 0.5);
        this.img(x + 3, y + 3, `tex_paving_${sub(Math.floor(p.x), Math.floor(p.y))}`, D.cell, 0, 0)
          .setDisplaySize(T - 6, T - 6)
          .setAlpha(0.22);
        // melee-only cells (next to the road) get a warm border, the others a cool grey one
        g.lineStyle(1, cellNextToRoad(GEO, c) ? 0xc8955a : 0x8fa3a8, 0.55);
        g.strokeRect(x + 3.5, y + 3.5, T - 7, T - 7);
      }
    }
    // center cells: raised stone platforms with a subtle purple edge
    for (const c of GEO.centerCells) {
      const x = px(c.x - 0.5);
      const y = py(c.y - 0.5);
      g.fillStyle(0x000000, 0.35);
      g.fillRect(x + 4, y + 5, T - 6, T - 6);
      this.img(x + 2, y + 2, `tex_paving_${sub(Math.floor(c.x) + 1, Math.floor(c.y))}`, D.wall, 0, 0)
        .setDisplaySize(T - 6, T - 6)
        .setTint(0xe6e2dc);
      g.lineStyle(1, 0xb39ddb, 0.75);
      g.strokeRect(x + 2.5, y + 2.5, T - 7, T - 7);
    }

    // ---------------------------------------------------------------- the pass: walls with battlements
    const wallTop = py(GEO.corridorTop);
    const wallBottom = py(GEO.height - 0.2);
    for (const wx of [px(cx - 1), px(cx + 2)]) {
      g.fillStyle(0x5f5b56, 1);
      g.fillRect(wx - 5, wallTop, 10, wallBottom - wallTop);
      g.fillStyle(0x86817a, 1);
      for (let y = wallTop; y < wallBottom - 4; y += 10) g.fillRect(wx - 6, y, 12, 5); // merlons
      g.lineStyle(1, 0x2e2b28, 1);
      g.strokeRect(wx - 5.5, wallTop, 11, wallBottom - wallTop);
    }
    // braziers on the walls
    for (const wx of [px(cx - 1), px(cx + 2)]) {
      for (const row of [2.6, 6.2]) {
        this.img(wx, py(row), 'brazier', D.decor, 0.5, 1);
        this.flame(wx, py(row) - 20, row * 3 + wx);
      }
    }
    // entrance arch just below the bridge row, so the wooden bridge stays visible
    const arch = this.img(px(cx + 0.5), py(GEO.corridorTop + 0.85), 'arch', D.decor, 0.5, 1);
    arch.setScale((2 * T) / arch.width);

    // ---------------------------------------------------------------- castle (bottom of the pass)
    this.castle = this.img(px(GEO.castle.x), py(GEO.castle.y - 0.5) - 6, 'castle_0', D.castle, 0.5, 0);
    // damaged / burning effects drawn in code: smoke puffs and flames on the gate tower
    this.castleFx = this.scene.add.graphics().setDepth(D.castle + 2);
    const ctop = this.castle.y;
    for (const [dx, dy, ph] of [[-22, 22, 0], [18, 30, 1.7], [-4, 4, 2.9], [30, 64, 0.8]]) {
      const f = this.img(this.castle.x + dx, ctop + dy, 'flame_0', D.castle + 1, 0.5, 1).setScale(1.6).setVisible(false);
      this.castleFlames.push(f);
      this.anims.push({ img: f, prefix: 'flame_', period: 100, phase: ph });
    }
    this.img(px(cx - 2.3), py(GEO.height + 1.9), 'watchtower', D.decor, 0.5, 1);

    // ---------------------------------------------------------------- backdrop: mountains + mist
    const mt = this.img(px(x0), py(y0), 'mountains', D.ground + 1, 0, 0);
    mt.setDisplaySize(px(x1) - px(x0), margin.top * T * 0.95);
    const mist = this.scene.add.graphics().setDepth(D.ground + 2);
    for (let i = 0; i < 6; i++) {
      mist.fillStyle(0xdfe6e3, 0.07 + i * 0.02);
      mist.fillRect(px(x0), py(y0) + margin.top * T * (0.45 + i * 0.09), px(x1) - px(x0), margin.top * T * 0.12);
    }
    for (const [tx, ty] of [[-1.6, -0.2], [-0.6, -0.4], [GEO.width + 1.2, -0.3], [GEO.width + 0.3, -0.1], [-1.4, GEO.height + 2.6]]) {
      this.img(px(tx), py(ty), 'pine', D.decor, 0.5, 1);
    }

    // ---------------------------------------------------------------- zone A: northern camp
    const palW = this.scene.textures.getFrame(ATLAS, 'palisade').width;
    for (let x = px(-0.2); x < px(ringW + 0.2); x += palW - 2) this.img(x, py(0) - 2, 'palisade', D.decor, 0, 1);
    this.img(px(-1.0), py(1.3), 'tent', D.decor, 0.5, 1);
    this.img(px(-1.0), py(GEO.gridH + 1.6), 'tent', D.decor, 0.5, 1).setFlipX(true);
    this.torch(px(-1.6), py(midRow - 0.4));
    this.banner(px(-0.35), py(midRow - 0.35), A_COLOR, 0);
    this.banner(px(-0.35), py(midRow + 1.75), A_COLOR, 2);
    this.img(px(0.7), py(GEO.height + 1.1), 'rack', D.decor, 0.5, 1);
    this.img(px(2.4), py(GEO.height + 1.3), 'cart', D.decor, 0.5, 1);
    this.img(px(5.0), py(GEO.height + 1.5), 'tent', D.decor, 0.5, 1);
    this.torch(px(6.6), py(GEO.height + 1.0));

    // ---------------------------------------------------------------- zone B: southern riverside camp
    const bamW = this.scene.textures.getFrame(ATLAS, 'bamboo').width;
    for (let x = px(bx - 0.2); x < px(bx + ringW + 0.2); x += bamW - 2) this.img(x, py(0) - 2, 'bamboo', D.decor, 0, 1);
    this.img(px(GEO.width + 1.0), py(1.3), 'tent', D.decor, 0.5, 1).setFlipX(true);
    this.banner(px(GEO.width + 0.35), py(midRow - 0.35), B_COLOR, 1);
    this.banner(px(GEO.width + 0.35), py(midRow + 1.75), B_COLOR, 3);
    this.img(px(bx + 6.2), py(GEO.height + 1.7), 'dock', D.decor, 0.5, 1);
    for (const [tx, ty] of [[bx + 1.2, GEO.height + 0.4], [bx + 3.0, GEO.height + 0.3], [bx + 9.4, GEO.height + 0.4], [GEO.width + 1.4, GEO.gridH + 2.3], [GEO.width + 0.6, GEO.height - 0.4]]) {
      this.img(px(tx), py(ty), 'reeds', D.decor, 0.5, 1);
    }

    // ---------------------------------------------------------------- spawn gates (enemy banners)
    for (const [tx, flip] of [[-margin.left, false], [GEO.width + margin.right - 1, true]] as const) {
      const gx = px(tx + 0.5);
      this.img(gx, py(midRow + 1.05), 'gate', D.decor + 1, 0.5, 1).setFlipX(flip);
      this.gateBanners.push(this.banner(gx + (flip ? -26 : 26), py(midRow - 0.6), 0xffffff, tx > 0 ? 1 : 3));
    }

    this.shimmer = this.scene.add.graphics().setDepth(D.ground + 3);
    // debug: native-resolution snapshot of the whole map (WebP data URL), for docs/screenshots
    (window as unknown as { __mapShot: () => Promise<string> }).__mapShot = () =>
      new Promise((res) => this.scene.game.renderer.snapshot((img) => res((img as HTMLImageElement).src), 'image/webp', 0.92));
    void BALANCE;
    return true;
  }

  private flame(x: number, y: number, phase: number) {
    const img = this.img(x, y, 'flame_0', D.decor + 2, 0.5, 1);
    this.anims.push({ img, prefix: 'flame_', period: 110, phase });
  }

  private torch(x: number, y: number) {
    this.img(x, y, 'torch', D.decor, 0.5, 1);
    const top = y - this.scene.textures.getFrame(ATLAS, 'torch').height + 6;
    this.flame(x, top, x);
  }

  private banner(x: number, y: number, tint: number, phase: number) {
    const img = this.img(x, y, 'banner_0', D.decor + 1, 0.5, 1).setTint(tint);
    this.anims.push({ img, prefix: 'banner_', period: 190, phase });
    return img;
  }

  /** Castle took damage: short white flash. */
  hit(now: number) {
    this.flashUntil = now + 120;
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
    // river shimmer: short light dashes drifting along the water
    const sh = this.shimmer;
    if (sh) {
      sh.clear();
      this.water.forEach((w, i) => {
        if (i % 2) return;
        const t = (now / 1600 + i * 0.37) % 1;
        sh.fillStyle(0xe8f6ff, 0.35 * Math.sin(t * Math.PI));
        sh.fillRect(w.x + 6 + t * (w.w - 18), w.y + 10 + ((i * 7) % (w.h - 20)), 8, 1);
      });
    }
  }
}
