// 증강 개인 phase 2: the blocks' effects. Every augFx / augZone event of the sim becomes pixelfx sheets (art/fx-pixelfx,
// `npm run fx:render`, MIT, docs/credits.md) and baked glow lines / rings, all pooled images - no Graphics path is
// triangulated per frame (earcut was the top late-round drawing cost). Late-game spectacle comes from SIZE and
// additive glow, not from object count: a repeat of a small effect on the same spot only makes the live one bigger,
// every kind has a cap on the screen, and the whole thing has a hard cap (half of it with "효과 줄이기").
import Phaser from 'phaser';
import type { SimEvent } from '../sim';
import type { AugZone } from '../sim/aug/types';
import { bake } from './stamps';
import { loadedPixelfx, pixelfxKey, type PixelfxSheet } from './pixelfx';
import { prefs } from './prefs';
import { augQ } from './aug-quality';
import { screenFxOn } from './screenfx';
import { t } from '../i18n';
import scorchPng from '../../art/fx-aug/aug-scorch/aug-scorch.png?url';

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
  keep?: boolean; // held: plays once, then stays on its last frame (no loop, no growth on repeats)
  cap?: number; // at most this many live of this sheet (default 10)
}
const SPOT: Record<string, Spec> = {
  meteorWarn: { sheet: 'magic-circle-cast', r: 2.4, speed: 1.6, depth: 5, alpha: 0.8 },
  meteor: { sheet: 'meteor', r: 3.4, from: 'impact', cap: 6 },
  // the sky strikes (pillar / 천뢰 / 뇌우: AugFx.sky draws the bolt): the flash and sparks where it lands
  skyHit: { sheet: 'zap-hit', size: 2.2, from: 'impact', cap: 6 },
  skySpark: { sheet: 'hit-spark', size: 1.4, cap: 6 },
  phoenix: { sheet: 'fire-ring', size: 2.6, hold: 260, cap: 3 },
  quake: { sheet: 'quake', size: 5, hold: 260, cap: 2, depth: 6 },
  chakram: { sheet: 'spin-slash', size: 2.2, hold: 260, spin: 9, cap: 3 },
  tornado: { sheet: 'tornado', r: 2.1, hold: 300, cap: 4 },
  blackhole: { sheet: 'black-hole', r: 2.3, hold: 300, cap: 3, depth: 8 },
  railgunCharge: { sheet: 'spell-charge', size: 1.6, speed: 1.2, cap: 4 },
  burn: { sheet: 'small-explosion', size: 1.7, cap: 8 }, // (2026-12-09: a burning death bursts; + burnFlare)
  burnFlare: { sheet: 'aug-fireburst', size: 2.2, cap: 8 }, // (sa-fx: art/fx-aug/aug-fireburst.safx.json)
  fireJump: { sheet: 'burning', size: 1.2, cap: 10 }, // (the flame landing on a neighbour; + fireJumpFlare)
  fireJumpFlare: { sheet: 'aug-fireburst', size: 1.2, cap: 10 },
  pcloud: { sheet: 'poison-cloud', r: 1.3, hold: 1150, alpha: 0.4, depth: 5, cap: 12 }, // (a poison cloud on the road, while it lasts)
  weak: { sheet: 'aug-weak', size: 0.7, cap: 10 }, // (sa-fx: poison's weakened mark)
  // frost (2026-12-09, the user: natural, no white diamonds): sa-fx in pale ice colours, normal blend, under the HP bars
  // (depth 25: enemies 20, bars 30), within the enemy's body; the enemy itself takes a pale blue tint (scene.ts)
  crust: { sheet: 'aug-crust', size: 0.9, cap: 10, depth: 25 }, // (frost building up at the feet)
  frostFeet: { sheet: 'aug-frostfeet', size: 1.3, hold: 400, keep: true, cap: 15, depth: 25 }, // (frozen: frost creeping up from the feet, held)
  jolt: { sheet: 'aug-jolt', size: 0.9, cap: 8 }, // (sa-fx: lightning's stagger)
  shatter: { sheet: 'aug-thaw', size: 1, cap: 10, depth: 25 }, // (cracks, a few chips falling)
  orbHit: { sheet: 'hit-spark', size: 0.6, cap: 8 }, // (an orb's hit: was a plain ring)
  // (drawn by allies() from the sim's zones, not as events: listed here so their sheets load)
  trapPlate: { sheet: 'aug-trap', size: 0.9 },
  turretBase: { sheet: 'aug-turret', size: 1 },
  // 보스 길들이기 (2026-12-11): its strike on each enemy around it, and its going (sa-fx art/fx-aug/aug-tamehit / aug-tamegone)
  tameHit: { sheet: 'aug-tamehit', size: 1, cap: 10 },
  tameGone: { sheet: 'aug-tamegone', size: 2.2, cap: 4 },
  poison: { sheet: 'poison-cloud', r: 2, cap: 8, alpha: 0.8 },
  steam: { sheet: 'smoke-bomb', r: 2, cap: 5, alpha: 0.55 },
  corpse: { sheet: 'small-explosion', r: 2, cap: 6, alpha: 0.9 },
  // 팔진도 (2026-12-11): the snap where it was sprung (sa-fx aug-trapsnap), a puff as it goes, the gold gathering where it
  // lands (aug-trapappear); the plate itself shakes for a moment first (allies: trapShake)
  trap: { sheet: 'aug-trapsnap', size: 1.8, cap: 6 }, // (over the enemies on it: the default effect depth)
  trapGone: { sheet: 'poof', size: 0.8, cap: 6, depth: 5 },
  trapNew: { sheet: 'aug-trapappear', size: 1.1, cap: 6, depth: 4 },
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
  burn: FIRE, fireJump: FIRE, freeze: FROST, shatter: FROST, poison: POISON, steam: 0xd8d8d8, corpse: 0xff6a4a, turretShot: BOLT, burst: STEEL, twin: VOID, rain: STEEL,
  store: LIGHT, rift: VOID, shake: EARTH, streak: BOLT, musou: 0xff8a6a, titan: EARTH, chaos: VOID, gravity: VOID, fan: FROST, fanBurst: FROST, moonWarn: VOID, moon: VOID,
  rewind: STEEL, drum: LIGHT, siege: LIGHT, swap: VOID, warp: VOID, overkill: 0xff7a5a, giant: LIGHT, bolt: BOLT, dragon: FIRE, orbs0: VOID,
};
/** Kinds drawn at the END of their line (x1, y1), not its start. */
/** The sky strikes (2026-12-09): a jagged bolt from the top of the map, ~6 at once (more: damage only), one full-view
 *  flash a second at most; 효과 줄이기 / a low quality step: no flash or shake, every other bolt. */
const SKY = { max: 6, segs: 11, jitter: 0.9, life: 260, flashMs: 140, flashGap: 1000, scorchMs: 1400 };
const SKY_KINDS: Record<string, 'normal' | 'big'> = { sky: 'normal', skyBig: 'big', pillar: 'big' };
const AT_END = new Set(['giant', 'warp', 'swap', 'overkill', 'bolt', 'fireJump']);
/** Small extras left out with 효과 줄이기 / a low quality step (the effect itself still shows). */
const EXTRA = new Set(['weak', 'crust', 'jolt']);
const FROST_FX = new Set(['freeze', 'shatter', 'crust']);
/** Zones drawn as what they are by allies() (a soldier, the tamed boss, a trap plate, the arrows planted), not as a ring. */
const TRAP_SHEETS = ['aug-trapsnap', 'poof', 'aug-trapappear'];
const TRAP_SHAKE = 180; // ms a sprung trap's plate shakes where it was
/** 보스 길들이기: the killed boss's own look (scene.ts: the frame it was drawn with, its walk / attack frames if it has them). */
export interface TameLook { tex: string; frame: string; scale: number; walk?: string[]; atk?: string[] }
const TAME_MAX = 4; // tamed bosses drawn at once (more: only the hits)
const TAME_ATK = 300; // ms of its attack (frames or a lunge)
interface TameDraw { img: Phaser.GameObjects.Image; halo: Phaser.GameObjects.Image; barBg: Phaser.GameObjects.Rectangle; bar: Phaser.GameObjects.Rectangle; tag: Phaser.GameObjects.Text; look: TameLook; x: number; y: number; left: boolean; hitAt: number; hx: number; total: number; at: number }
const ALLY_ZONES = new Set(['convert', 'tame', 'traps', 'turret', 'lubu']);
const FROST_MANY = 15; // more frozen at once: only the tint and the crust at the feet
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
  fireJump: { col: 0xffb04a, w: 0.22, life: 320 },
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
  keep: boolean;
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
  private bolts: number[] = []; // born (ms) of the live sky bolts
  private skyN = 0;
  private scorches: { img: Phaser.GameObjects.Image; born: number }[] = [];
  private freeScorch: Phaser.GameObjects.Image[] = [];
  private flashImg?: Phaser.GameObjects.Image;
  private flashAt = -1e9;
  private shakeAt = -1e9;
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
    // the scorch mark (an sa-fx recipe: art/fx-aug/aug-scorch.safx.json, Sprite Aligner tools/cli.mjs fx), 16 frames of 64 px
    if (!scene.textures.exists('augfx_scorch')) {
      const im = new Image();
      im.onload = () => scene.textures.exists('augfx_scorch') || scene.textures.addSpriteSheet('augfx_scorch', im, { frameWidth: 64, frameHeight: 64 });
      im.src = scorchPng;
    }
    if (!scene.textures.exists('augfx_white')) {
      const c = scene.textures.createCanvas('augfx_white', 4, 4)!;
      c.getContext().fillStyle = '#ffffff';
      c.getContext().fillRect(0, 0, 4, 4);
      c.refresh();
    }
    // (the effect sheets: fetched the first time an effect asks for one - requestSheet; 2026-12-11: all ~40 at the
    // start held ~120 MB of GPU memory late in a game, half of it never drawn)
  }

  private asked = new Set<string>();
  /** Start fetching an effect sheet (once; its first showing is skipped, the next ones have it). Our own fetch: the
   *  scene's loader may be busy with the game's own files for a long time. */
  private requestSheet(n: string) {
    if (this.asked.has(n)) return;
    this.asked.add(n);
    const scene = this.scene;
    const { img, json } = sheetUrls(n);
    if (!img || !json || scene.textures.exists(pixelfxKey(n))) return;
    void fetch(json)
      .then((r) => r.json())
      .then((j) => {
        const im = new Image();
        im.onload = () => scene.textures.exists(pixelfxKey(n)) || scene.textures.addAtlas(pixelfxKey(n), im, j);
        im.src = img;
      })
      .catch(() => undefined);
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
      if (!sheet) return void this.requestSheet(sp.sheet);
      this.sheets.set(sp.sheet, sheet); // (the sheet's play data is built once, not at every effect)
    }
    const across = Math.max(0.6, sp.r ? (e.r ?? 1) * sp.r : (sp.size ?? 1)) * this.tile * (sp.hold ? 1 : 0.8); // (a burst's core a little smaller)
    const key = sp.hold ? `${k}:${Math.round(x / 40)}:${Math.round(y / 40)}` : '';
    const near = this.live.find((l) => (key ? l.key === key : l.name === sp.sheet && now - l.born < 160 && Math.hypot(l.x - x, l.y - y) < this.tile * 0.7));
    if (near) {
      near.n++;
      if (!sp.keep) near.bump = Math.min(1.5, 1 + 0.06 * near.n);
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
    this.live.push({ add: sheet.blend !== 'normal', key, sheet, name: sp.sheet, img, t0: now, until: sp.hold ? now + sp.hold : 0, keep: !!sp.keep, born: now, bump: 1, base: (across / sheet.size) * (atCastle ? 0.6 : 1), spin: sp.spin ?? 0, rot, alpha: (sp.alpha ?? 1) * (atCastle ? 0.55 : 1), from: sp.from ? sheet.impactMs : 0, speed: sp.speed ?? 1, n: 1, x, y });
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

  /** One segment of a bolt (a pooled glowing line; the sky strikes are capped by SKY.max, not by the beams' cap). */
  private seg(x0: number, y0: number, x1: number, y1: number, w: number, col: number, life: number, now: number) {
    const img = (this.freeBeams.pop() ?? this.scene.add.image(0, 0, 'augfx_line')).setVisible(true).setBlendMode(Phaser.BlendModes.ADD).setDepth(896).setOrigin(0, 0.5);
    this.beams.push({ img, born: now, life, w });
    const dx = x1 - x0;
    const dy = y1 - y0;
    img.setPosition(x0, y0).setRotation(Math.atan2(dy, dx)).setTint(col);
    img.setDisplaySize(Math.max(2, Math.hypot(dx, dy)), Math.max(7, w * 2.4));
  }

  /** A bolt from the sky onto (x, y): a jagged core with a wide glow and a branch, the flash and sparks where it lands,
   *  a scorch mark left a moment; big: thicker, and a small shake (at most once a second, never with 효과 줄이기). */
  private sky(x: number, y: number, big: boolean, now: number) {
    this.bolts = this.bolts.filter((b) => now - b < SKY.life);
    if (this.bolts.length >= SKY.max) return; // (the rest: damage only)
    if (this.calm && this.skyN++ % 2) return; // (효과 줄이기: every other bolt)
    this.bolts.push(now);
    const T = this.tile;
    const top = this.bounds ? this.bounds.y : this.scene.cameras.main.worldView.y;
    const pts: [number, number][] = [];
    const x0 = x + (Math.random() - 0.5) * T * 1.6;
    for (let i = 0; i <= SKY.segs; i++) {
      const t = i / SKY.segs;
      const j = i === 0 || i === SKY.segs ? 0 : (Math.random() * 2 - 1) * SKY.jitter * T;
      pts.push([x0 + (x - x0) * t + j, top + (y - top) * t]);
    }
    const w = (big ? 0.1 : 0.07) * T; // (a line image is drawn w x 2.4 thick)
    for (let i = 0; i < SKY.segs; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      this.seg(a[0], a[1], b[0], b[1], w * 3, 0x7fb8ff, SKY.life, now); // the glow
      this.seg(a[0], a[1], b[0], b[1], w, 0xf2f8ff, SKY.life, now); // the white-hot core
    }
    // a branch off the lower half
    let [bx, by] = pts[Math.floor(SKY.segs * 0.55)];
    const dir = Math.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < 3; i++) {
      const nx = bx + dir * (0.4 + Math.random() * 0.5) * T;
      const ny = by + (0.5 + Math.random() * 0.4) * T;
      this.seg(bx, by, nx, ny, w * 0.6, 0xcfe6ff, SKY.life * 0.8, now);
      [bx, by] = [nx, ny];
    }
    this.spot('skyHit', SPOT.skyHit, x, y, {}, now);
    this.spot('skySpark', SPOT.skySpark, x, y, {}, now);
    if (this.scene.textures.exists('augfx_scorch') && this.scorches.length < SKY.max * 2) {
      const img = (this.freeScorch.pop() ?? this.scene.add.image(0, 0, 'augfx_scorch', 0)).setVisible(true).setDepth(4).setPosition(x, y + T * 0.25);
      img.setScale(((big ? 1.5 : 1.1) * T) / 36).setFrame(0).setAlpha(0.9);
      this.scorches.push({ img, born: now });
    }
    if (big) this.shake(now);
  }

  /** The full-view flash (at most once a second; never with 효과 줄이기 or the screen-effects option off). */
  private flash(now: number) {
    if (this.calm || !screenFxOn() || now - this.flashAt < SKY.flashGap) return;
    this.flashAt = now;
    const cam = this.scene.cameras.main;
    this.flashImg ??= this.scene.add.image(0, 0, 'augfx_white').setOrigin(0, 0).setScrollFactor(0).setDepth(2000).setBlendMode(Phaser.BlendModes.ADD);
    this.flashImg.setDisplaySize(cam.width, cam.height).setTint(0xd8ecff).setAlpha(0.3).setVisible(true);
  }

  private shake(now: number) {
    if (this.calm || !screenFxOn() || now - this.shakeAt < SKY.flashGap) return;
    this.shakeAt = now;
    this.scene.cameras.main.shake(110, 0.0035);
  }

  /** Frost: 효과 줄이기 = the tint only (scene.ts); many frozen = the crust at the feet only, no thaw chips. */
  private frost(e: Extract<SimEvent, { e: 'augFx' }>, now: number) {
    if (this.calm) return;
    const x = this.px(e.x);
    const y = this.py(e.y);
    let frozen = 0;
    for (const l of this.live) if (l.name === 'aug-frostfeet' && l.until >= now) frozen++;
    const many = frozen >= FROST_MANY;
    if (e.k === 'freeze') return void this.spot(many ? 'crust' : 'frostFeet', many ? SPOT.crust : { ...SPOT.frostFeet, hold: (e.n ?? 8) * 50 }, x, y, e, now);
    if (e.k === 'shatter' && !many) return void this.spot('shatter', SPOT.shatter, x, y, e, now);
    if (e.k === 'crust' && !many) this.spot('crust', SPOT.crust, x, y, e, now);
  }

  private allyImg = new Map<string, Phaser.GameObjects.Image>();
  private allyX = new Map<string, number>();
  private lubuLeft = false; // 인중여포: the way he faces (kept while he stands)
  private lubuHitAt = -1e9; // ...his last strike (the attack pulse)
  private tames = new Map<string, TameDraw>(); // 보스 길들이기: each tamed boss drawn (by its zone)
  private trapShakes: { x: number; y: number; t0: number }[] = []; // 팔진도: sprung plates shaking where they were
  private shakeImgs: Phaser.GameObjects.Image[] = [];

  /**
   * The zones that are things (2026-12-09, the user: they were plain rings), read from the sim every frame (they move,
   * arm and rearm): 귀순 - a soldier of ours walking back up the road (facing its way, a step bob, fading at its end);
   * 보스 길들이기 - the round's boss fighting for us; 함정 - a spike plate (spikes up when armed, down while it recharges);
   * 꽂힌 화살 포탑 - the arrows planted in the ground. `look`: the textures the scene has (soldier sprite, the boss frame).
   */
  allies(zn: AugZone[], tick: number, now: number, look: { soldier?: { key: string; h: number }; tame?: (x: number, y: number) => TameLook | undefined; lubu?: { key: string; h: number } }) {
    const seen = new Set<string>();
    const fade = (z: AugZone) => Math.max(0, Math.min(1, (z.end - tick) / 8));
    const put = (key: string, tex: string, frame: string | number | undefined, x: number, y: number, scale: number, depth: number, alpha: number, flip = false, originY = 0.5) => {
      seen.add(key);
      let im = this.allyImg.get(key);
      if (!im) this.allyImg.set(key, (im = this.scene.add.image(0, 0, tex, frame)));
      if (im.texture.key !== tex || (frame !== undefined && im.frame.name !== String(frame))) im.setTexture(tex, frame);
      im.setOrigin(0.5, originY).setPosition(Math.round(x), Math.round(y)).setScale(scale).setDepth(depth).setAlpha(alpha).setFlipX(flip).setVisible(true);
    };
    // (an ally: a soft green ring at its feet, so the tamed boss / a soldier is never read as an enemy)
    const mark = (x: number, y: number, w: number, a: number) => {
      this.circle('augfx_ring', x, y, w, 0x7fe08a, 0.55 * a);
      const im = this.pool[this.used - 1];
      im.setScale(im.scaleX, im.scaleX * 0.42).setDepth(19);
    };
    const sheet = (name: string) => this.sheets.get(name) ?? (() => { const sh = loadedPixelfx(this.scene, pixelfxKey(name)); if (sh) this.sheets.set(name, sh); else this.requestSheet(name); return sh; })();
    for (const z of zn) {
      const x = this.px(z.x);
      const y = this.py(z.y);
      if (z.k === 'traps') {
        for (const n of TRAP_SHEETS) this.requestSheet(n); // (the snap / puff / gathering in before the first spring)
        const sh = sheet('aug-trap');
        if (sh) put(`traps:${z.a}`, sh.tex, sh.names[tick < (z.n ?? 0) ? 1 : 0], x, y, (SPOT.trapPlate.size! * this.tile) / sh.size, 4, 1);
      } else if (z.k === 'turret') {
        const sh = sheet('aug-turret');
        if (sh) put(`turret:${z.end}:${z.x}`, sh.tex, sh.names[0], x, y, (SPOT.turretBase.size! * this.tile) / sh.size, 6 + y / 100000, fade(z));
      } else if (z.k === 'convert' && look.soldier) {
        const key = `convert:${z.end}`;
        const was = this.allyX.get(key) ?? x;
        this.allyX.set(key, x);
        const bob = Math.abs(Math.sin(now / 110)) * 2;
        mark(x, y + 2, this.tile * 0.32, fade(z));
        put(key, look.soldier.key, undefined, x, y + 3 - bob, (0.8 * this.tile) / look.soldier.h, 20 + y / 100000, fade(z), x < was - 0.01, 1);
      } else if (z.k === 'lubu' && look.lubu) {
        // 인중여포: 여포 on his horse riding the road (his field sprite, facing the way he rides); a strike: the units'
        // attack pulse (a quick swell from the feet)
        const was = this.allyX.get('lubu') ?? x;
        this.allyX.set('lubu', x);
        if (Math.abs(x - was) > 0.3) this.lubuLeft = x < was;
        const since = now - this.lubuHitAt;
        const p = since >= 0 && since < 160 ? 1 + 0.14 * Math.sin((Math.PI * since) / 160) : 1;
        const bob = Math.abs(Math.sin(now / 70)) * 2;
        mark(x, y + 2, this.tile * 0.4, 1);
        put('lubu', look.lubu.key, undefined, x, y + 4 - bob, ((1.05 * this.tile) / look.lubu.h) * p, 20 + y / 100000, 1, this.lubuLeft, 1);
      } else if (z.k === 'tame' && look.tame) {
        if (this.tames.size >= TAME_MAX && !this.tames.has(this.tameKey(z))) continue;
        this.tame(z, x, y, tick, now, look.tame, fade(z));
      }
    }
    for (const [k, im] of this.allyImg) if (!seen.has(k)) (im.destroy(), this.allyImg.delete(k), this.allyX.delete(k));
    for (const [k, d] of this.tames)
      if (!zn.some((z) => z.k === 'tame' && this.tameKey(z) === k)) {
        // its time is up: a puff of blue smoke and gold motes where it stood
        this.spot('tameGone', SPOT.tameGone, d.x, d.y - 4, {}, now);
        for (const o of [d.img, d.halo, d.barBg, d.bar, d.tag]) o.destroy();
        this.tames.delete(k);
      }
    // 팔진도: a sprung plate (its armed frame) jitters a few px for TRAP_SHAKE ms - the trap shakes, not the screen - then a puff
    const tsh = sheet('aug-trap');
    this.trapShakes = this.trapShakes.filter((t) => {
      if (now - t.t0 < TRAP_SHAKE) return true;
      this.spot('trapGone', SPOT.trapGone, t.x, t.y, {}, now);
      return false;
    });
    this.trapShakes.forEach((t, i) => {
      if (!tsh) return;
      const im = (this.shakeImgs[i] ??= this.scene.add.image(0, 0, tsh.tex, tsh.names[0]));
      const j = this.calm ? 0 : Math.round(Math.sin((now - t.t0) * 0.35) * 2);
      im.setTexture(tsh.tex, tsh.names[0]).setPosition(t.x + j, t.y).setScale((SPOT.trapPlate.size! * this.tile) / tsh.size).setDepth(4.5).setVisible(true);
    });
    for (let i = this.trapShakes.length; i < this.shakeImgs.length; i++) this.shakeImgs[i].setVisible(false);
  }

  private tameKey = (z: AugZone) => `${z.end}:${z.n ?? 0}`;

  /**
   * 보스 길들이기 (2026-12-11, the user: it fought unseen): the killed boss itself, as big as it was, walking its road
   * after the enemies (its walk frames, else a step bob; facing its way), a blue rim and a blue ring at its feet (ours),
   * a small "길들임" tag over a bar of its time left; each strike plays its attack frames (else a lunge).
   */
  private tame(z: AugZone, x: number, y: number, tick: number, now: number, lookOf: (x: number, y: number) => TameLook | undefined, alpha: number) {
    const key = this.tameKey(z);
    let d = this.tames.get(key);
    if (!d) {
      const look = lookOf(z.x, z.y);
      if (!look) return;
      const sc = this.scene;
      d = {
        img: sc.add.image(x, y, look.tex, look.frame).setOrigin(0.5, 1),
        halo: sc.add.image(x, y, look.tex, look.frame).setOrigin(0.5, 1).setTintFill(0x6ab8ff),
        barBg: sc.add.rectangle(0, 0, 1, 1, 0x101820, 0.85).setOrigin(0, 0.5),
        bar: sc.add.rectangle(0, 0, 1, 1, 0xffd76a, 1).setOrigin(0, 0.5),
        tag: sc.add.text(0, 0, t('길들임'), { fontSize: '10px', fontStyle: 'bold', color: '#ffe9a8', stroke: '#16305a', strokeThickness: 3 }).setOrigin(0.5, 1),
        look, x, y, left: false, hitAt: -1e9, hx: x, total: Math.max(1, z.end - tick), at: now,
      };
      this.tames.set(key, d);
    }
    // the sim moves it every 0.5 s: drawn gliding there
    const k = Math.min(1, (now - d.at) / 260);
    d.at = now;
    const mx = x - d.x;
    d.x += mx * k;
    d.y += (y - d.y) * k;
    const moving = Math.abs(mx) + Math.abs(y - d.y) > 0.6;
    if (Math.abs(mx) > 0.3) d.left = mx < 0;
    const lk = d.look;
    const since = now - d.hitAt;
    const striking = since >= 0 && since < TAME_ATK;
    let frame = lk.frame;
    let sx = 1, sy = 1, ox = 0, bob = 0;
    if (striking && lk.atk) frame = lk.atk[Math.min(lk.atk.length - 1, Math.floor((since / TAME_ATK) * lk.atk.length))];
    else if (striking) {
      // no attack frames: a lunge toward what it hits (a swell, a step forward)
      const p = Math.sin((Math.PI * since) / TAME_ATK);
      sx = 1 + 0.1 * p;
      sy = 1 + 0.14 * p;
      ox = Math.sign(d.hx - d.x || 1) * 4 * p;
    } else if (moving && lk.walk) frame = lk.walk[Math.floor(now / 140) % lk.walk.length];
    else if (moving) bob = Math.abs(Math.sin(now / 130)) * 2;
    if (striking) d.left = d.hx < d.x;
    const s = lk.scale;
    const fx = Math.round(d.x + ox);
    const fy = Math.round(d.y + 4 - bob);
    const dep = 20 + fy / 1000;
    d.img.setTexture(lk.tex, frame).setPosition(fx, fy).setScale(s * sx * (d.left ? -1 : 1), s * sy).setDepth(dep).setAlpha(alpha);
    d.halo.setTexture(lk.tex, frame).setPosition(fx, fy + 1).setScale(s * sx * 1.1 * (d.left ? -1 : 1), s * sy * 1.06).setDepth(dep - 0.0005).setAlpha(0.85 * alpha);
    this.circle('augfx_ring', fx, Math.round(d.y) + 3, this.tile * 0.62, 0x3f8cff, 0.9 * alpha);
    const ring = this.pool[this.used - 1];
    ring.setScale(ring.scaleX, ring.scaleX * 0.42).setDepth(19);
    // its time left, and the tag, over its head
    const top = fy - d.img.frame.realHeight * s * sy - 3;
    const w = Math.round(this.tile * 0.9);
    const left = Math.max(0, Math.min(1, (z.end - tick) / d.total));
    d.barBg.setPosition(fx - w / 2 - 1, top).setSize(w + 2, 5).setDepth(33).setAlpha(alpha);
    d.bar.setPosition(fx - w / 2, top).setSize(Math.max(1, Math.round(w * left)), 3).setDepth(33.1).setAlpha(alpha);
    d.tag.setPosition(fx, top - 3).setDepth(33.2).setAlpha(alpha);
  }

  /** 보스 길들이기: a strike at (x, y) tiles: the nearest tamed boss attacks, an impact on each enemy it hits (screen px). */
  tameHit(x: number, y: number, foes: { x: number; y: number }[], now: number) {
    const X = this.px(x);
    const Y = this.py(y);
    let best: TameDraw | undefined;
    for (const d of this.tames.values()) if (!best || Math.hypot(d.x - X, d.y - Y) < Math.hypot(best.x - X, best.y - Y)) best = d;
    if (best) ((best.hitAt = now), (best.hx = foes[0]?.x ?? best.x));
    if (this.calm && foes.length > 1) foes = foes.slice(0, 1);
    for (const f of foes) this.spot('tameHit', SPOT.tameHit, f.x, f.y - this.tile * 0.25, {}, now);
  }

  add(e: SimEvent, now: number) {
    if (e.e !== 'augZone' && e.e !== 'augFx') return;
    if (e.e === 'augFx' && e.k === 'lubuHit') return void (this.lubuHitAt = now);
    if (e.e === 'augFx' && e.k === 'tameHit') return; // (scene.ts: tameHit, with the enemies it struck)
    if (e.e === 'augFx' && e.k === 'trapMove') {
      // the sprung plate shakes where it was (TRAP_SHAKE ms), then a puff; the new one gathers at once where it lands
      this.trapShakes.push({ x: this.px(e.x), y: this.py(e.y), t0: now });
      this.spot('trapNew', SPOT.trapNew, this.px(e.x1!), this.py(e.y1!), e, now);
      return;
    } // (인중여포's strike: his pulse; the scene draws his afterimage)
    if (e.e === 'augFx' && e.k === 'storm') return void (this.flash(now), this.shake(now)); // (뇌우 begins: the bolts follow)
    if (e.e === 'augFx' && SKY_KINDS[e.k]) return void this.sky(this.px(e.x), this.py(e.y), SKY_KINDS[e.k] === 'big', now);
    if (e.e === 'augFx' && EXTRA.has(e.k) && this.calm) return;
    if (e.e === 'augFx' && FROST_FX.has(e.k)) return void this.frost(e, now);
    const x = this.px(e.x);
    const y = this.py(e.y);
    if (e.e === 'augZone' && ALLY_ZONES.has(e.k)) return;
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
      if (e.k === 'burn' || e.k === 'fireJump') this.spot(`${e.k}Flare`, SPOT[`${e.k}Flare`], end ? x1 : x, end ? y1 : y, e, now); // (fire: a bigger, brighter burst)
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
        if (held && l.until >= now) f = l.keep ? n - 1 : f % n;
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
    // the flash and the scorch marks
    if (this.flashImg?.visible) {
      const k = (now - this.flashAt) / SKY.flashMs;
      if (k >= 1) this.flashImg.setVisible(false);
      else this.flashImg.setAlpha(0.3 * (1 - k));
    }
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const sc = this.scorches[i];
      const k = (now - sc.born) / SKY.scorchMs;
      if (k >= 1) {
        sc.img.setVisible(false);
        this.freeScorch.push(sc.img);
        this.scorches.splice(i, 1);
        continue;
      }
      sc.img.setFrame(Math.min(15, Math.floor(k * 16))).setAlpha(0.9 * (1 - k * k));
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
