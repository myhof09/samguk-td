// 증강 개인 phase 1: the blocks' effects as simple shapes (augZone: a circle for its lifetime; augFx: a line / circle that
// fades). One Graphics redrawn per frame from a small capped list: cheap. Phase 2 replaces it with art.
import type Phaser from 'phaser';
import type { SimEvent } from '../sim';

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

export class AugFx {
  private g: Phaser.GameObjects.Graphics;
  private list: Item[] = [];
  constructor(scene: Phaser.Scene, private px: (x: number) => number, private py: (y: number) => number, private tile: number) {
    this.g = scene.add.graphics().setDepth(900);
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
    this.list = this.list.filter((i) => (i.endTick >= 0 ? tick < i.endTick : now - i.born < i.life));
    for (const i of this.list) {
      const col = COLOR[i.k] ?? 0xffd36a;
      if (i.endTick >= 0) {
        g.lineStyle(2, col, 0.7).strokeCircle(i.x, i.y, i.r);
        g.fillStyle(col, 0.12).fillCircle(i.x, i.y, i.r);
        continue;
      }
      const a = 1 - (now - i.born) / i.life;
      if (i.x1 !== i.x || i.y1 !== i.y) g.lineStyle(i.k === 'railgun' || i.k === 'beam' ? 5 : 3, col, a).lineBetween(i.x, i.y, i.x1, i.y1);
      else g.fillStyle(col, a * 0.45).fillCircle(i.x, i.y, i.r * (1.2 - a * 0.4)).lineStyle(2, col, a).strokeCircle(i.x, i.y, i.r);
    }
  }
}
