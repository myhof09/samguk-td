// 증강 개인 phase 2: each archer general's own arrow look - its trail (over the shared arrow sprite), its hit and its
// crit - and a late-game spectacle that grows by SIZE and additive GLOW, never by object count.
//   trail: code-drawn, additive, from 4 baked textures (streak / glow / spark / puff), pooled images, MAX_TRAILS live;
//   hit / crit: pixelfx sheets rendered grey (art/fx-pixelfx/aug-hit, aug-crit: `npm run fx:render impacts/hit-spark |
//     crit-hit --opts {palette: greys}`), tinted per general; the late crit shockwave: an sa-fx recipe
//     (art/fx-aug/aug-shock.safx.json, Sprite Aligner `tools/cli.mjs fx`), grey too.
//   spectacle: `lvl` 0..1 from the general's shots a second (an average): trails and hits drawn wider / bigger /
//     brighter, fewer of them kept (1 shot in k), one pulsing aura at the general, at most one soft full-view flash a
//     second on a crit (none with 이펙트 줄이기 / 화면 번쩍임 줄이기).
// Hooked in scene.ts with two lines (shot, dmg); draws itself on the scene's update. localStorage augGenFx=off: off.
import Phaser from 'phaser';
import { unitPos, type SimEvent, type SimState } from '../sim';
import { bake } from './stamps';
import { prefs } from './prefs';
import { screenFxOn } from './screenfx';
import hitPng from '../../art/fx-pixelfx/aug-hit/aug-hit.png?url';
import hitJson from '../../art/fx-pixelfx/aug-hit/aug-hit.json';
import critPng from '../../art/fx-pixelfx/aug-crit/aug-crit.png?url';
import critJson from '../../art/fx-pixelfx/aug-crit/aug-crit.json';
import shockPng from '../../art/fx-aug/aug-shock/aug-shock.png?url';

type Shot = Extract<SimEvent, { e: 'shot' }>;
type Dmg = Extract<SimEvent, { e: 'dmg' }>;

/** How a general's arrow travels. */
type Trail =
  | 'heavy' // a thick hot iron streak, a wide dim halo, sparks shed
  | 'needle' // long and thin, speed lines beside it
  | 'twin' // two parallel streaks
  | 'wave' // the head weaves like a wave crest
  | 'dart' // a short white-hot dart, a hair-thin long wake
  | 'dash' // a dashed line (a repeating mechanism)
  | 'comet' // a big head, a short fat tail
  | 'flare' // a burning streak shedding embers
  | 'rocket' // a sputtering rocket: sparks and smoke puffs
  | 'gun' // an instant tracer, a muzzle flash and smoke
  | 'frost'; // a pale streak shedding glittering motes

export interface GenStyle {
  trail: Trail;
  col: number; // the trail / tint
  core: number; // the head (and the crit's core)
  w: number; // trail width (px)
  len: number; // trail length (share of the flight)
  head: number; // head glow radius (px)
  hit: number; // hit sheet scale
  dice?: boolean; // a random hue a shot (아케치 미쓰히데)
  dark?: boolean; // dark smoke (normal blend) with the shots
}

/** The 20 generals of AUG_GENERALS (config/augment.ts). */
export const GEN_STYLE: Record<string, GenStyle> = {
  황충: { trail: 'heavy', col: 0xff9a2e, core: 0xfff2c0, w: 6, len: 0.55, head: 9, hit: 1.25 }, // heavy iron longbow
  하후연: { trail: 'needle', col: 0x6fc4ff, core: 0xeaf8ff, w: 2, len: 0.95, head: 4, hit: 0.75 }, // swift raider
  태사자: { trail: 'twin', col: 0xb07cff, core: 0xf2e6ff, w: 2.5, len: 0.6, head: 5, hit: 0.95 },
  엄안: { trail: 'comet', col: 0xd2a06a, core: 0xfff0d8, w: 4, len: 0.35, head: 8, hit: 1.05 }, // old stone-wall defender
  손상향: { trail: 'twin', col: 0xff78b4, core: 0xfff0f6, w: 2, len: 0.7, head: 5, hit: 0.9 }, // the bow princess
  장임: { trail: 'needle', col: 0x46d46a, core: 0xe8ffe8, w: 1.5, len: 0.8, head: 4, hit: 0.85 }, // ambush at 낙봉파
  황조: { trail: 'wave', col: 0x36d0c0, core: 0xe0fffa, w: 3, len: 0.6, head: 5, hit: 0.9 }, // the river fleet
  김시민: { trail: 'dart', col: 0x7fffd0, core: 0xffffff, w: 2, len: 0.9, head: 4, hit: 0.8 }, // 편전 (애기살) at 진주성
  이억기: { trail: 'wave', col: 0x3368ff, core: 0xd8e6ff, w: 3.5, len: 0.75, head: 6, hit: 1 }, // the Joseon navy
  변이중: { trail: 'rocket', col: 0xff6a1a, core: 0xfff0a0, w: 3, len: 0.5, head: 6, hit: 1, dark: true }, // 화차 / 신기전
  '사이카 마고이치': { trail: 'gun', col: 0xffe04a, core: 0xffffff, w: 2.5, len: 1, head: 5, hit: 1.05, dark: true }, // the matchlock gunner
  황월영: { trail: 'dash', col: 0x5ee6ff, core: 0xeaffff, w: 2.5, len: 0.8, head: 4, hit: 0.9 }, // the inventor's repeater
  '아케치 미쓰히데': { trail: 'flare', col: 0xc04078, core: 0xffd8e8, w: 3, len: 0.6, head: 5, hit: 0.95, dice: true }, // the gambler of 혼노지
  손책: { trail: 'comet', col: 0xff4636, core: 0xffe0a0, w: 5, len: 0.4, head: 9, hit: 1.15 }, // the little conqueror
  손권: { trail: 'twin', col: 0xffc850, core: 0xffffff, w: 3, len: 0.55, head: 6, hit: 1 }, // royal gold
  이성계: { trail: 'heavy', col: 0xff2a5a, core: 0xffffff, w: 4.5, len: 0.8, head: 7, hit: 1.1 }, // 대우전, the founder's great arrow
  주유: { trail: 'flare', col: 0xff5a14, core: 0xffe070, w: 4, len: 0.6, head: 7, hit: 1.05 }, // 적벽's fire
  이순신: { trail: 'comet', col: 0x4cb0ff, core: 0xfff2a0, w: 4, len: 0.45, head: 8, hit: 1.05 }, // the admiral (blue sea, gold core)
  '오다 노부나가': { trail: 'flare', col: 0xff1838, core: 0xffc0c0, w: 4, len: 0.6, head: 6, hit: 1.1, dark: true }, // the demon king
  육항: { trail: 'frost', col: 0x9ab4e0, core: 0xffffff, w: 3, len: 0.6, head: 5, hit: 0.9 }, // cold steel of 서릉
};
const DEFAULT = GEN_STYLE['황충'];
const DICE = [0xff4a4a, 0xffb02e, 0xffe94a, 0x4adf7a, 0x4aa8ff, 0xc060ff];

const MAX_TRAILS = 26; // live trails (the shots past it: 1 in k kept, drawn bigger)
const MAX_PARTS = 90;
const MAX_HITS = 24; // live hit / crit sheets
const FADE = 140; // ms a trail lingers after its head lands
const FLASH_GAP = 1100; // ms between two full-view flashes (the rule: at most ~1 a second)

interface TrailItem {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  born: number;
  ms: number;
  st: GenStyle;
  col: number;
  k: number; // size factor (the spectacle)
  ph: number; // a random phase (the wave)
  shed: number; // particles shed so far
}
interface Part {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  r: number;
  col: number;
  tex: string;
  smoke: boolean;
}
interface HitItem {
  img: Phaser.GameObjects.Image;
  tex: string;
  names: (string | number)[];
  dur: number; // ms a frame
  born: number;
}

const off = () => {
  try {
    return localStorage.getItem('augGenFx') === 'off';
  } catch {
    return false;
  }
};

export const styleOf = (gen: string | undefined) => GEN_STYLE[gen ?? ''] ?? DEFAULT;

export class AugGenFx {
  private trails: TrailItem[] = [];
  private parts: Part[] = [];
  private hits: HitItem[] = [];
  private pool: Phaser.GameObjects.Image[] = []; // trails, heads, particles (additive)
  private smokePool: Phaser.GameObjects.Image[] = []; // smoke (normal blend)
  private hitPool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  private usedSmoke = 0;
  private aura: Phaser.GameObjects.Image;
  private flashRect: Phaser.GameObjects.Rectangle;
  private flashAt = -1e9;
  private rate = 0; // shots a second (smoothed)
  private lastT = 0;
  private skip = 0;
  private gx = 0; // the general (screen px)
  private gy = 0;
  private hitBudget = 0;
  private hitT = 0;
  /** 0..1: how big the late-game spectacle is drawn (from the shot rate). */
  lvl = 0;
  readonly on = !off();

  constructor(private scene: Phaser.Scene, private px: (x: number) => number, private py: (y: number) => number, private sim: () => SimState) {
    // baked shapes (white; tinted per use): radius 16 px, drawn 4x finer by bake()
    bake(scene, 'agx_streak', 16, (g) => {
      // a bar across the texture: dim tail on the left, bright head on the right, soft top / bottom
      for (let i = 0; i < 32; i++) {
        const a = (i / 31) ** 1.6;
        g.fillStyle(0xffffff, a * 0.45).fillRect(-16 + i, -6, 1.05, 12);
        g.fillStyle(0xffffff, a * 0.85).fillRect(-16 + i, -3.5, 1.05, 7);
        g.fillStyle(0xffffff, a).fillRect(-16 + i, -1.5, 1.05, 3);
      }
    });
    bake(scene, 'agx_glow', 16, (g) => {
      for (let r = 16; r > 0; r -= 1) g.fillStyle(0xffffff, 0.08 + 0.16 * (1 - r / 16) ** 2).fillCircle(0, 0, r);
    });
    bake(scene, 'agx_spark', 4, (g) => g.fillStyle(0xffffff, 1).fillPoints([{ x: 0, y: -4 }, { x: 1.4, y: 0 }, { x: 0, y: 4 }, { x: -1.4, y: 0 }], true));
    bake(scene, 'agx_puff', 16, (g) => {
      for (let r = 15; r > 0; r -= 1.5) g.fillStyle(0xffffff, 0.09).fillCircle(0, 0, r);
    });
    if (!scene.textures.exists('agx_hit')) scene.load.atlas('agx_hit', hitPng, hitJson);
    if (!scene.textures.exists('agx_crit')) scene.load.atlas('agx_crit', critPng, critJson);
    if (!scene.textures.exists('agx_shock')) scene.load.spritesheet('agx_shock', shockPng, { frameWidth: 96, frameHeight: 96 });
    if (!scene.load.isLoading()) scene.load.start();
    this.aura = scene.add.image(0, 0, 'agx_glow').setDepth(8).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.flashRect = scene.add.rectangle(0, 0, 10, 10, 0xffffff, 1).setDepth(960).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    if (import.meta.env.DEV) (window as unknown as { __genfx: unknown }).__genfx = this; // (screenshots / checks)
    scene.events.on('update', this.draw, this);
    scene.events.once('shutdown', () => scene.events.off('update', this.draw, this));
  }

  /** A shot or a hit of the 증강 개인 general (the scene calls it for every 'shot' / 'dmg' event of this mode). */
  ev(e: SimEvent, flight = 0) {
    if (!this.on) return;
    if (e.e === 'shot') this.shot(e, flight);
    else if (e.e === 'dmg' && e.by.startsWith('g:')) this.hit(e);
  }

  private shot(e: Shot, flight: number) {
    const now = this.scene.time.now;
    // the shot rate (an average over ~1.5 s; every arrow of the general and its summons) -> the spectacle level:
    // ~2 shots a second 0, ~30 (round ~10) 0.45, ~250 (round 40) 0.8, ~700 1
    const dt = Math.max(1, now - this.lastT);
    this.lastT = now;
    this.rate = this.rate * Math.exp(-dt / 1500) + 1000 / 1500;
    this.lvl = Math.max(0, Math.min(1, Math.log2(Math.max(1, this.rate / 2)) / 8.5));
    // past MAX_TRAILS a shot is folded into the next one kept: the kept one is drawn bigger instead
    const life = (flight || 200) + FADE;
    const want = (this.rate * life) / 1000;
    const k = Math.max(1, Math.ceil(want / (prefs.reduceFx ? MAX_TRAILS / 2 : MAX_TRAILS)));
    if (++this.skip < k) return;
    this.skip = 0;
    if (this.trails.length >= MAX_TRAILS) this.trails.shift();
    const st = styleOf(this.sim().ag?.gen);
    const col = st.dice ? DICE[(Math.random() * 6) | 0] : st.col;
    const ms = st.trail === 'gun' ? Math.min(90, flight || 90) : flight || 200;
    const x0 = this.px(e.x0);
    const y0 = this.py(e.y0) - 6;
    this.trails.push({ x0, y0, x1: this.px(e.x1), y1: this.py(e.y1), born: now, ms, st, col, k: Math.min(2.4, (1 + 0.9 * this.lvl) * Math.min(1.4, Math.sqrt(k))), ph: Math.random() * 6.28, shed: 0 });
    if (st.trail === 'gun' && !prefs.reduceFx) {
      // the muzzle: a flash and a puff of smoke at the general
      const a = Math.atan2(this.py(e.y1) - y0, this.px(e.x1) - x0);
      this.part(x0 + Math.cos(a) * 10, y0 + Math.sin(a) * 10, 0, 0, 90, 9 * (1 + this.lvl), 0xfff4b0, 'agx_glow', false);
      this.part(x0 + Math.cos(a) * 12, y0 - 2 + Math.sin(a) * 12, Math.cos(a) * 0.02, -0.02, 600, 7, 0x8a8a8a, 'agx_puff', true);
    }
  }

  private hit(e: Dmg) {
    const now = this.scene.time.now;
    // a budget of hit sheets: ~14 a second refilled (crits first); the rest show only their number
    this.hitBudget = Math.min(6, this.hitBudget + ((now - this.hitT) / 1000) * (prefs.reduceFx ? 6 : 14));
    this.hitT = now;
    if (this.hitBudget < 1 || this.hits.length >= MAX_HITS) return;
    if (!e.crit && this.hitBudget < 2 && Math.random() < 0.6) return;
    this.hitBudget--;
    const st = styleOf(e.by.slice(2));
    const col = st.dice ? DICE[(Math.random() * 6) | 0] : st.col;
    const x = this.px(e.x);
    const y = this.py(e.y) - 10;
    const big = 1 + 0.6 * this.lvl;
    if (!e.crit) {
      // (normal blend, tinted: reads in the general's colour on the bright road; additive washed out to white)
      this.sheet('agx_hit', 'hit-spark', 16, 26, x, y, 0.55 * st.hit * big, col, Math.random() * 6.28, 44 / 136, 64 / 80, true);
      return;
    }
    // (crits on one crowd: one sheet per spot - stacked additive sheets blow out to white)
    for (const h of this.hits) if (h.tex !== 'agx_hit' && now - h.born < 160 && Math.abs(h.img.x - x) + Math.abs(h.img.y - y) < 40) return;
    this.sheet('agx_crit', 'crit-hit', 20, 24, x, y, 0.8 * st.hit * big, col, 0, 84 / 216, 106 / 136, true);
    this.sheet('agx_crit', 'crit-hit', 20, 24, x, y, 0.8 * st.hit * big, col, 0, 84 / 216, 106 / 136);
    if (this.lvl > 0.35) this.sheet('agx_shock', '', 12, 34, x, y + 6, 0.7 * big * st.hit, col, 0, 0.5, 0.5);
    if (!prefs.reduceFx && screenFxOn() && this.lvl > 0.55 && now - this.flashAt > FLASH_GAP) {
      this.flashAt = now;
      const v = this.scene.cameras.main.worldView;
      this.flashRect.setPosition(v.centerX, v.centerY).setSize(v.width + 4, v.height + 4).setOrigin(0.5).setFillStyle(col, 1).setAlpha(0.13 * this.lvl).setVisible(true);
    }
  }

  /** A hit / crit sheet (frames `${prefix} i`, or 0..n-1 for a plain spritesheet) played once, tinted. */
  private sheet(tex: string, prefix: string, n: number, dur: number, x: number, y: number, scale: number, col: number, rot: number, ox: number, oy: number, normal = false) {
    if (!this.scene.textures.exists(tex)) return;
    const names = prefix ? Array.from({ length: n }, (_, i) => `${prefix} ${i}`) : Array.from({ length: n }, (_, i) => i);
    const img = (this.hitPool.pop() ?? this.scene.add.image(0, 0, tex, names[0]).setDepth(906)).setTexture(tex, names[0]).setBlendMode(normal ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
    img.setPosition(x, y).setScale(scale).setRotation(rot).setOrigin(ox, oy).setTint(col).setAlpha(1).setVisible(true);
    this.hits.push({ img, tex, names, dur, born: this.scene.time.now });
  }

  private part(x: number, y: number, vx: number, vy: number, life: number, r: number, col: number, tex: string, smoke: boolean) {
    if (this.parts.length >= MAX_PARTS) this.parts.shift();
    this.parts.push({ x, y, vx, vy, born: this.scene.time.now, life, r, col, tex, smoke });
  }

  private img(tex: string, smoke = false): Phaser.GameObjects.Image {
    const pool = smoke ? this.smokePool : this.pool;
    const i = smoke ? this.usedSmoke++ : this.used++;
    let im = pool[i];
    if (!im) {
      im = this.scene.add.image(0, 0, tex).setDepth(smoke ? 904 : 905);
      if (!smoke) im.setBlendMode(Phaser.BlendModes.ADD);
      pool.push(im);
    } else if (im.texture.key !== tex) im.setTexture(tex);
    return im.setVisible(true).setRotation(0).setOrigin(0.5);
  }

  /** A streak from (ax, ay) to its head (bx, by), w px wide. */
  private streak(ax: number, ay: number, bx: number, by: number, w: number, col: number, a: number, under = false) {
    const L = Math.hypot(bx - ax, by - ay);
    if (L < 1 || a <= 0.01) return;
    // under: the same streak in normal blend first (additive colour alone turns white on the bright road / walls)
    if (under) this.img('agx_streak', true).setOrigin(1, 0.5).setPosition(bx, by).setRotation(Math.atan2(by - ay, bx - ax)).setScale(L / 128, (w * 1.3) / 28).setTint(col).setAlpha(Math.min(1, a) * 0.6);
    this.img('agx_streak')
      .setOrigin(1, 0.5)
      .setPosition(bx, by)
      .setRotation(Math.atan2(by - ay, bx - ax))
      .setScale(L / 128, w / 28) // (the texture: 128 px across; its middle band, 28 px tall, is drawn w px wide)
      .setTint(col)
      .setAlpha(Math.min(1, a));
  }

  private glow(x: number, y: number, r: number, col: number, a: number) {
    if (a <= 0.01) return;
    this.img('agx_glow').setPosition(x, y).setScale(r / 64).setTint(col).setAlpha(Math.min(1, a));
  }

  draw() {
    const now = this.scene.time.now;
    this.used = 0;
    this.usedSmoke = 0;
    const reduce = prefs.reduceFx;
    // ---- trails
    let n = 0;
    for (const t of this.trails) {
      const age = now - t.born;
      if (age > t.ms + FADE) continue;
      this.trails[n++] = t;
      this.drawTrail(t, age, reduce);
    }
    this.trails.length = n;
    // ---- particles (embers, sparks, smoke)
    n = 0;
    for (const p of this.parts) {
      const age = now - p.born;
      if (age > p.life) continue;
      this.parts[n++] = p;
      const u = age / p.life;
      const x = p.x + p.vx * age;
      const y = p.y + p.vy * age;
      if (p.smoke) this.img(p.tex, true).setPosition(x, y).setScale((p.r * (1 + u)) / 64).setTint(p.col).setAlpha(0.55 * (1 - u));
      else this.img(p.tex).setPosition(x, y).setScale((p.r * (1 - 0.5 * u)) / (p.tex === 'agx_spark' ? 16 : 64)).setTint(p.col).setAlpha(1 - u);
    }
    this.parts.length = n;
    for (let i = this.used; i < this.pool.length && this.pool[i].visible; i++) this.pool[i].setVisible(false);
    for (let i = this.usedSmoke; i < this.smokePool.length && this.smokePool[i].visible; i++) this.smokePool[i].setVisible(false);
    // ---- hit / crit sheets
    n = 0;
    for (const h of this.hits) {
      const f = Math.floor((now - h.born) / h.dur);
      if (f >= h.names.length) {
        h.img.setVisible(false);
        this.hitPool.push(h.img);
        continue;
      }
      this.hits[n++] = h;
      h.img.setFrame(h.names[f]);
      if (f > h.names.length * 0.6) h.img.setAlpha((1 - (f - h.names.length * 0.6) / (h.names.length * 0.4)));
    }
    this.hits.length = n;
    // ---- the late-game aura at the general: one image, bigger and brighter with the level
    const s = this.sim();
    const st = styleOf(s.ag?.gen);
    const lvl = now - this.lastT < 1500 ? this.lvl : 0;
    const u = !reduce && lvl > 0.15 ? s.units.find((o) => o.id === s.ag?.unit) : undefined;
    if (u) {
      const g = unitPos(s, u);
      this.gx = this.px(g.x);
      this.gy = this.py(g.y);
      const pulse = 0.85 + 0.15 * Math.sin(now / 160);
      this.aura.setVisible(true).setPosition(this.gx, this.gy - 8).setScale(((18 + 46 * lvl) * pulse) / 64).setTint(st.col).setAlpha(0.25 + 0.4 * lvl);
    } else if (this.aura.visible) this.aura.setVisible(false);
    // ---- the full-view flash: 160 ms fade
    if (this.flashRect.visible) {
      const u = (now - this.flashAt) / 160;
      if (u >= 1) this.flashRect.setVisible(false);
      else this.flashRect.setAlpha(0.13 * this.lvl * (1 - u));
    }
  }

  private drawTrail(t: TrailItem, age: number, reduce: boolean) {
    const st = t.st;
    const p = Math.min(1, age / t.ms); // the head along the flight
    const fade = age > t.ms ? 1 - (age - t.ms) / FADE : 1;
    const dx = t.x1 - t.x0;
    const dy = t.y1 - t.y0;
    const L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L; // the normal
    const ny = dx / L;
    const k = t.k;
    const t0 = Math.max(0, p - st.len);
    const tail = age > t.ms ? t0 + (1 - t0) * (1 - fade) : t0; // (landed: the tail catches up with the head)
    let hx = t.x0 + dx * p;
    let hy = t.y0 + dy * p;
    const tx = t.x0 + dx * Math.min(p, tail);
    const ty = t.y0 + dy * Math.min(p, tail);
    const w = st.w * k * 1.6;
    const a = fade;
    switch (st.trail) {
      case 'heavy':
        this.streak(tx, ty, hx, hy, w * 2.6, st.col, a * 0.35); // the wide hot halo
        this.streak(tx, ty, hx, hy, w, st.col, a, true);
        this.streak(t.x0 + dx * Math.max(tail, p - 0.15), t.y0 + dy * Math.max(tail, p - 0.15), hx, hy, w * 0.45, st.core, a);
        if (!reduce && p < 1 && t.shed < 3 && p > (t.shed + 1) * 0.25) {
          t.shed++;
          this.part(hx, hy, (Math.random() - 0.5) * 0.06, -0.03 - Math.random() * 0.03, 380, 6 * Math.sqrt(k), st.col, 'agx_spark', false);
        }
        break;
      case 'needle':
        this.streak(tx, ty, hx, hy, w, t.col, a, true);
        if (!reduce)
          for (const s of [-1, 1]) {
            const o = 4 * k * s;
            const q = Math.max(tail, p - st.len * 0.5);
            this.streak(t.x0 + dx * q + nx * o, t.y0 + dy * q + ny * o, hx - dx * 0.04 + nx * o, hy - dy * 0.04 + ny * o, w * 0.6, t.col, a * 0.45);
          }
        break;
      case 'twin':
        for (const s of [-1, 1]) {
          const o = 4 * k * s;
          this.streak(tx + nx * o, ty + ny * o, hx + nx * o, hy + ny * o, w, t.col, a, true);
        }
        break;
      case 'wave': {
        const o = Math.sin(p * 14 + t.ph) * 7 * k * (1 - p * 0.5);
        this.streak(tx, ty, hx, hy, w * 0.6, t.col, a * 0.55);
        hx += nx * o;
        hy += ny * o;
        const bq = Math.max(tail, p - 0.12);
        const bo = Math.sin(bq * 14 + t.ph) * 7 * k * (1 - bq * 0.5);
        this.streak(t.x0 + dx * bq + nx * bo, t.y0 + dy * bq + ny * bo, hx, hy, w, t.col, a, true);
        break;
      }
      case 'dart':
        this.streak(tx, ty, hx, hy, w * 0.45, t.col, a * 0.6, true);
        this.streak(t.x0 + dx * Math.max(0, p - 0.12), t.y0 + dy * Math.max(0, p - 0.12), hx, hy, w * 1.3, st.core, a);
        break;
      case 'dash':
        for (let i = 0; i < 4; i++) {
          const q1 = p - i * (st.len / 4);
          const q0 = q1 - st.len / 8;
          if (q1 <= tail || q0 < 0) break;
          this.streak(t.x0 + dx * q0, t.y0 + dy * q0, t.x0 + dx * q1, t.y0 + dy * q1, w, t.col, a * (1 - i * 0.2), true);
        }
        break;
      case 'comet':
        this.streak(tx, ty, hx, hy, w * 1.5, t.col, a, true);
        this.glow(hx, hy, st.head * 2.4 * k, t.col, a * 0.8);
        break;
      case 'flare':
      case 'rocket':
      case 'frost': {
        this.streak(tx, ty, hx, hy, w, t.col, a, true);
        if (st.trail === 'flare') this.streak(tx, ty, hx, hy, w * 2.2, t.col, a * 0.25);
        if (!reduce && p < 1 && t.shed < 4 && p > (t.shed + 1) * 0.2) {
          t.shed++;
          const r = Math.random;
          if (st.trail === 'frost') this.part(hx + (r() - 0.5) * 8, hy + (r() - 0.5) * 8, 0, 0.006, 520, 6 * Math.sqrt(k), 0xffffff, 'agx_spark', false);
          else this.part(hx, hy, (r() - 0.5) * 0.05, -0.05 - r() * 0.04, 420, 8 * Math.sqrt(k), t.col, 'agx_spark', false);
          if (st.dark || st.trail === 'rocket') this.part(hx, hy, 0, -0.015, 600, 9 * Math.sqrt(k), st.trail === 'rocket' ? 0x707070 : 0x2a1418, 'agx_puff', true);
        }
        break;
      }
      case 'gun':
        this.streak(tx, ty, hx, hy, w, t.col, a, true);
        break;
    }
    // a hot core along the front of every trail (additive colour alone washes out on the bright road), then the head
    if (st.trail !== 'dash' && st.trail !== 'twin') {
      const q = Math.max(tail, p - st.len * 0.2);
      this.streak(t.x0 + dx * q, t.y0 + dy * q, hx, hy, Math.max(1.2, w * 0.25), st.core, a);
    }
    if (p < 1) this.glow(hx, hy, st.head * k * 1.1, st.core, 0.9);
  }
}
