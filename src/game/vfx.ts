// Skill / attack effects: AI-made pixel effect sprites (art/vfx, luminance-keyed, additive) animated in code
// (scale / rotate / fade / move) plus pixel particles. Client-only, driven by sim events.
// Pooled: at most MAX_FX sprites and MAX_PARTS particles (the oldest are dropped).

import Phaser from 'phaser';
import { prefs } from './prefs';
import { fewerFx } from './aug-quality';
import { screenFxOn } from './screenfx';
import SHEETS from '../../art/fx/sheets.json';
import { loadedPixelfx, pixelfxKey, type PixelfxSheet } from './pixelfx';

const URLS = import.meta.glob('../../art/vfx/atlas.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (ext: string) => Object.entries(URLS).find(([p]) => p.endsWith(ext))?.[1];
export const VFX = 'vfx';
const MAX_FX = 160;
const MAX_FLIGHTS = 90; // arrows in the air (the oldest lands at once)
const MAX_PARTS = 700;
const DEPTH = 32;
export const LINGER_DEPTH = 4; // lingering zones (clouds, fires, mines): on the ground, under the units and enemies
const MAX_OUTLINES = 12;
// skill sheets (art/fx: sa-fx@1 recipes rendered by scripts/build-fx.mjs): frame animations, one atlas page per key
const SHEET_URLS = import.meta.glob('../../art/fx/fx*.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const SHEET_PAGES = Array.from({ length: SHEETS.pages }, (_, n) => ({
  key: `fxs${n}`,
  img: Object.entries(SHEET_URLS).find(([p]) => p.endsWith(`/fx${n}.webp`))?.[1],
  json: Object.entries(SHEET_URLS).find(([p]) => p.endsWith(`/fx${n}.json`))?.[1],
}));
export interface SheetMeta { frames: number; durations: number[]; impactFrame: number; impactMs: number; blend: string; size: number; loop: boolean; use: 'at' | 'aim' | 'each' | 'swing'; reach: number; hitStop?: number; anchor?: 'feet' | 'body'; pivot?: number }
export const SHEET = SHEETS.fx as Record<string, SheetMeta>;
const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
/** Sheet pixels are drawn this big (the game's pixel art is chunky: one art pixel = 2 screen px). */
export const SHEET_PX = 2;
const MAX_SHEETS = PHONE ? 32 : 56; // phones: fewer at once (the oldest is dropped)
// dev only: ?fxold plays the old effects (before / after comparisons, scripts/vfxshots.cjs)
const NO_SHEETS = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('fxold');

export interface SheetOpts {
  scale?: number;
  rot?: number; // radians
  delay?: number; // ms
  depth?: number;
  flip?: boolean;
  speed?: number; // playback speed (game x2 / x3)
  alpha?: number;
  /** On a unit: its feet (baseline) and torso y. A 'feet' sheet (a ground aura) puts its pivot line on the feet, the
   *  others centre on the torso; without it the sheet centres on (x, y) as always. */
  on?: { feet: number; body: number };
}

interface Sheet {
  img: Phaser.GameObjects.Image;
  key: string;
  m: SheetMeta;
  t0: number;
  speed: number;
  frame: number;
  pfx?: PixelfxSheet; // a pixelfx sheet (its own atlas and frame names)
}

export interface FxOpts {
  dur?: number; // ms
  delay?: number;
  s0?: number; // scale start / end
  s1?: number;
  a0?: number; // alpha start / end
  a1?: number;
  rot?: number; // radians
  spin?: number; // radians per second
  tint?: number;
  vx?: number; // px per second
  vy?: number;
  sx?: number; // extra x scale (stretch along the rotation)
  ease?: (t: number) => number;
  depth?: number;
  normal?: boolean; // normal blend instead of additive
}

interface Fx {
  img: Phaser.GameObjects.Image;
  t0: number;
  o: Required<Omit<FxOpts, 'tint' | 'ease' | 'normal'>> & { ease: (t: number) => number };
  x: number;
  y: number;
}

interface Flight {
  img: Phaser.GameObjects.Image;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  t0: number;
  ms: number;
  arc: number; // px the path rises at its middle
  trail: number; // trail particle color (-1 = none)
  trailLife: number;
  hit?: () => void;
}

interface Outline {
  x: number;
  y: number;
  r: number; // px
  color: number;
  t0: number;
  dur: number;
  a: number; // peak alpha
}

interface Part {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t0: number;
  life: number;
  color: number;
  size: number;
  g: number; // gravity px/s^2
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

export class Vfx {
  private live: Fx[] = [];
  private free: Phaser.GameObjects.Image[] = [];
  private parts: Part[] = [];
  private flights: Flight[] = [];
  private pg: Phaser.GameObjects.Graphics;
  private og: Phaser.GameObjects.Graphics;
  private outlines: Outline[] = [];
  private sheets: Sheet[] = [];
  private freeSheets: Phaser.GameObjects.Image[] = [];
  private pageOf = new Map<string, string>(); // frame name -> atlas page key
  private pfx = new Map<string, PixelfxSheet | null>(); // pixelfx sheets by name (null: not loaded)

  constructor(private scene: Phaser.Scene) {
    this.pg = scene.add.graphics().setDepth(DEPTH + 1).setBlendMode(Phaser.BlendModes.ADD);
    this.og = scene.add.graphics().setDepth(LINGER_DEPTH + 1);
  }

  static preload(scene: Phaser.Scene) {
    const img = url('.webp');
    const json = url('.json');
    if (img && json) scene.load.atlas(VFX, img, json);
    for (const p of SHEET_PAGES) if (p.img && p.json) scene.load.atlas(p.key, p.img, p.json);
  }

  /** The atlas page holding a sheet frame (undefined: not loaded). */
  private page(frame: string): string | undefined {
    if (this.pageOf.has(frame)) return this.pageOf.get(frame);
    for (const p of SHEET_PAGES) {
      if (this.scene.textures.exists(p.key) && this.scene.textures.get(p.key).has(frame)) {
        this.pageOf.set(frame, p.key);
        return p.key;
      }
    }
    return undefined;
  }

  /** A skill sheet exists and is loaded. */
  hasSheet(key: string) {
    return !NO_SHEETS && !!SHEET[key] && !!this.page(`${key}_0`);
  }

  /**
   * A skill sheet (frame animation) at (x, y): its frames at their own durations, additive or normal blend as the
   * recipe says. Returns the ms until its impact frame (0 if it could not play). At most MAX_SHEETS at once.
   */
  sheet(key: string, x: number, y: number, o: SheetOpts = {}): number {
    const m = SHEET[key];
    const pg = m && this.page(`${key}_0`);
    if (!m || !pg || NO_SHEETS) return 0;
    if (this.sheets.length >= MAX_SHEETS) this.killSheet(this.sheets.shift()!);
    const img = (this.freeSheets.pop() ?? this.scene.add.image(0, 0, pg, `${key}_0`)).setTexture(pg, `${key}_0`).setVisible(true);
    img.setBlendMode(m.blend === 'normal' ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD).setDepth(o.depth ?? DEPTH + 1);
    const feet = !!o.on && m.anchor === 'feet';
    const ay = o.on ? (feet ? o.on.feet : o.on.body) : y;
    img.setPosition(Math.round(x), Math.round(ay)).setScale((o.scale ?? 1) * SHEET_PX).setRotation(o.rot ?? 0).setFlipX(!!o.flip).setAlpha(o.alpha ?? 1).setOrigin(0.5, feet ? (m.pivot ?? 0.5) : 0.5);
    const speed = o.speed ?? 1;
    const s: Sheet = { img, key, m, t0: this.scene.time.now + (o.delay ?? 0), speed, frame: 0 };
    if (o.delay) img.setVisible(false);
    this.sheets.push(s);
    const at = (o.delay ?? 0) + m.impactMs / speed;
    // a full signature's hit-stop (its impact frame is held in the sheet): the camera gives a small nudge with it
    if ((m.hitStop ?? 0) >= 100) this.later(at, () => this.shake(m.hitStop!, 0.0015));
    return at;
  }

  /** A pixelfx sheet (src/game/pixelfx.ts, loaded with preloadPixelfx) is loaded. */
  hasPixelfx(name: string) {
    return !!this.pixelfxSheet(name);
  }

  private pixelfxSheet(name: string) {
    let m = this.pfx.get(name);
    if (!m) {
      m = loadedPixelfx(this.scene, pixelfxKey(name)) ?? null;
      if (m) this.pfx.set(name, m);
    }
    return m;
  }

  /**
   * A pixelfx sheet at (x, y) (its pivot there, e.g. the feet): like sheet(), its frames at their own durations,
   * additive or normal blend as meta.play says. onImpact runs on the impact frame with the act's hit-stop (ms, 0 if
   * none). Returns the ms until impact (0 if it could not play).
   */
  pixelfx(name: string, x: number, y: number, o: SheetOpts & { onImpact?: (freezeMs: number) => void } = {}): number {
    const m = this.pixelfxSheet(name);
    if (!m) return 0;
    if (this.sheets.length >= MAX_SHEETS) this.killSheet(this.sheets.shift()!);
    const img = (this.freeSheets.pop() ?? this.scene.add.image(0, 0, m.tex, m.names[0])).setTexture(m.tex, m.names[0]).setVisible(true);
    img.setBlendMode(m.blend === 'normal' ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD).setDepth(o.depth ?? DEPTH + 1);
    img.setPosition(Math.round(x), Math.round(y)).setScale((o.scale ?? 1) * SHEET_PX).setRotation(o.rot ?? 0).setFlipX(!!o.flip).setAlpha(o.alpha ?? 1);
    img.setOrigin(o.flip ? 1 - m.origin[0] : m.origin[0], m.origin[1]);
    const speed = o.speed ?? 1;
    this.sheets.push({ img, key: name, m, t0: this.scene.time.now + (o.delay ?? 0), speed, frame: 0, pfx: m });
    if (o.delay) img.setVisible(false);
    const at = (o.delay ?? 0) + m.impactMs / speed;
    if (o.onImpact) this.scene.time.delayedCall(at, () => o.onImpact!(m.freezeMs / speed));
    return at;
  }

  private killSheet(s: Sheet) {
    s.img.setVisible(false);
    this.freeSheets.push(s.img);
  }

  get ready() {
    return this.scene.textures.exists(VFX);
  }

  has(frame: string) {
    return this.ready && this.scene.textures.get(VFX).has(frame);
  }

  /** One animated effect sprite. */
  fx(frame: string, x: number, y: number, o: FxOpts = {}) {
    if (!this.has(frame)) return;
    if (this.live.length >= MAX_FX) this.kill(this.live.shift()!);
    const img = (this.free.pop() ?? this.scene.add.image(0, 0, VFX, frame)).setFrame(frame).setVisible(true);
    img.setBlendMode(o.normal ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD).setDepth(o.depth ?? DEPTH);
    if (o.tint !== undefined) img.setTint(o.tint);
    else img.clearTint();
    const f: Fx = {
      img,
      t0: this.scene.time.now + (o.delay ?? 0),
      x,
      y,
      o: {
        dur: o.dur ?? 350,
        delay: o.delay ?? 0,
        s0: o.s0 ?? 1,
        s1: o.s1 ?? o.s0 ?? 1,
        a0: o.a0 ?? 1,
        a1: o.a1 ?? 0,
        rot: o.rot ?? 0,
        spin: o.spin ?? 0,
        vx: o.vx ?? 0,
        vy: o.vy ?? 0,
        sx: o.sx ?? 1,
        depth: o.depth ?? DEPTH,
        ease: o.ease ?? easeOut,
      },
    };
    img.setAlpha(f.o.delay > 0 ? 0 : f.o.a0);
    this.place(f, 0);
    this.live.push(f);
  }

  /**
   * The hit area of an area skill: a clear outline (thin ring + a faint fill) in the skill's element color, shown for
   * `dur` ms and fading out. At most MAX_OUTLINES at once (the oldest goes). 효과 줄이기: outline only, no fill.
   */
  outline(x: number, y: number, r: number, color: number, dur = 520, a = 0.9) {
    if (r < 10) return;
    if (this.outlines.length >= MAX_OUTLINES) this.outlines.shift();
    this.outlines.push({ x, y, r, color, t0: this.scene.time.now, dur, a });
  }

  /** Pixel particles flying out of (x, y). */
  sparks(x: number, y: number, color: number, n: number, speed = 90, life = 380, size = 2, gravity = 0) {
    n = fewerFx() ? Math.ceil(n / 2) : n;
    const now = this.scene.time.now;
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= MAX_PARTS) this.parts.shift();
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t0: now, life: life * (0.6 + Math.random() * 0.5), color, size, g: gravity });
    }
  }

  /** Particles drifting along a direction (petals, dust, wind). */
  drift(x: number, y: number, color: number, n: number, vx: number, vy: number, life = 900, size = 2, spread = 10) {
    n = fewerFx() ? Math.ceil(n / 2) : n;
    const now = this.scene.time.now;
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= MAX_PARTS) this.parts.shift();
      this.parts.push({
        x: x + (Math.random() - 0.5) * spread,
        y: y + (Math.random() - 0.5) * spread,
        vx: vx * (0.6 + Math.random() * 0.8),
        vy: vy * (0.6 + Math.random() * 0.8),
        t0: now,
        life,
        color,
        size,
        g: 0,
      });
    }
  }

  /** Light hit for basic arrows: a small core flash and two sparks (many arrows can land per frame). */
  tap(x: number, y: number, color: number, k = 1) {
    this.fx('flash', x, y, { dur: 70, s0: 0.35 * k, s1: 0.45 * k, tint: color, a0: 0.9 });
    this.sparks(x, y, color, 2, 50, 220);
  }

  /**
   * The standard hit: white-hot core flash (1-2 frames) -> colored glow -> thin shockwave ring -> sparks.
   * k = size factor (1 = normal hit).
   */
  burst(x: number, y: number, color: number, k = 1, glow = 'burst') {
    if (!prefs.reduceFx) this.fx('flash', x, y, { dur: 40, s0: 0.9 * k, s1: 1.1 * k, a0: 1, a1: 0.6 });
    this.fx(glow, x, y, { dur: 260, s0: 0.35 * k, s1: 0.75 * k, tint: color, a0: 0.95 });
    this.fx('ring', x, y, { dur: 300, s0: 0.15 * k, s1: 0.6 * k, tint: color, a0: 0.8 });
    this.sparks(x, y, color, Math.round(6 * k), 80 * k, 320);
  }

  /** A line / road skill: a chain of bursts sweeping through the points (x, y pairs). */
  chain(pts: { x: number; y: number }[], color: number, frame: string, gap = 70, k = 1) {
    pts.forEach((p, i) => {
      this.scene.time.delayedCall(i * gap, () => {
        this.fx(frame, p.x, p.y, { dur: 380, s0: 0.5 * k, s1: 0.9 * k, tint: frame === 'burst' ? color : undefined });
        this.burst(p.x, p.y, color, 0.8 * k);
      });
    });
  }

  /** Projectile that flies from a to b, then calls hit. */
  projectile(frame: string, ax: number, ay: number, bx: number, by: number, ms: number, o: FxOpts, trail: number, hit?: () => void) {
    const rot = Math.atan2(by - ay, bx - ax);
    this.fx(frame, ax, ay, { ...o, dur: ms, rot, vx: ((bx - ax) * 1000) / ms, vy: ((by - ay) * 1000) / ms, a1: o.a1 ?? 0.9, ease: (t) => t });
    const steps = fewerFx() ? 2 : 4;
    for (let i = 1; i <= steps; i++) {
      const t = i / (steps + 1);
      this.scene.time.delayedCall(ms * t, () => this.drift(ax + (bx - ax) * t, ay + (by - ay) * t, trail, 1, 0, 0, 180, 2, 2));
    }
    if (hit) this.scene.time.delayedCall(ms, hit);
  }

  /**
   * A pixel projectile (arrow / bolt) on a slight arc, rotated along its flight, with a short glow trail;
   * calls hit when it lands. Normal blend: the arrow is opaque pixel art, only the trail glows.
   */
  arrow(frame: string, ax: number, ay: number, bx: number, by: number, ms: number, arc: number, trail: number, scale = 1, hit?: () => void) {
    if (!this.has(frame)) {
      hit?.();
      return;
    }
    if (this.flights.length >= MAX_FLIGHTS) {
      const old = this.flights.shift()!;
      old.hit?.();
      this.kill({ img: old.img } as Fx);
    }
    const img = (this.free.pop() ?? this.scene.add.image(0, 0, VFX, frame)).setFrame(frame).setVisible(true);
    img.clearTint().setBlendMode(Phaser.BlendModes.NORMAL).setDepth(DEPTH).setScale(scale).setAlpha(1);
    const f: Flight = { img, ax, ay, bx, by, t0: this.scene.time.now, ms, arc, trail, trailLife: fewerFx() ? 70 : 150, hit };
    this.flights.push(f);
    this.flyTo(f, 0);
  }

  private flyTo(f: Flight, t: number) {
    const x = f.ax + (f.bx - f.ax) * t;
    const y = f.ay + (f.by - f.ay) * t - f.arc * 4 * t * (1 - t);
    const dy = f.by - f.ay - f.arc * 4 * (1 - 2 * t); // derivative: the arrow points along its path
    f.img.setPosition(Math.round(x), Math.round(y)).setRotation(Math.atan2(dy, f.bx - f.ax));
    return { x, y };
  }

  later(ms: number, fn: () => void) {
    this.scene.time.delayedCall(ms, fn);
  }

  shake(ms = 120, k = 0.004) {
    if (!prefs.reduceFx && screenFxOn()) this.scene.cameras.main.shake(ms, k); // screen-wide: off with 화면 번쩍임 줄이기
  }

  update(now: number) {
    for (let i = this.sheets.length - 1; i >= 0; i--) {
      const s = this.sheets[i];
      let t = (now - s.t0) * s.speed;
      if (t < 0) continue;
      const d = s.m.durations;
      let f = 0;
      while (f < d.length && t >= d[f]) t -= d[f++];
      if (f >= d.length) {
        this.killSheet(s);
        this.sheets.splice(i, 1);
        continue;
      }
      if (f !== s.frame || !s.img.visible) {
        s.frame = f;
        if (s.pfx) s.img.setTexture(s.pfx.tex, s.pfx.names[f]);
        else {
          const name = `${s.key}_${f}`;
          const pg = this.page(name);
          if (pg) s.img.setTexture(pg, name);
        }
        s.img.setVisible(true);
      }
    }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const f = this.live[i];
      const t = (now - f.t0) / f.o.dur;
      if (t < 0) continue;
      if (t >= 1) {
        this.kill(f);
        this.live.splice(i, 1);
        continue;
      }
      this.place(f, t);
    }
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      const t = (now - f.t0) / f.ms;
      if (t >= 1) {
        this.flights.splice(i, 1);
        this.kill({ img: f.img } as Fx);
        f.hit?.();
        continue;
      }
      const p = this.flyTo(f, t);
      if (f.trail >= 0 && this.parts.length < MAX_PARTS && ((now / 16) | 0) % 2 === 0) {
        this.parts.push({ x: p.x, y: p.y, vx: 0, vy: 0, t0: now, life: f.trailLife, color: f.trail, size: 2, g: 0 });
      }
    }
    const og = this.og;
    og.clear();
    this.outlines = this.outlines.filter((o) => now - o.t0 < o.dur);
    for (const o of this.outlines) {
      const k = 1 - (now - o.t0) / o.dur;
      if (!prefs.reduceFx) {
        og.fillStyle(o.color, 0.14 * k * o.a);
        og.fillCircle(o.x, o.y, o.r);
      }
      og.lineStyle(2, o.color, Math.min(1, 0.95 * o.a * (0.35 + 0.65 * k)));
      og.strokeCircle(o.x, o.y, o.r);
    }
    const g = this.pg;
    g.clear();
    this.parts = this.parts.filter((p) => now - p.t0 < p.life);
    for (const p of this.parts) {
      const dt = (now - p.t0) / 1000;
      const k = 1 - (now - p.t0) / p.life;
      g.fillStyle(p.color, k);
      g.fillRect(Math.round(p.x + p.vx * dt), Math.round(p.y + p.vy * dt + 0.5 * p.g * dt * dt), p.size, p.size);
    }
  }

  get count() {
    return this.live.length + this.parts.length + this.flights.length + this.outlines.length + this.sheets.length;
  }

  private place(f: Fx, t: number) {
    const o = f.o;
    const e = o.ease(t);
    const s = o.s0 + (o.s1 - o.s0) * e;
    const el = (t * o.dur) / 1000;
    f.img
      .setPosition(Math.round(f.x + o.vx * el), Math.round(f.y + o.vy * el))
      .setScale(s * o.sx, s)
      .setRotation(o.rot + o.spin * el)
      .setAlpha(o.a0 + (o.a1 - o.a0) * e);
  }

  private kill(f: Fx) {
    f.img.setVisible(false);
    this.free.push(f.img);
  }
}
