// Skill / attack effects: AI-made pixel effect sprites (art/vfx, luminance-keyed, additive) animated in code
// (scale / rotate / fade / move) plus pixel particles. Client-only, driven by sim events.
// Pooled: at most MAX_FX sprites and MAX_PARTS particles (the oldest are dropped).

import Phaser from 'phaser';
import { prefs } from './prefs';
import { screenFxOn } from './screenfx';

const URLS = import.meta.glob('../../art/vfx/atlas.{webp,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const url = (ext: string) => Object.entries(URLS).find(([p]) => p.endsWith(ext))?.[1];
export const VFX = 'vfx';
const MAX_FX = 160;
const MAX_FLIGHTS = 90; // arrows in the air (the oldest lands at once)
const MAX_PARTS = 700;
const DEPTH = 32;
export const LINGER_DEPTH = 4; // lingering zones (clouds, fires, mines): on the ground, under the units and enemies
const MAX_OUTLINES = 12;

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

  constructor(private scene: Phaser.Scene) {
    this.pg = scene.add.graphics().setDepth(DEPTH + 1).setBlendMode(Phaser.BlendModes.ADD);
    this.og = scene.add.graphics().setDepth(LINGER_DEPTH + 1);
  }

  static preload(scene: Phaser.Scene) {
    const img = url('.webp');
    const json = url('.json');
    if (img && json) scene.load.atlas(VFX, img, json);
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
    n = prefs.reduceFx ? Math.ceil(n / 2) : n;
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
    n = prefs.reduceFx ? Math.ceil(n / 2) : n;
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
    const steps = prefs.reduceFx ? 2 : 4;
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
    const f: Flight = { img, ax, ay, bx, by, t0: this.scene.time.now, ms, arc, trail, trailLife: prefs.reduceFx ? 70 : 150, hit };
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
    return this.live.length + this.parts.length + this.flights.length + this.outlines.length;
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
