// 2인 경쟁 map art: the background composed from the user's GPT art (art/map/build_gptvs.py: forest, the river
// between the halves, the plazas, the barracks bars, each camp's props) and, drawn here from the geometry
// (src/sim/map.ts buildMapVs), each player's road (rounded, organic: src/game/roadpaint.ts) and their own castle
// sprite (hit flash, darker when hurt). The same face as MapArt, with one castle per player.

import Phaser from 'phaser';
import { GEOVS } from '../sim';
import { MapArt, type MapLayout } from './mapart';
import { paintRoads } from './roadpaint';

const URLS = import.meta.glob('../../art/map/gptvs{,_castle}.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const BOXES = Object.values(import.meta.glob('../../art/map/gptvs_castle.json', { eager: true, import: 'default' }))[0] as
  | { x: number; y: number; w: number; h: number; flip: boolean }[]
  | undefined;
const BG = 'gptvs';
const CASTLE = 'gptvs_castle';
const GROUND = 'vsground';

export class MapArtVs {
  playArea = new Phaser.Geom.Rectangle();
  private castles: Phaser.GameObjects.Image[] = [];
  private flashUntil = [0, 0];
  private base: MapArt; // the 2-player art: its atlas (props, the enemy base oval) is loaded with it

  /** `solo`: 1인 - the same map as 2인 경쟁, as is; the other player's half stays empty and is dimmed. */
  constructor(private scene: Phaser.Scene, private L: MapLayout, private solo = false) {
    this.base = new MapArt(scene, L);
  }

  static preload(scene: Phaser.Scene) {
    for (const [p, url] of Object.entries(URLS)) scene.load.image(p.endsWith('_castle.webp') ? CASTLE : BG, url);
  }

  /** This map's files (prefetched for a later mode switch). */
  static urls = () => Object.values(URLS);

  get ready() {
    return this.base.ready && this.scene.textures.exists(BG) && this.scene.textures.exists(CASTLE) && !!BOXES;
  }

  draw(): boolean {
    if (!this.ready) return false;
    this.base.makeOvalTexture();
    const { T, px, py } = this.L;
    const src = this.scene.textures.get(BG).getSourceImage() as HTMLImageElement;
    const W = src.width;
    const H = src.height;
    this.playArea.setTo(px(-1.5), py(0), (GEOVS.width + 3) * T, (GEOVS.height + 1) * T);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0);
    // each player's road: from the map edge, around their loop, down to their castle
    paintRoads(ctx, W, H, {
      lines: GEOVS.paths.map((p) => [{ x: p.points[0].x < 0 ? 0 : W, y: py(p.points[0].y) }, ...p.points.map((q) => ({ x: px(q.x), y: py(q.y) }))]),
      halfWidth: 20,
      corner: 30,
    });
    if (this.scene.textures.exists(GROUND)) this.scene.textures.remove(GROUND);
    this.scene.textures.addCanvas(GROUND, canvas)!.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.scene.add.image(0, 0, GROUND).setOrigin(0, 0).setDepth(-30);
    this.scene.textures.get(CASTLE).setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.castles = BOXES!.map((b) => this.scene.add.image(b.x, b.y, CASTLE).setOrigin(0, 0).setFlipX(b.flip).setDepth(-15));
    if (this.solo) {
      // nobody plays the right half: dimmed (over the art, under everything else)
      this.dim = this.scene.add.graphics().setDepth(-14).fillStyle(0x000000, 0.5).fillRect(W / 2, 0, W - W / 2, H);
    }
    return true;
  }

  private dim?: Phaser.GameObjects.Graphics;
  /** 1인: the right half dimmed (nobody plays it) or not (증강 개인 together: the partner's live game is drawn there). */
  dimOther(on: boolean) {
    if (this.dim && this.dim.visible !== on) this.dim.setVisible(on);
  }

  /** Each player's castle: a red flash when hit, darker as it loses HP, grey once it fell. */
  updateVs(now: number, castles: number[]) {
    this.castles.forEach((c, i) => {
      const hp = castles[i] ?? 100;
      const state = hp > 60 ? 0 : hp >= 30 ? 1 : 2;
      if (hp <= 0) c.setTint(0x6b6560);
      else if (now < this.flashUntil[i]) c.setTint(0xff5a4a);
      else if (state) c.setTint(state === 1 ? 0xd9cbbd : 0xc09078);
      else c.clearTint();
    });
  }

  update(now: number, _castleHp: number) {
    void now;
  }

  hit(now: number, side = 0) {
    this.flashUntil[side] = now + 220;
  }

  castleBounds(side = 0): Phaser.Geom.Rectangle | null {
    return this.castles[side]?.getBounds() ?? null;
  }

  /** Top y of a castle's HP bar (over its gate). */
  castleBarTop(side = 0): number | null {
    const b = BOXES?.[side];
    return b ? b.y + 30 : null;
  }
}
