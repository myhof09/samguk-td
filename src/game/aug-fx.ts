// 증강 개인 phase 2: the blocks' effects. Every augFx / augZone event of the sim becomes pixelfx sheets (art/fx-pixelfx,
// `npm run fx:render`, MIT, docs/credits.md) and baked glow lines / rings, all pooled images - no Graphics path is
// triangulated per frame (earcut was the top late-round drawing cost). Late-game spectacle comes from SIZE and
// additive glow, not from object count: a repeat of a small effect on the same spot only makes the live one bigger,
// every kind has a cap on the screen, and the whole thing has a hard cap (half of it with "효과 줄이기").
import Phaser from 'phaser';
import type { SimEvent } from '../sim';
import { bake } from './stamps';
import { loadedPixelfx, pixelfxKey, type PixelfxSheet } from './pixelfx';
import { prefs } from './prefs';
import { augQ } from './aug-quality';

// the sheets (webp, with their json), found by name; a missing one only means that effect is not drawn
const URLS = import.meta.glob('../../art/fx-pixelfx/*/*.{webp,png,json}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const urlOf = (name: string, ext: string) => URLS[`../../art/fx-pixelfx/${name}/${name}.${ext}`];
const sheetUrls = (name: string) => ({ img: urlOf(name, 'webp') ?? urlOf(name, 'png'), json: urlOf(name, 'json') });

const COLOR: Record<string, number> = { quake: 0xb08850, pillar: 0xfff08a, meteor: 0xff8a3a, phoenix: 0xff6a2a, blackhole: 0x9a6bff, tornado: 0xcfe8ff, corpse: 0xff7a5a, frost: 0x9ad8ff, poison: 0x8bdc5a, burn: 0xff8a3a };
const MAX = 120; // items of the ring list
const R = 32; // the baked ring / disc radius (px)
const BAKE = 4; // (stamps.ts)

/** How an event kind is drawn: a sheet at a spot (size in tiles, or r x `r` tiles), kept alive while it keeps coming (`hold` ms). */
interface Spec {
  sheet: string;
  size?: number; // tiles across
  r?: number; // x the event's r (tiles) across
  from?: 'impact'; // start at the sheet's impact frame (the event is the landing)
  speed?: number;
  hold?: number; // looping while refreshed within this many ms
  alpha?: number;
  depth?: number;
  spin?: number; // rad / s
  angle?: boolean; // rotated along x,y -> x1,y1
  cap?: number; // at most this many live of this sheet (default 10)
}
const SPOT: Record<string, Spec> = {
  meteorWarn: { sheet: 'magic-circle-cast', r: 2.4, speed: 1.6, depth: 5, alpha: 0.8 },
  meteor: { sheet: 'meteor', r: 3.4, from: 'impact', cap: 6 },
  pillar: { sheet: 'holy-pillar', size: 2.6, from: 'impact', cap: 8 },
  phoenix: { sheet: 'fire-ring', size: 2.6, hold: 260, cap: 3 },
  quake: { sheet: 'quake', size: 5, hold: 260, cap: 2, depth: 6 },
  chakram: { sheet: 'spin-slash', size: 2.2, hold: 260, spin: 9, cap: 3 },
  tornado: { sheet: 'tornado', r: 2.1, hold: 300, cap: 4 },
  blackhole: { sheet: 'black-hole', r: 2.3, hold: 300, cap: 3, depth: 8 },
  railgunCharge: { sheet: 'spell-charge', size: 1.6, speed: 1.2, cap: 4 },
  burn: { sheet: 'burning', size: 1.1, cap: 14, alpha: 0.9 },
  freeze: { sheet: 'freeze', size: 1.4, cap: 10 },
  shatter: { sheet: 'ice-shatter', size: 1.4, cap: 10 },
  poison: { sheet: 'poison-cloud', r: 2, cap: 8, alpha: 0.8 },
  steam: { sheet: 'smoke-bomb', r: 2, cap: 5, alpha: 0.55 },
  corpse: { sheet: 'small-explosion', r: 2, cap: 6, alpha: 0.9 },
  trap: { sheet: 'thorns', r: 2, cap: 8, depth: 6 },
  turretShot: { sheet: 'muzzle-pistol', size: 1.2, cap: 6, angle: true },
  burst: { sheet: 'spell-charge', size: 1.4, cap: 4 },
  twin: { sheet: 'poof', size: 1.2, cap: 6 },
  rain: { sheet: 'magic-circle-cast', r: 2.2, speed: 1.4, depth: 5, alpha: 0.7, cap: 4 },
  store: { sheet: 'power-star', size: 1.5, cap: 4 },
  rift: { sheet: 'portal', size: 1.8, cap: 6 },
  shake: { sheet: 'heavy-landing', size: 2.5, cap: 4, depth: 6 },
  streak: { sheet: 'crit-hit', size: 2.2, cap: 3 },
  musou: { sheet: 'rage', size: 2, hold: 300, cap: 2 },
  titan: { sheet: 'heavy-landing', size: 3.2, cap: 3, depth: 6 },
  chaos: { sheet: 'confused', size: 1.5, cap: 6 },
  gravity: { sheet: 'void-orb', size: 3, hold: 300, cap: 2, depth: 8 },
  fan: { sheet: 'blizzard-vortex', size: 3, hold: 300, cap: 2 },
  fanBurst: { sheet: 'ice-shatter', size: 1.6, cap: 8 },
  moonWarn: { sheet: 'eclipse', r: 2.2, speed: 1.5, depth: 5, alpha: 0.8 },
  moon: { sheet: 'mana-burst', r: 2.6, cap: 3 },
  rewind: { sheet: 'time-stop', size: 4, cap: 2 },
  drum: { sheet: 'shield-block', size: 1.6, cap: 4 },
  siege: { sheet: 'divine-shield', r: 2, hold: 400, cap: 2 },
  swap: { sheet: 'teleporter-pad', size: 1.4, cap: 4 },
  warp: { sheet: 'poof', size: 1.2, cap: 6 },
  overkill: { sheet: 'crit-hit', size: 1.6, cap: 5 },
  giant: { sheet: 'mana-burst', size: 2, cap: 3 },
  blackholeBurst: { sheet: 'implosion', r: 2.5, cap: 3 },
  bolt: { sheet: 'poof', size: 0.7, cap: 6, alpha: 0.7 },
  dragon: { sheet: 'fire-breath', size: 2.4, hold: 180, cap: 3, angle: true },
};
/** Every effect leans toward its element / block (a white-hot sheet would read as one white blast): fire orange, frost cyan,
 *  poison green, lightning yellow, light gold, void violet, earth brown, wind pale blue. */
const FIRE = 0xff9a4a, FROST = 0x8fe3ff, POISON = 0x9be85a, BOLT = 0xffe85c, LIGHT = 0xffe9a0, VOID = 0xb28cff, EARTH = 0xd9ab6a, WIND = 0xcfe8ff, STEEL = 0xbfe6ff;
const TINT: Record<string, number> = {
  meteorWarn: FIRE, meteor: FIRE, pillar: LIGHT, phoenix: FIRE, quake: EARTH, chakram: STEEL, tornado: WIND, blackhole: VOID, blackholeBurst: VOID, railgunCharge: STEEL,
  burn: FIRE, freeze: FROST, shatter: FROST, poison: POISON, steam: 0xd8d8d8, corpse: 0xff6a4a, trap: POISON, turretShot: BOLT, burst: STEEL, twin: VOID, rain: STEEL,
  store: LIGHT, rift: VOID, shake: EARTH, streak: BOLT, musou: 0xff8a6a, titan: EARTH, chaos: VOID, gravity: VOID, fan: FROST, fanBurst: FROST, moonWarn: VOID, moon: VOID,
  rewind: STEEL, drum: LIGHT, siege: LIGHT, swap: VOID, warp: VOID, overkill: 0xff7a5a, giant: LIGHT, bolt: BOLT, dragon: FIRE, orbs0: VOID,
};
/** Kinds drawn at the END of their line (x1, y1), not its start. */
const AT_END = new Set(['giant', 'warp', 'swap', 'overkill', 'bolt']);
// kinds that draw a glowing line between (x, y) and (x1, y1): colour, thickness (tiles), life (ms)
const BEAM: Record<string, { col: number; w: number; life: number }> = {
  beam: { col: 0x7fd8ff, w: 0.6, life: 260 },
  railgun: { col: 0xaee8ff, w: 0.5, life: 320 },
  lasernet: { col: 0x8ff0ff, w: 0.22, life: 200 },
  dragon: { col: 0x6fe39a, w: 0.5, life: 260 },
  giant: { col: 0xffd36a, w: 0.5, life: 280 },
  overkill: { col: 0xff6a4a, w: 0.18, life: 260 },
  turretShot: { col: 0xffe45c, w: 0.14, life: 160 },
  warp: { col: 0xb58cff, w: 0.16, life: 300 },
  swap: { col: 0xb58cff, w: 0.16, life: 300 },
  constellation: { col: 0xb8d0ff, w: 0.08, life: 700 },
  railgunCharge: { col: 0xaee8ff, w: 0.06, life: 400 },
  bolt: { col: 0xffe45c, w: 0.14, life: 220 },
};

interface Item {
  k: string;
  x: number; // px
  y: number;
  r: number; // px
  born: number;
  life: number; // ms (a ring)
  endTick: number; // augZone: the sim tick it goes (-1: not a zone)
}

interface Live {
  key: string; // refresh key (held effects)
  sheet: PixelfxSheet;
  name: string;
  img: Phaser.GameObjects.Image;
  t0: number;
  until: number; // hold: refreshed until this time (0: plays once)
  born: number;
  bump: number; // growth from repeats on the same spot
  base: number; // scale
  spin: number;
  rot: number;
  alpha: number;
  from: number; // ms into the sheet it starts
  speed: number;
  n: number; // repeats merged
  x: number;
  y: number;
  add: boolean; // additive blend (counted for the brightness cap)
}

interface Beam {
  img: Phaser.GameObjects.Image;
  born: number;
  life: number;
  w: number; // px
}

export class AugFx {
  private list: Item[] = []; // the zones' rings and the plain rings
  private pool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  private live: Live[] = [];
  private sheets = new Map<string, PixelfxSheet>();
  private free: Phaser.GameObjects.Image[] = [];
  private beams: Beam[] = [];
  private freeBeams: Phaser.GameObjects.Image[] = [];
  /** The general's arrow colour (the per-general trail sets it): the lines lean toward it. */
  accent?: number;
  /** The castle's spot (px): effects close to it are smaller and dimmer (leaks pile up there). */
  castle?: { x: number; y: number };
  /** My half's frame (world px): a line (a beam runs 30 tiles) is cut where it leaves it. */
  bounds?: { x: number; y: number; w: number; h: number };

  constructor(private scene: Phaser.Scene, private px: (x: number) => number, private py: (y: number) => number, private tile: number) {
    bake(scene, 'augfx_ring', R, (g) => g.lineStyle(2, 0xffffff, 1).strokeCircle(0, 0, R - 2));
    bake(scene, 'augfx_disc', R, (g) => g.fillStyle(0xffffff, 1).fillCircle(0, 0, R - 2));
    // a soft line: a bright core fading to the edges (stretched along a beam)
    if (!scene.textures.exists('augfx_line')) {
      const c = scene.textures.createCanvas('augfx_line', 64, 16)!;
      const g = c.getContext();
      const grad = g.createLinearGradient(0, 0, 0, 16);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.3, 'rgba(255,255,255,0.55)');
      grad.addColorStop(0.5, 'rgba(255,255,255,1)');
      grad.addColorStop(0.7, 'rgba(255,255,255,0.55)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 16);
      c.refresh();
    }
    // every sheet this file may draw, fetched here (the scene's loader may be busy with the game's own files for a long time)
    for (const n of new Set(Object.values(SPOT).map((s) => s.sheet))) {
      const { img, json } = sheetUrls(n);
      if (!img || !json || scene.textures.exists(pixelfxKey(n))) continue;
      void fetch(json)
        .then((r) => r.json())
        .then((j) => {
          const im = new Image();
          im.onload = () => scene.textures.exists(pixelfxKey(n)) || scene.textures.addAtlas(pixelfxKey(n), im, j);
          im.src = img;
        })
        .catch(() => undefined);
    }
  }

  private get calm() {
    return prefs.reduceFx || augQ.level >= 2;
  }

  /** How much of the effects the current quality step draws. */
  private get amount() {
    return prefs.reduceFx ? 0.4 : [1, 0.75, 0.5, 0.35][augQ.level];
  }

  /** A ring / disc of radius r at (x, y): a pooled image of the baked texture. */
  private circle(key: string, x: number, y: number, r: number, col: number, alpha: number) {
    let img = this.pool[this.used];
    if (!img) this.pool.push((img = this.scene.add.image(0, 0, key).setDepth(5).setBlendMode(Phaser.BlendModes.ADD)));
    else if (img.texture.key !== key) img.setTexture(key);
    this.used++;
    img.setPosition(x, y).setScale(r / ((R - 2) * BAKE)).setTint(col).setAlpha(alpha).setVisible(true);
  }

  private mix(col: number, k = 0.35) {
    if (this.accent === undefined) return col;
    const a = Phaser.Display.Color.IntegerToColor(col);
    const b = Phaser.Display.Color.IntegerToColor(this.accent);
    return Phaser.Display.Color.GetColor(a.red + (b.red - a.red) * k, a.green + (b.green - a.green) * k, a.blue + (b.blue - a.blue) * k);
  }

  /** A sheet at a spot. Same kind on (nearly) the same spot just grows the live one (spectacle by size, not count). */
  private spot(k: string, sp: Spec, x: number, y: number, e: { r?: number; x1?: number; y1?: number }, now: number, rot = 0) {
    let sheet = this.sheets.get(sp.sheet);
    if (!sheet) {
      sheet = loadedPixelfx(this.scene, pixelfxKey(sp.sheet));
      if (!sheet) return;
      this.sheets.set(sp.sheet, sheet); // (the sheet's play data is built once, not at every effect)
    }
    const across = Math.max(0.6, sp.r ? (e.r ?? 1) * sp.r : (sp.size ?? 1)) * this.tile * (sp.hold ? 1 : 0.8); // (a burst's core a little smaller)
    const key = sp.hold ? `${k}:${Math.round(x / 40)}:${Math.round(y / 40)}` : '';
    const near = this.live.find((l) => (key ? l.key === key : l.name === sp.sheet && now - l.born < 160 && Math.hypot(l.x - x, l.y - y) < this.tile * 0.7));
    if (near) {
      near.n++;
      near.bump = Math.min(1.5, 1 + 0.06 * near.n);
      if (sp.hold) near.until = now + sp.hold;
      near.x = x;
      near.y = y;
      if (sp.angle) near.rot = rot;
      return;
    }
    const cap = Math.round((sp.cap ?? 10) * this.amount);
    let same = 0;
    for (const l of this.live) if (l.name === sp.sheet) same++;
    if (same >= Math.max(1, cap) || this.live.length >= Math.round(56 * this.amount)) return;
    const atCastle = !!this.castle && Math.hypot(this.castle.x - x, this.castle.y - y) < this.tile * 2.4; // (a leak: small and dim)
    const img = (this.free.pop() ?? this.scene.add.image(0, 0, sheet.tex, sheet.names[0])).setTexture(sheet.tex, sheet.names[0]).setVisible(true);
    img.setBlendMode(sheet.blend === 'normal' ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD).setDepth(sp.depth ?? 900);
    img.setOrigin(sheet.origin[0], sheet.origin[1]);
    const tint = TINT[k];
    if (tint !== undefined) img.setTint(this.mix(tint, 0.15));
    else img.clearTint();
    this.live.push({ add: sheet.blend !== 'normal', key, sheet, name: sp.sheet, img, t0: now, until: sp.hold ? now + sp.hold : 0, born: now, bump: 1, base: (across / sheet.size) * (atCastle ? 0.6 : 1), spin: sp.spin ?? 0, rot, alpha: (sp.alpha ?? 1) * (atCastle ? 0.55 : 1), from: sp.from ? sheet.impactMs : 0, speed: sp.speed ?? 1, n: 1, x, y });
  }

  /** A glowing line between two points. */
  private beam(k: string, x0: number, y0: number, x1: number, y1: number, now: number) {
    const b = BEAM[k];
    if (!b || this.beams.length >= Math.round(70 * this.amount)) return;
    const w = b.w * this.tile;
    const bd = this.bounds;
    if (bd) {
      // Liang-Barsky: the part of the segment inside the frame
      let t0 = 0, t1 = 1;
      const dx = x1 - x0, dy = y1 - y0;
      for (const [p, q] of [[-dx, x0 - bd.x], [dx, bd.x + bd.w - x0], [-dy, y0 - bd.y], [dy, bd.y + bd.h - y0]]) {
        if (p === 0) { if (q < 0) return; continue; }
        const r = q / p;
        if (p < 0) { if (r > t1) return; t0 = Math.max(t0, r); } else { if (r < t0) return; t1 = Math.min(t1, r); }
      }
      [x0, y0, x1, y1] = [x0 + dx * t0, y0 + dy * t0, x0 + dx * t1, y0 + dy * t1];
    }
    const img = (this.freeBeams.pop() ?? this.scene.add.image(0, 0, 'augfx_line')).setVisible(true).setBlendMode(Phaser.BlendModes.ADD).setDepth(k === 'constellation' ? 890 : 895).setOrigin(0, 0.5);
    this.beams.push({ img, born: now, life: b.life, w });
    const dx = x1 - x0;
    const dy = y1 - y0;
    img.setPosition(x0, y0).setRotation(Math.atan2(dy, dx)).setTint(this.mix(b.col));
    img.setDisplaySize(Math.max(2, Math.hypot(dx, dy)), Math.max(7, w * 2.4));
  }

  add(e: SimEvent, now: number) {
    if (e.e !== 'augZone' && e.e !== 'augFx') return;
    const x = this.px(e.x);
    const y = this.py(e.y);
    if (e.e === 'augZone') {
      // the zone's life in sim ticks: it follows the game speed and a pause
      const same = this.list.find((i) => i.endTick >= 0 && i.k === e.k && i.x === x && i.y === y);
      if (same) same.endTick = e.end;
      else {
        if (this.list.length >= MAX) this.list.shift();
        this.list.push({ k: e.k, x, y, r: Math.max(0.4, e.r) * this.tile, born: now, life: 0, endTick: e.end });
      }
      return;
    }
    const line = e.x1 !== undefined && e.y1 !== undefined;
    const x1 = line ? this.px(e.x1!) : x;
    const y1 = line ? this.py(e.y1!) : y;
    if (line && BEAM[e.k]) this.beam(e.k, x, y, x1, y1, now);
    if (e.k === 'blackhole' && e.n === 1) return void this.spot('blackholeBurst', SPOT.blackholeBurst, x, y, e, now);
    if (e.k === 'orbs') {
      const n = Math.min(this.calm ? 3 : 6, e.n ?? 3);
      for (let i = 0; i < n; i++) {
        const a = (e.x1 ?? 0) + (i / n) * Math.PI * 2;
        this.spot(`orbs${i}`, { sheet: 'arcane-orb', size: 0.9, hold: 260, cap: 8 }, x + Math.cos(a) * (e.r ?? 1) * this.tile, y + Math.sin(a) * (e.r ?? 1) * this.tile * 0.6, e, now);
      }
      return;
    }
    const sp = SPOT[e.k];
    if (sp) {
      const end = line && AT_END.has(e.k);
      // (a dragon / muzzle sheet points along its line: dragon from its tail to its head, a turret shot to its target)
      const rot = sp.angle && line ? Math.atan2(e.k === 'dragon' ? y - y1 : y1 - y, e.k === 'dragon' ? x - x1 : x1 - x) : 0;
      this.spot(e.k, sp, end ? x1 : x, end ? y1 : y, e, now, rot);
      if (e.k === 'warp' || e.k === 'swap') this.spot(`${e.k}0`, sp, x, y, e, now);
      return;
    }
    // an event with no art of its own (and no line): a quick ring
    if (!BEAM[e.k]) {
      if (this.list.length >= MAX) this.list.shift();
      this.list.push({ k: e.k, x, y, r: Math.max(0.5, e.r ?? 1) * this.tile, born: now, life: 380, endTick: -1 });
    }
  }

  draw(now: number, tick: number) {
    this.used = 0;
    this.list = this.list.filter((i) => (i.endTick >= 0 ? tick < i.endTick : now - i.born < i.life));
    for (const i of this.list) {
      const col = COLOR[i.k] ?? 0xffd36a;
      if (i.endTick >= 0) {
        // a zone shows where it reaches, not a fill: a thin ring (fainter the bigger it is - the effects inside carry it)
        this.circle('augfx_ring', i.x, i.y, i.r, col, i.r > 2 * this.tile ? 0.14 : 0.32);
        continue;
      }
      const a = 1 - (now - i.born) / i.life;
      this.circle('augfx_ring', i.x, i.y, i.r * (1.1 - a * 0.2), col, a * 0.8);
    }
    for (let k = this.used; k < this.pool.length; k++) if (this.pool[k].visible) this.pool[k].setVisible(false);
    // the sheets
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i];
      const t = (now - l.t0) * l.speed + l.from;
      const dur = l.sheet.durations[0] || 83;
      let f = Math.floor(t / dur);
      const n = l.sheet.names.length;
      const held = l.key !== '' && l.until > 0; // (a held one loops while it keeps coming, and goes when it stops)
      if (held && l.until < now) f = n;
      if (f >= n) {
        if (held && l.until >= now) f %= n;
        else if (!held || l.until < now) {
          l.img.setVisible(false);
          this.free.push(l.img);
          this.live.splice(i, 1);
          continue;
        }
      }
      l.rot += l.spin / 60;
      // brightness cap: many additive sprites on one spot would add up to a white blast hiding the enemies - each one is
      // dimmer for every other additive one close to it
      let near = 0;
      if (l.add) for (const o of this.live) if (o !== l && o.add && Math.abs(o.x - l.x) < this.tile * 1.4 && Math.abs(o.y - l.y) < this.tile * 1.4) near++;
      const dim = 1 / (1 + 0.4 * near);
      l.img.setFrame(l.sheet.names[f]).setPosition(l.x, l.y).setScale(l.base * l.bump).setRotation(l.rot).setAlpha(l.alpha * 0.85 * Math.max(0.3, dim)).setVisible(true);
    }
    // the lines
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      const k = (now - b.born) / b.life;
      if (k >= 1) {
        b.img.setVisible(false);
        this.freeBeams.push(b.img);
        this.beams.splice(i, 1);
        continue;
      }
      b.img.setAlpha((1 - k * k) * 0.7).setScale(b.img.scaleX, (Math.max(7, b.w * 2.4) * (1 - k * 0.6)) / 16);
    }
  }
}
