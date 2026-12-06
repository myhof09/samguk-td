// 증강 개인 phase 1: the blocks' effects as simple shapes (augZone: a circle for its lifetime; augFx: a line / circle that
// fades). One Graphics redrawn per frame from a small capped list: cheap. Phase 2 replaces it with art.
import type Phaser from 'phaser';
import type { SimEvent } from '../sim';
import { bake } from './stamps';

const LINE = new Set(['beam', 'railgun', 'lasernet', 'chain', 'critbolt', 'quake', 'pillar', 'dragon']);
const COLOR: Record<string, number> = { beam: 0x7fd8ff, railgun: 0xffffff, lasernet: 0x8ff0ff, chain: 0xffe45c, critbolt: 0xffe45c, quake: 0xb08850, pillar: 0xfff08a, dragon: 0x6fe39a, meteor: 0xff8a3a, phoenix: 0xff6a2a, blackhole: 0x9a6bff, tornado: 0xcfe8ff, corpse: 0xff7a5a, frost: 0x9ad8ff, poison: 0x8bdc5a, burn: 0xff8a3a };
const MAX = 120;

interface Item {
  k: string;
  x: number; // px
  y: number;
  x1: number;
  y1: number;
  r: number; // px
  born: number;
  life: number; // ms (augFx)
  endTick: number; // augZone: the sim tick it goes (-1: not a zone)
}

// A Graphics circle is triangulated on the CPU every frame (earcut): with dozens of zones and bursts that was the top
// drawing cost of a late round. The circles are two baked textures (a ring and a disc, radius R px) shown as pooled
// images, scaled and faded per frame; only the lines stay Graphics (a line is one quad, no triangulation).
const R = 32;
const BAKE = 4; // (stamps.ts)

export class AugFx {
  private g: Phaser.GameObjects.Graphics;
  private list: Item[] = [];
  private pool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  constructor(private scene: Phaser.Scene, private px: (x: number) => number, private py: (y: number) => number, private tile: number) {
    this.g = scene.add.graphics().setDepth(900);
    bake(scene, 'augfx_ring', R, (g) => g.lineStyle(2, 0xffffff, 1).strokeCircle(0, 0, R - 2));
    bake(scene, 'augfx_disc', R, (g) => g.fillStyle(0xffffff, 1).fillCircle(0, 0, R - 2));
  }

  /** A circle of radius r at (x, y): a pooled image of the baked ring / disc (its edge sits 2 px inside the texture's). */
  private circle(key: string, x: number, y: number, r: number, col: number, alpha: number) {
    let img = this.pool[this.used];
    if (!img) this.pool.push((img = this.scene.add.image(0, 0, key).setDepth(900)));
    else if (img.texture.key !== key) img.setTexture(key);
    this.used++;
    img.setPosition(x, y).setScale(r / ((R - 2) * BAKE)).setTint(col).setAlpha(alpha).setVisible(true);
  }

  add(e: SimEvent, now: number) {
    if (e.e !== 'augZone' && e.e !== 'augFx') return;
    if (this.list.length >= MAX) this.list.shift();
    const x = this.px(e.x);
    const y = this.py(e.y);
    if (e.e === 'augZone') {
      // the zone's life in sim ticks: it follows the game speed and a pause
      const same = this.list.find((i) => i.endTick >= 0 && i.k === e.k && i.x === x && i.y === y);
      if (same) same.endTick = e.end;
      else this.list.push({ k: e.k, x, y, x1: x, y1: y, r: Math.max(0.4, e.r) * this.tile, born: now, life: 0, endTick: e.end });
      return;
    }
    const line = e.x1 !== undefined && e.y1 !== undefined;
    this.list.push({ k: e.k, x, y, x1: line ? this.px(e.x1!) : x, y1: line ? this.py(e.y1!) : y, r: Math.max(0.5, e.r ?? 1) * this.tile, born: now, life: LINE.has(e.k) ? 260 : 380, endTick: -1 });
  }

  draw(now: number, tick: number) {
    const g = this.g;
    g.clear();
    this.used = 0;
    this.list = this.list.filter((i) => (i.endTick >= 0 ? tick < i.endTick : now - i.born < i.life));
    for (const i of this.list) {
      const col = COLOR[i.k] ?? 0xffd36a;
      if (i.endTick >= 0) {
        this.circle('augfx_ring', i.x, i.y, i.r, col, 0.7);
        this.circle('augfx_disc', i.x, i.y, i.r, col, 0.12);
        continue;
      }
      const a = 1 - (now - i.born) / i.life;
      if (i.x1 !== i.x || i.y1 !== i.y) g.lineStyle(i.k === 'railgun' || i.k === 'beam' ? 5 : 3, col, a).lineBetween(i.x, i.y, i.x1, i.y1);
      else {
        this.circle('augfx_disc', i.x, i.y, i.r * (1.2 - a * 0.4), col, a * 0.45);
        this.circle('augfx_ring', i.x, i.y, i.r, col, a);
      }
    }
    for (let k = this.used; k < this.pool.length; k++) if (this.pool[k].visible) this.pool[k].setVisible(false);
  }
}
