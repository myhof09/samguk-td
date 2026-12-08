// 증강 개인 phase 2: each archer general's own arrow look - and not by colour alone: every one of the 20 has its own
// head shape, path (straight / weave / spiral / lob / skip / curve / fan / braid / zigzag / ambush / tracer...), tail,
// wake particles and impact shape, so they read apart at phone size - and a late-game spectacle that grows by SIZE and
// additive GLOW, never by object count.
//   arrows: code-drawn from small baked shapes (heads, streak, glow, ring, gear, shard, spark, puff), pooled images;
//     each trail an additive copy over a normal-blend colour copy (additive alone turns white on the bright road);
//   hit / crit: pixelfx sheets rendered grey (art/fx-pixelfx/aug-hit, aug-crit: `npm run fx:render impacts/hit-spark |
//     crit-hit --opts {palette: greys}`), tinted per general; the late crit shockwave: an sa-fx recipe
//     (art/fx-aug/aug-shock.safx.json, Sprite Aligner `tools/cli.mjs fx`), grey too; plus the general's impact shape;
//   spectacle: `lvl` 0..1 from the general's shots a second (an average): trails and hits drawn wider / bigger /
//     brighter, fewer of them kept (1 shot in k), one pulsing aura at the general, at most one soft full-view flash a
//     second on a crit (none with 이펙트 줄이기 / 화면 번쩍임 줄이기). 이펙트 줄이기: no wake, no aura, no flash, half the trails.
// Hooked in scene.ts with two lines (shot, dmg); draws itself on the scene's update. localStorage augGenFx=off: off.
import Phaser from 'phaser';
import { GEOVS, unitPos, type SimEvent, type SimState } from '../sim';
import { AUG_CARD } from '../sim/aug';
import { BIG } from '../sim/aug/big';
import { bake } from './stamps';
import { prefs } from './prefs';
import { augQ } from './aug-quality';
import { screenFxOn } from './screenfx';
import hitPng from '../../art/fx-pixelfx/aug-hit/aug-hit.png?url';
import hitJson from '../../art/fx-pixelfx/aug-hit/aug-hit.json';
import critPng from '../../art/fx-pixelfx/aug-crit/aug-crit.png?url';
import critJson from '../../art/fx-pixelfx/aug-crit/aug-crit.json';
import shockPng from '../../art/fx-aug/aug-shock/aug-shock.png?url';

type Shot = Extract<SimEvent, { e: 'shot' }>;
type Dmg = Extract<SimEvent, { e: 'dmg' }>;

/** The head's silhouette (a baked shape, pointing along the flight). */
type Head = 'arrow' | 'broad' | 'needle' | 'kite' | 'shard' | 'flame' | 'bullet' | 'crescent' | 'gear' | 'orb' | 'star' | 'rock' | 'none';
/** The path from the general to the target. */
type Motion =
  | 'straight'
  | 'fast' // straight, flies in 70% of the time
  | 'accel' // starts slow, rushes in
  | 'weave' // a gentle S, 2 waves
  | 'spiral' // a tight corkscrew (the head swells and shrinks with it)
  | 'braid' // two heads crossing each other (ribbons)
  | 'fan' // three heads: one straight, two bowing out and meeting at the target
  | 'lob' // a high arc, like a thrown stone
  | 'skip' // skips over the ground like a stone on water (3 hops)
  | 'curve' // one wide swing to the side
  | 'zigzag' // random sharp kinks
  | 'wobble' // a sputtering rocket's shake
  | 'ambush' // unseen for the first third, then appears
  | 'tracer' // near instant
  | 'double'; // two quick darts
/** What the head leaves behind it (drawn along the path). */
type Tail = 'thick' | 'streak' | 'ribbon' | 'speed' | 'beads' | 'dashes' | 'hair' | 'none';
/** Particles shed during the flight. */
type Wake = 'sparks' | 'petals' | 'leaves' | 'bubbles' | 'smoke' | 'flame' | 'ripple' | 'shards' | 'twinkle' | 'splash' | 'darksmoke' | 'none';
/** The extra shape at the hit (over the tinted hit / crit sheet). */
type Impact = 'burst' | 'cross' | 'ring' | 'splash' | 'embers' | 'shatter' | 'pierce' | 'crosshair' | 'dust' | 'gear' | 'star' | 'petals' | 'blast' | 'dark';

export interface GenStyle {
  head: Head;
  motion: Motion;
  tail: Tail;
  wake: Wake;
  impact: Impact;
  col: number; // the trail / tint
  core: number; // the head (and the crit's core)
  w: number; // trail width (px)
  len: number; // tail length (share of the flight)
  size: number; // head size (px, half length)
  hit: number; // hit sheet scale
  dice?: boolean; // a random hue a shot (아케치 미쓰히데)
  fletch?: number; // a fletching of its own colour over a steel head (이성계)
}

const S = (head: Head, motion: Motion, tail: Tail, wake: Wake, impact: Impact, col: number, core: number, w: number, len: number, size: number, hit: number, dice?: boolean): GenStyle => ({ head, motion, tail, wake, impact, col, core, w, len, size, hit, dice });

/** The generals of AUG_GENERALS (config/augment.ts): no two alike in head, path, tail, wake and impact. */
export const GEN_STYLE: Record<string, GenStyle> = {
  황충: S('broad', 'straight', 'thick', 'sparks', 'burst', 0xffb22e, 0xfff4c8, 6, 0.55, 12, 1.25), // heavy golden iron arrow, spark burst
  하후연: S('needle', 'fast', 'speed', 'none', 'cross', 0x6fc4ff, 0xeaf8ff, 2, 0.9, 9, 0.75), // the raider: speed lines
  태사자: S('kite', 'fan', 'streak', 'none', 'cross', 0xb07cff, 0xf2e6ff, 2.5, 0.45, 8, 0.95), // three arrows that meet (twin halberds)
  엄안: S('rock', 'lob', 'none', 'none', 'dust', 0x8a7458, 0xc2b296, 3, 0.6, 10, 1.05), // an old wall-defender's lobbed stone: solid, spinning (dust on impact only)
  손상향: S('arrow', 'braid', 'ribbon', 'petals', 'petals', 0xff78b4, 0xfff0f6, 2.5, 0.7, 8, 0.9), // twin ribbons, petals
  장임: S('crescent', 'ambush', 'dashes', 'leaves', 'cross', 0x46d46a, 0xe8ffe8, 2.5, 0.5, 8, 0.85), // the ambush at 낙봉파
  황조: S('orb', 'weave', 'ribbon', 'bubbles', 'splash', 0x36d0c0, 0xe0fffa, 3, 0.6, 6, 0.9), // the river fleet: bubbles
  김시민: S('needle', 'double', 'hair', 'none', 'star', 0x7fffd0, 0xffffff, 2, 0.95, 7, 0.8), // 편전: two quick darts
  이억기: S('arrow', 'skip', 'ribbon', 'splash', 'splash', 0x3368ff, 0xd8e6ff, 3, 0.6, 8, 1), // skips over the sea
  변이중: S('bullet', 'wobble', 'streak', 'smoke', 'blast', 0xff6a1a, 0xfff0a0, 3, 0.45, 7, 1), // 신기전 rocket
  '사이카 마고이치': S('none', 'tracer', 'hair', 'none', 'crosshair', 0xffe04a, 0xffffff, 2, 1, 0, 1.05), // the sniper's thin tracer, crosshair
  황월영: S('gear', 'spiral', 'dashes', 'none', 'gear', 0x5ee6ff, 0xeaffff, 2.5, 0.6, 7, 0.9), // the inventor's corkscrew gear
  '아케치 미쓰히데': S('star', 'zigzag', 'ribbon', 'twinkle', 'star', 0xc04078, 0xffd8e8, 2.5, 0.7, 7, 0.95, true), // the gambler: random kinks, random hue
  손책: S('orb', 'accel', 'thick', 'flame', 'blast', 0xff4636, 0xffe0a0, 5, 0.35, 11, 1.15), // the little conqueror's charging comet
  손권: S('arrow', 'curve', 'ribbon', 'twinkle', 'ring', 0xffc850, 0xffffff, 3, 0.65, 9, 1), // a royal swing, gold sparkles
  이성계: { ...S('broad', 'fast', 'hair', 'none', 'pierce', 0xd0142e, 0xe4eaf0, 2.5, 0.95, 17, 1.1), fletch: 0xd0142e }, // 대우전: a heavy white-steel great arrow, crimson fletching, a straight line through
  주유: S('flame', 'weave', 'streak', 'flame', 'embers', 0xff5a14, 0xffe070, 4, 0.5, 9, 1.05), // 적벽: a flame tail
  이순신: S('arrow', 'straight', 'streak', 'ripple', 'ring', 0x4cb0ff, 0xfff2a0, 3.5, 0.45, 10, 1.05), // water-ripple wake
  '오다 노부나가': S('none', 'tracer', 'hair', 'darksmoke', 'dark', 0xfff0b0, 0xffffff, 2.2, 1, 0, 1.1), // the musket: a yellow-white muzzle flash, a thin tracer, black smoke
  육항: S('shard', 'straight', 'streak', 'shards', 'shatter', 0x8fc4ff, 0xffffff, 3, 0.5, 10, 0.9), // ice shards
  // the Western legends (2026-12-08)
  '로빈 후드': S('arrow', 'weave', 'dashes', 'leaves', 'cross', 0x5fbf4a, 0xf0ffe0, 2.5, 0.55, 8, 0.9), // Sherwood: a green arrow, a fall of leaves
  '빌헬름 텔': S('needle', 'fast', 'streak', 'twinkle', 'burst', 0xff4040, 0xfff0e0, 2.5, 0.6, 8, 0.95), // the crossbow bolt (the apple's red)
  오디세우스: S('broad', 'straight', 'thick', 'ripple', 'pierce', 0xd8a040, 0xfff0c0, 5, 0.6, 11, 1.1), // through the twelve axe heads: a bronze line
  테우크로스: S('kite', 'fast', 'speed', 'none', 'ring', 0x6aa8e8, 0xeef6ff, 2, 0.85, 8, 0.85), // the quick shooter behind Ajax's shield
  파리스: S('arrow', 'curve', 'ribbon', 'petals', 'star', 0xb060e0, 0xf6e6ff, 2.5, 0.65, 8, 0.95), // the prince's swinging shot, Aphrodite's petals
  필록테테스: S('broad', 'lob', 'beads', 'bubbles', 'splash', 0x7ad040, 0xeaffd0, 3, 0.55, 10, 1), // the Hydra's poison: a sickly green arc
  아탈란테: S('needle', 'accel', 'speed', 'none', 'pierce', 0xe0c070, 0xfffbe8, 2, 0.8, 8, 0.85), // the runner: rushes in (the golden apple)
  펜테실레이아: S('crescent', 'straight', 'thick', 'sparks', 'blast', 0xd04040, 0xffe8d8, 4, 0.45, 10, 1.1), // the Amazon's crescent, a hard blow
  아라시: S('flame', 'fast', 'thick', 'sparks', 'burst', 0xffd060, 0xfffbe0, 5, 0.7, 12, 1.15), // the arrow that flew from dawn to noon: a sun streak
  에길: S('star', 'spiral', 'beads', 'twinkle', 'shatter', 0x8fd8ff, 0xf0fbff, 2.5, 0.6, 8, 0.95), // runes in the frost
};
const DEFAULT = GEN_STYLE['황충'];
const DICE = [0xff4a4a, 0xffb02e, 0xffe94a, 0x4adf7a, 0x4aa8ff, 0xc060ff];

const MAX_TRAILS = 22; // live trails (the shots past it: 1 in k kept, drawn bigger)
const MAX_PARTS = 120;
const MAX_HITS = 24; // live hit / crit sheets
const FADE = 140; // ms a trail lingers after its head lands
const FLASH_GAP = 1100; // ms between two full-view flashes (the rule: at most ~1 a second)
const SEG = 5; // polyline pieces of a curved tail
// depths: over the units / enemies (~20) and the shared effects (32 is vfx's), under the damage numbers (33-34) and the
// castle's HP bar (45) - those stay readable under a late-game pile of hits
const D_NORM = 31;
const D_ADD = 31.4;
const D_HIT = 31.8;
const SPOT = 1.4 * 48; // px: hits within it count as one spot (enemies piled at the castle)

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
  ph: number; // a random phase / seed
  shed: number; // wake particles shed so far
}
interface Part {
  x: number;
  y: number;
  vx: number; // px / ms
  vy: number;
  g: number; // gravity (px / ms²)
  born: number;
  life: number;
  r: number; // radius at birth
  r1: number; // radius at the end
  sy: number; // vertical squash (ripples)
  rot: number;
  vr: number; // rad / ms
  col: number;
  tex: string;
  normal: boolean; // normal blend (smoke, ripples), else additive
  a: number; // alpha at birth
}
interface HitItem {
  img: Phaser.GameObjects.Image;
  tex: string;
  names: (string | number)[];
  dur: number; // ms a frame
  born: number;
  a: number; // its alpha
}

const off = () => {
  try {
    return localStorage.getItem('augGenFx') === 'off';
  } catch {
    return false;
  }
};

/** ms a trail lingers after landing (a tracer's line hangs in the air longer: it flies in 80 ms). */
const fadeOf = (t: { st: GenStyle }) => (t.st.motion === 'tracer' ? 220 : FADE);

export const styleOf = (gen: string | undefined) => GEN_STYLE[gen ?? ''] ?? DEFAULT;

/** Heads per motion: lateral factors (fan: 3 arrows, braid: 2). */
const HEADS: Partial<Record<Motion, number[]>> = { fan: [-1, 0, 1], braid: [-1, 1] };
const ONE = [0];

const HEAD_TEX: Record<Exclude<Head, 'none' | 'orb' | 'rock'>, string> = {
  arrow: 'agx_h_arrow', broad: 'agx_h_broad', needle: 'agx_h_needle', kite: 'agx_h_kite', shard: 'agx_h_shard', flame: 'agx_h_flame',
  bullet: 'agx_h_bullet', crescent: 'agx_h_crescent', gear: 'agx_gear', star: 'agx_h_star',
};

export class AugGenFx {
  private trails: TrailItem[] = [];
  private parts: Part[] = [];
  private hits: HitItem[] = [];
  private pool: Phaser.GameObjects.Image[] = []; // additive
  private normPool: Phaser.GameObjects.Image[] = []; // normal blend (colour copies, smoke, ripples)
  private hitPool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  private usedNorm = 0;
  private aura: Phaser.GameObjects.Image;
  private flashRect: Phaser.GameObjects.Rectangle;
  private flashAt = -1e9;
  private rate = 0; // shots a second (smoothed)
  private lastT = 0;
  private skip = 0;
  private gx = 0; // the general (screen px)
  private gy = 0;
  private dirX = 1; // the last shot's direction (이성계's pierce)
  private dirY = 0;
  private hitBudget = 0;
  private muzzleAt = -1e9;
  private hitT = 0;
  private pt = { x: 0, y: 0 }; // (pos() result, reused)
  /** 0..1: how big the late-game spectacle is drawn (from the shot rate). */
  lvl = 0;
  readonly on = !off();

  constructor(private scene: Phaser.Scene, private px: (x: number) => number, private py: (y: number) => number, private sim: () => SimState) {
    // baked shapes (white; tinted per use): radius 16 px (heads point to +x), drawn 4x finer by bake()
    bake(scene, 'agx_streak', 16, (g) => {
      // a bar across the texture: dim tail on the left, bright head on the right, soft top / bottom
      for (let i = 0; i < 32; i++) {
        const a = (i / 31) ** 1.6;
        g.fillStyle(0xffffff, a * 0.45).fillRect(-16 + i, -6, 1.05, 12);
        g.fillStyle(0xffffff, a * 0.85).fillRect(-16 + i, -3.5, 1.05, 7);
        g.fillStyle(0xffffff, a).fillRect(-16 + i, -1.5, 1.05, 3);
      }
    });
    bake(scene, 'agx_bar', 16, (g) => {
      // the same bar, even along its length (the pieces of a bent tail join without gaps)
      g.fillStyle(0xffffff, 0.45).fillRect(-16, -6, 32, 12);
      g.fillStyle(0xffffff, 0.85).fillRect(-16, -3.5, 32, 7);
      g.fillStyle(0xffffff, 1).fillRect(-16, -1.5, 32, 3);
    });
    bake(scene, 'agx_glow', 16, (g) => {
      for (let r = 16; r > 0; r -= 1) g.fillStyle(0xffffff, 0.08 + 0.16 * (1 - r / 16) ** 2).fillCircle(0, 0, r);
    });
    bake(scene, 'agx_spark', 4, (g) => g.fillStyle(0xffffff, 1).fillPoints([{ x: 0, y: -4 }, { x: 1.4, y: 0 }, { x: 0, y: 4 }, { x: -1.4, y: 0 }], true));
    bake(scene, 'agx_puff', 16, (g) => {
      for (let r = 15; r > 0; r -= 1.5) g.fillStyle(0xffffff, 0.09).fillCircle(0, 0, r);
    });
    bake(scene, 'agx_ring', 16, (g) => g.lineStyle(2.5, 0xffffff, 1).strokeCircle(0, 0, 13));
    bake(scene, 'agx_gear', 16, (g) => {
      g.lineStyle(3, 0xffffff, 1).strokeCircle(0, 0, 9);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.fillStyle(0xffffff, 1).fillCircle(Math.cos(a) * 12, Math.sin(a) * 12, 2.4);
      }
      g.fillCircle(0, 0, 3);
    });
    const poly = (pts: number[]) => {
      const p: { x: number; y: number }[] = [];
      for (let i = 0; i < pts.length; i += 2) p.push({ x: pts[i], y: pts[i + 1] });
      return p;
    };
    bake(scene, 'agx_h_arrow', 16, (g) => {
      g.fillStyle(0xffffff, 1).fillRect(-16, -1.2, 22, 2.4); // shaft
      g.fillPoints(poly([4, -6, 16, 0, 4, 6, 7, 0]), true); // head
      g.fillPoints(poly([-16, 0, -12, -5, -9, -5, -12, 0, -9, 5, -12, 5]), true); // fletching
    });
    bake(scene, 'agx_h_broad', 16, (g) => {
      g.fillStyle(0xffffff, 1).fillRect(-16, -2, 20, 4);
      g.fillPoints(poly([0, -9, 16, 0, 0, 9, 4, 0]), true);
      g.fillPoints(poly([-16, 0, -11, -7, -6, -7, -10, 0, -6, 7, -11, 7]), true);
    });
    bake(scene, 'agx_h_needle', 16, (g) => g.fillStyle(0xffffff, 1).fillPoints(poly([-15, 0, 8, -2, 16, 0, 8, 2]), true));
    bake(scene, 'agx_h_kite', 16, (g) => g.fillStyle(0xffffff, 1).fillPoints(poly([-10, 0, 2, -7, 16, 0, 2, 7]), true));
    bake(scene, 'agx_h_shard', 16, (g) => g.fillStyle(0xffffff, 1).fillPoints(poly([-13, 0, -4, -6, 11, -3, 16, 0, 11, 3, -4, 6]), true));
    bake(scene, 'agx_h_flame', 16, (g) => {
      g.fillStyle(0xffffff, 1).fillCircle(8, 0, 6.5);
      g.fillPoints(poly([-16, 0, 6, -6.4, 6, 6.4]), true);
    });
    bake(scene, 'agx_h_bullet', 16, (g) => {
      g.fillStyle(0xffffff, 1).fillRect(-8, -4, 16, 8);
      g.fillCircle(8, 0, 4);
    });
    bake(scene, 'agx_h_crescent', 16, (g) => {
      g.lineStyle(4.5, 0xffffff, 1);
      g.beginPath();
      g.arc(-2, 0, 11, -1.25, 1.25, false);
      g.strokePath();
    });
    bake(scene, 'agx_h_rock', 16, (g) => g.fillStyle(0xffffff, 1).fillPoints(poly([-11, -6, -4, -12, 6, -11, 12, -4, 11, 6, 4, 12, -6, 11, -12, 3]), true));
    bake(scene, 'agx_h_fletch', 16, (g) => g.fillStyle(0xffffff, 1).fillPoints(poly([-16, 0, -11, -7, -5, -7, -9, 0, -5, 7, -11, 7]), true));
    bake(scene, 'agx_h_star', 16, (g) => g.fillStyle(0xffffff, 1).fillPoints(poly([0, -14, 3, -3, 14, 0, 3, 3, 0, 14, -3, 3, -14, 0, -3, -3]), true));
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
    if (e.e === 'augFx' && e.k === 'orbs') return void (this.orbN = Math.max(1, e.n ?? 3)); // (drawn every frame: drawOrbs)
    if (e.e === 'augFx' && e.k === 'orbHit') return this.orbHit(e);
    if (!this.on) return;
    if (e.e === 'shot') this.shot(e, flight);
    else if (e.e === 'dmg' && e.by.startsWith('g:')) this.hit(e);
  }

  // ---- 천선주 (the orbs block): n glowing orbs circling the castle, drawn every frame from the sim's orb zone (its
  // centre and radius) and the clock (the sim's angle: BIG.orbs.turn turns a second), a short trail behind each; a strike
  // (augFx orbHit, from the orb to the enemy) is a flash line. Tinted by the orb card's rarity.
  private orbN = 3;
  private orbTick = -1;
  private orbTickAt = 0;
  private orbTickMs = 50;
  private orbHit(e: { x: number; y: number; x1?: number; y1?: number }) {
    if (e.x1 === undefined || e.y1 === undefined) return;
    const now = this.scene.time.now;
    if (now - this.orbHitAt < (prefs.reduceFx ? 120 : 40)) return; // (a crowd at the castle: a few lines, not dozens)
    this.orbHitAt = now;
    const x0 = this.px(e.x), y0 = this.py(e.y), x1 = this.px(e.x1), y1 = this.py(e.y1) - 10;
    const col = this.orbCol();
    const L = Math.hypot(x1 - x0, y1 - y0);
    // (agx_bar: 128 px across = 2r at r/64 scale; sy thins it to a line)
    this.part((x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, 170, L / 2, L / 2, col, 'agx_bar', false, 1, Math.atan2(y1 - y0, x1 - x0), 0.1);
    this.part(x1, y1, 0, 0, 0, 200, 6, 16, 0xffffff, 'agx_glow', false, 0.9);
  }
  private orbHitAt = 0;
  private orbCol(): number {
    const ag = this.sim().ag;
    const r = ag?.cards.map((id) => AUG_CARD[id]).filter((c) => c?.b.some((b) => b.id === 'orbs')).map((c) => c.r);
    return r?.includes('prism') ? 0xffa6ee : r?.includes('gold') ? 0xffd479 : 0x8fd4ff;
  }
  /** 그림자 궁수 (shadow): its clone shoots from beside the general (sim: +0.6, -0.4 tiles) - drawn as a dark, translucent
   *  copy of the general's own sprite there, a violet glow under it (it had no figure: its arrows came from nowhere). */
  private drawShadow(now: number) {
    const s = this.sim();
    const ag = s.ag;
    if (!ag || !(ag.st.shadow > 0)) return;
    const src = (this.scene as unknown as { unitSprite?: Map<number, Phaser.GameObjects.Image> }).unitSprite?.get(ag.unit);
    if (!src || !src.visible) return;
    const T = Math.abs(this.px(1) - this.px(0));
    const x = src.x + 0.6 * T;
    const y = src.y - 0.4 * T;
    const bob = Math.sin(now / 300) * 1.5;
    this.glow(x, y - src.displayHeight * 0.45, src.displayHeight * 0.55, 0x8a5cff, 0.35);
    this.img(src.texture.key, true).setOrigin(src.originX, src.originY).setPosition(x, y + bob).setScale(src.scaleX, src.scaleY).setFlipX(src.flipX).setTint(0x2a1f45).setAlpha(0.72);
  }

  private drawOrbs(now: number) {
    const s = this.sim();
    const z = s.ag?.zn.find((q) => q.k === 'orbs');
    if (!z) return;
    // (between two sim ticks: the angle moves on with the clock, no jumps)
    if (s.tick !== this.orbTick) {
      if (this.orbTick >= 0 && s.tick > this.orbTick) this.orbTickMs = this.orbTickMs * 0.8 + Math.min(200, (now - this.orbTickAt) / (s.tick - this.orbTick)) * 0.2;
      this.orbTick = s.tick;
      this.orbTickAt = now;
    }
    const t = s.tick + Math.min(1.5, (now - this.orbTickAt) / Math.max(5, this.orbTickMs));
    const a0 = (t / 20) * BIG.orbs.turn * Math.PI * 2;
    const cx = this.px(z.x), cy = this.py(z.y), R = Math.abs(this.px(z.x + z.r) - cx);
    const col = this.orbCol();
    const n = this.orbN;
    const trail = prefs.reduceFx ? 0 : 4;
    for (let o = 0; o < n; o++) {
      const a = a0 + (o * Math.PI * 2) / n;
      for (let k = trail; k >= 1; k--) {
        const b = a - k * 0.11;
        this.glow(cx + Math.cos(b) * R, cy + Math.sin(b) * R, 14 - k * 2, col, 0.45 - k * 0.08);
      }
      const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
      const pulse = 1 + 0.12 * Math.sin(now / 120 + o);
      this.img('agx_glow', true).setPosition(x, y).setScale((14 * pulse) / 64).setTint(col).setAlpha(0.9);
      this.glow(x, y, 24 * pulse, col, 0.9);
      this.glow(x, y, 8, 0xffffff, 1);
    }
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
    const k = Math.max(1, Math.ceil(want / (prefs.reduceFx ? MAX_TRAILS / 2 : MAX_TRAILS * [1, 0.7, 0.5, 0.35][augQ.level])));
    if (++this.skip < k) return;
    this.skip = 0;
    const st = styleOf(this.sim().ag?.gen);
    const col = st.dice ? DICE[(Math.random() * 6) | 0] : st.col;
    const f = flight || 200;
    const ms = st.motion === 'tracer' ? Math.min(80, f) : st.motion === 'fast' || st.motion === 'double' ? f * 0.7 : f;
    const x0 = this.px(e.x0);
    const y0 = this.py(e.y0) - 6;
    const x1 = this.px(e.x1);
    const y1 = this.py(e.y1);
    const L = Math.hypot(x1 - x0, y1 - y0) || 1;
    this.dirX = (x1 - x0) / L;
    this.dirY = (y1 - y0) / L;
    const kk = Math.min(st.motion === 'tracer' ? 1.4 : 2, (1 + 0.7 * this.lvl) * Math.min(1.3, Math.sqrt(k)));
    const add = (born: number) => {
      if (this.trails.length >= MAX_TRAILS) this.trails.shift();
      this.trails.push({ x0, y0, x1, y1, born, ms, st, col, k: kk, ph: Math.random() * 6.28, shed: 0 });
    };
    add(now);
    if (st.motion === 'double') add(now + 70); // 편전: a second dart right behind
    if (st.motion === 'tracer' && !prefs.reduceFx && augQ.level < 2 && now - this.muzzleAt > 140) {
      this.muzzleAt = now; // (one flash per 140 ms: a fast musket's flashes stacked into a white star at the general)
      // the muzzle: a flash star (and the musket's smoke)
      const mx = x0 + this.dirX * 10;
      const my = y0 + this.dirY * 10;
      this.part(mx, my, 0, 0, 0, 130, 8 * kk, 3 * kk, 0xfff4b0, 'agx_glow', false, 1);
      if (st.impact === 'dark') {
        // the musket's flash: a big yellow-white star (a normal copy so it reads on the bright road) and a glow
        const rot = Math.atan2(this.dirY, this.dirX);
        this.part(mx, my, 0, 0, 0, 200, 13 * kk, 9 * kk, 0xffd860, 'agx_h_star', true, 1, rot);
        this.part(mx, my, 0, 0, 0, 200, 10 * kk, 6 * kk, 0xffffe0, 'agx_h_star', false, 0.7, rot);
      }
      if (st.impact === 'dark') this.part(mx, my - 2, this.dirX * 0.02, -0.02, 0, 700, 6, 14, 0x242024, 'agx_puff', true, 0.8);
    }
  }

  /** Where head m (lateral factor) of trail t is at flight share p (into this.pt). */
  private pos(t: TrailItem, p: number, m: number) {
    const st = t.st;
    const dx = t.x1 - t.x0;
    const dy = t.y1 - t.y0;
    const L = Math.hypot(dx, dy) || 1;
    const nx = -dy / L;
    const ny = dx / L;
    const k = t.k;
    let q = p; // share along the line
    let o = 0; // sideways (px)
    let lift = 0; // up the screen (px)
    switch (st.motion) {
      case 'accel':
        q = p * p;
        break;
      case 'weave':
        o = Math.sin(p * Math.PI * 4 + t.ph) * 7 * k * (1 - p * 0.6);
        break;
      case 'spiral':
        o = Math.sin(p * Math.PI * 9 + t.ph) * 9 * k * (1 - p * 0.4);
        break;
      case 'braid':
        o = m * Math.sin(p * Math.PI * 3) * 8 * k;
        break;
      case 'fan':
        o = m * Math.sin(p * Math.PI) * Math.min(40, L * 0.16) * k ** 0.5;
        break;
      case 'lob':
        lift = 4 * p * (1 - p) * Math.min(60, L * 0.28);
        break;
      case 'skip':
        lift = Math.abs(Math.sin(p * Math.PI * 3)) * Math.min(28, L * 0.1) * (1 - p * 0.5);
        break;
      case 'curve':
        o = Math.sin(p * Math.PI) * Math.min(60, L * 0.25) * (t.ph > 3.14 ? 1 : -1);
        break;
      case 'zigzag': {
        // 4 legs, each kink a random height (from the trail's seed)
        const s = p * 4;
        const i = Math.floor(s);
        const h = (j: number) => (j <= 0 || j >= 4 ? 0 : Math.sin(t.ph * 7.3 + j * 12.9) * 16 * k);
        o = h(i) + (h(i + 1) - h(i)) * (s - i);
        break;
      }
      case 'wobble':
        o = (Math.sin(p * 41 + t.ph) * 2.5 + Math.sin(p * 23 + t.ph * 2) * 2) * k;
        break;
      case 'ambush':
        q = p < 0.5 ? p * 0.6 : 0.3 + (p - 0.5) * 1.4; // slow while hidden, then a rush
        break;
    }
    this.pt.x = t.x0 + dx * q + nx * o;
    this.pt.y = t.y0 + dy * q + ny * o - lift;
    return this.pt;
  }

  private hit(e: Dmg) {
    const now = this.scene.time.now;
    // a budget of hit sheets: ~14 a second refilled (crits first); the rest show only their number
    this.hitBudget = Math.min(6, this.hitBudget + ((now - this.hitT) / 1000) * (prefs.reduceFx ? 6 : [14, 10, 7, 5][augQ.level]));
    this.hitT = now;
    if (this.hitBudget < 1 || this.hits.length >= MAX_HITS) return;
    if (!e.crit && this.hitBudget < 2 && Math.random() < 0.6) return;
    this.hitBudget--;
    const st = styleOf(e.by.slice(2));
    const col = st.dice ? DICE[(Math.random() * 6) | 0] : st.col;
    const x = this.px(e.x);
    const y = this.py(e.y) - 10;
    // one spot (SPOT px) takes few sheets: a pile of enemies at the castle stacked dozens of additive sheets into a
    // white / pink blob over the enemies, the castle and its HP bar
    let near = 0;
    let nearCrit = 0;
    for (const h of this.hits)
      if (Math.abs(h.img.x - x) < SPOT && Math.abs(h.img.y - y) < SPOT) {
        near++;
        if (h.tex !== 'agx_hit') nearCrit++;
      }
    if (near >= (e.crit ? 4 : 2) || (e.crit && nearCrit >= 2)) return;
    const big = 1 + 0.35 * this.lvl;
    if (!e.crit) {
      // (normal blend, tinted: reads in the general's colour on the bright road; additive washed out to white)
      this.sheet('agx_hit', 'hit-spark', 16, 26, x, y, 0.55 * st.hit * big, col, Math.random() * 6.28, 44 / 136, 64 / 80, true);
      if (!near) this.impact(st, x, y, col, big, false);
      return;
    }
    this.sheet('agx_crit', 'crit-hit', 20, 24, x, y, 0.68 * st.hit * big, col, 0, 84 / 216, 106 / 136, true);
    // (the additive copy: smaller and dimmer, dimmer again with a hit already in the spot - the general's colour, not a wash)
    this.sheet('agx_crit', 'crit-hit', 20, 24, x, y, 0.56 * st.hit * big, col, 0, 84 / 216, 106 / 136, false, near ? 0.3 : 0.55);
    if (!near) this.impact(st, x, y, col, big * 1.3, true);
    if (this.lvl > 0.35 && !nearCrit && !this.hits.some((h) => h.tex === 'agx_shock' && Math.abs(h.img.x - x) < SPOT * 2 && Math.abs(h.img.y - y) < SPOT * 2))
      this.sheet('agx_shock', '', 12, 34, x, y + 6, 0.55 * big * st.hit, col, 0, 0.5, 0.5, false, 0.7);
    if (!prefs.reduceFx && screenFxOn() && this.lvl > 0.55 && now - this.flashAt > FLASH_GAP) {
      this.flashAt = now;
      // (my half only: the right half is the partner's game / the dimmed half)
      const v = this.scene.cameras.main.worldView;
      const x1 = Math.min(v.right, this.px(GEOVS.zoneOffsetX[1] - 1.5));
      this.flashRect.setPosition((v.x + x1) / 2, v.centerY).setSize(Math.max(0, x1 - v.x) + 4, v.height + 4).setOrigin(0.5).setFillStyle(col, 1).setAlpha(0.13 * this.lvl).setVisible(true);
    }
  }

  /** The general's own impact shape (a few particles; 이펙트 줄이기: crits only, fewer). */
  private impact(st: GenStyle, x: number, y: number, col: number, s: number, crit: boolean) {
    const reduce = prefs.reduceFx || augQ.level >= 2;
    if (reduce && !crit) return;
    const n = reduce ? 3 : crit ? 8 : 5;
    const R = Math.random;
    const ring = (r0: number, r1: number, life: number, c: number, sy = 0.55, tex = 'agx_ring', normal = true) => this.part(x, y + 4, 0, 0, 0, life, r0 * s, r1 * s, c, tex, normal, 0.9, 0, sy);
    switch (st.impact) {
      case 'burst': // 황충: a spray of sparks all round
        for (let i = 0; i < n + 2; i++) {
          const a = (i / (n + 2)) * Math.PI * 2 + R() * 0.3;
          this.part(x, y, Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.0004, 380, 7 * s, 3, i % 2 ? st.core : col, 'agx_spark', false, 1, a + Math.PI / 2);
        }
        break;
      case 'cross': // an X of two slashes
        for (const a of [0.785, -0.785]) this.part(x, y, 0, 0, 0, 220, 12 * s, 16 * s, col, 'agx_h_needle', false, 1, a);
        break;
      case 'ring':
        ring(4, 22, 420, col);
        if (crit) ring(2, 34, 560, st.core);
        break;
      case 'splash': // a ring on the water and drops thrown up
        ring(3, 18, 380, col);
        for (let i = 0; i < n; i++) this.part(x, y, (R() - 0.5) * 0.12, -0.12 - R() * 0.08, 0.0007, 420, 5, 3, st.core, 'agx_glow', false, 1);
        break;
      case 'embers': // sparks rising in the heat
        for (let i = 0; i < n; i++) this.part(x + (R() - 0.5) * 14, y, (R() - 0.5) * 0.04, -0.05 - R() * 0.06, 0, 520, 7 * s, 3, i % 2 ? col : st.core, 'agx_spark', false, 1);
        this.part(x, y, 0, -0.02, 0, 360, 8 * s, 16 * s, col, 'agx_glow', false, 0.8);
        break;
      case 'shatter': // ice shards flung out
        for (let i = 0; i < n; i++) {
          const a = R() * Math.PI * 2;
          this.part(x, y, Math.cos(a) * 0.13, Math.sin(a) * 0.1 - 0.05, 0.0005, 460, 6 * s, 5 * s, i % 2 ? st.core : col, 'agx_h_shard', false, 1, a, 1, (R() - 0.5) * 0.02);
        }
        break;
      case 'pierce': // 대우전: the arrow goes on through the enemy, a straight crimson line behind it
        this.part(x, y, 0, 0, 0, 260, 46 * s, 46 * s, st.fletch ?? col, 'agx_bar', false, 1, Math.atan2(this.dirY, this.dirX), 0.07);
        this.part(x + this.dirX * 22 * s, y + this.dirY * 22 * s, this.dirX * 0.3, this.dirY * 0.3, 0, 200, 14 * s, 10 * s, col, 'agx_h_broad', false, 1, Math.atan2(this.dirY, this.dirX));
        break;
      case 'crosshair': // the sniper's mark
        ring(10, 8, 300, col, 1);
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2;
          this.part(x + Math.cos(a) * 12 * s, y + Math.sin(a) * 12 * s, 0, 0, 0, 300, 5 * s, 5 * s, st.core, 'agx_h_needle', false, 1, a);
        }
        break;
      case 'dust': // a stone's thud: a low ring of dust
        this.part(x, y + 6, 0, -0.005, 0, 520, 8 * s, 22 * s, 0x9a8060, 'agx_puff', true, 0.8, 0, 0.5);
        ring(4, 20, 360, col);
        break;
      case 'gear': // a spinning cog
        this.part(x, y, 0, 0, 0, 420, 7 * s, 14 * s, col, 'agx_gear', false, 1, 0, 1, 0.02);
        break;
      case 'star':
        this.part(x, y, 0, 0, 0, 300, 6 * s, 14 * s, st.core, 'agx_h_star', false, 1, R() * 0.8, 1, 0.006);
        break;
      case 'petals': // petals blown out
        for (let i = 0; i < n; i++) {
          const a = R() * Math.PI * 2;
          this.part(x, y, Math.cos(a) * 0.07, Math.sin(a) * 0.05 - 0.03, 0.0001, 600, 5 * s, 4 * s, i % 2 ? col : st.core, 'agx_h_kite', false, 1, a, 1, (R() - 0.5) * 0.02);
        }
        break;
      case 'blast': // a round blast and smoke
        this.part(x, y, 0, 0, 0, 260, 6 * s, 24 * s, st.core, 'agx_glow', false, 1);
        this.part(x, y, 0, -0.02, 0, 600, 8 * s, 18 * s, 0x6a6058, 'agx_puff', true, 0.7);
        for (let i = 0; i < n; i++) {
          const a = R() * Math.PI * 2;
          this.part(x, y, Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0, 260, 6 * s, 2, col, 'agx_spark', false, 1, a + Math.PI / 2);
        }
        break;
      case 'dark': // the musket: a dark puff with a red flash
        this.part(x, y, 0, 0, 0, 200, 5 * s, 14 * s, col, 'agx_glow', false, 1);
        this.part(x, y, 0, -0.015, 0, 700, 7 * s, 18 * s, 0x1e1418, 'agx_puff', true, 0.85);
        break;
    }
  }

  /** A hit / crit sheet (frames `${prefix} i`, or 0..n-1 for a plain spritesheet) played once, tinted. */
  private sheet(tex: string, prefix: string, n: number, dur: number, x: number, y: number, scale: number, col: number, rot: number, ox: number, oy: number, normal = false, alpha = 1) {
    if (!this.scene.textures.exists(tex)) return;
    const names = prefix ? Array.from({ length: n }, (_, i) => `${prefix} ${i}`) : Array.from({ length: n }, (_, i) => i);
    const img = (this.hitPool.pop() ?? this.scene.add.image(0, 0, tex, names[0]).setDepth(D_HIT)).setTexture(tex, names[0]).setBlendMode(normal ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
    img.setPosition(x, y).setScale(scale).setRotation(rot).setOrigin(ox, oy).setTint(col).setAlpha(alpha).setVisible(true);
    this.hits.push({ img, tex, names, dur, born: this.scene.time.now, a: alpha });
  }

  private part(x: number, y: number, vx: number, vy: number, g: number, life: number, r: number, r1: number, col: number, tex: string, normal: boolean, a = 1, rot = 0, sy = 1, vr = 0) {
    if (this.parts.length >= MAX_PARTS) this.parts.shift();
    this.parts.push({ x, y, vx, vy, g, born: this.scene.time.now, life, r, r1, sy, rot, vr, col, tex, normal, a });
  }

  private img(tex: string, normal = false): Phaser.GameObjects.Image {
    const pool = normal ? this.normPool : this.pool;
    const i = normal ? this.usedNorm++ : this.used++;
    let im = pool[i];
    if (!im) {
      im = this.scene.add.image(0, 0, tex).setDepth(normal ? D_NORM : D_ADD);
      if (!normal) im.setBlendMode(Phaser.BlendModes.ADD);
      pool.push(im);
    } else if (im.texture.key !== tex) im.setTexture(tex);
    return im.setVisible(true).setRotation(0).setOrigin(0.5);
  }

  /** A streak from (ax, ay) to its head (bx, by), w px wide; under: a normal-blend colour copy first. */
  private streak(ax: number, ay: number, bx: number, by: number, w: number, col: number, a: number, under = false, tex = 'agx_streak') {
    const L = Math.hypot(bx - ax, by - ay) + (tex === 'agx_bar' ? 1 : 0); // (bar pieces overlap a pixel)
    if (L < 1 || a <= 0.01) return;
    const rot = Math.atan2(by - ay, bx - ax);
    if (under) this.img(tex, true).setOrigin(1, 0.5).setPosition(bx, by).setRotation(rot).setScale(L / 128, (w * 1.3) / 28).setTint(col).setAlpha(Math.min(1, a) * 0.6);
    // (the texture: 128 px across; its middle band, 28 px tall, is drawn w px wide)
    this.img(tex).setOrigin(1, 0.5).setPosition(bx, by).setRotation(rot).setScale(L / 128, w / 28).setTint(col).setAlpha(Math.min(1, a));
  }

  private glow(x: number, y: number, r: number, col: number, a: number) {
    if (a <= 0.01) return;
    this.img('agx_glow').setPosition(x, y).setScale(r / 64).setTint(col).setAlpha(Math.min(1, a));
  }

  draw() {
    const now = this.scene.time.now;
    this.used = 0;
    this.usedNorm = 0;
    const reduce = prefs.reduceFx || augQ.level >= 2;
    // ---- trails
    let n = 0;
    for (const t of this.trails) {
      const age = now - t.born;
      if (age > t.ms + fadeOf(t)) continue;
      this.trails[n++] = t;
      if (age >= 0) this.drawTrail(t, age, reduce);
    }
    this.trails.length = n;
    // ---- particles (wake, impacts, muzzles)
    n = 0;
    for (const p of this.parts) {
      const age = now - p.born;
      if (age > p.life) continue;
      this.parts[n++] = p;
      const u = age / p.life;
      const x = p.x + p.vx * age;
      const y = p.y + p.vy * age + 0.5 * p.g * age * age;
      const r = p.r + (p.r1 - p.r) * u;
      const base = p.tex === 'agx_spark' ? 16 : 64;
      this.img(p.tex, p.normal)
        .setPosition(x, y)
        .setScale(r / base, (r / base) * p.sy)
        .setRotation(p.rot + p.vr * age)
        .setTint(p.col)
        .setAlpha(p.a * (1 - u));
    }
    this.parts.length = n;
    this.drawOrbs(now);
    this.drawShadow(now);
    for (let i = this.used; i < this.pool.length && this.pool[i].visible; i++) this.pool[i].setVisible(false);
    for (let i = this.usedNorm; i < this.normPool.length && this.normPool[i].visible; i++) this.normPool[i].setVisible(false);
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
      if (f > h.names.length * 0.6) h.img.setAlpha(h.a * (1 - (f - h.names.length * 0.6) / (h.names.length * 0.4)));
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
      this.aura.setVisible(true).setPosition(this.gx, this.gy - 8).setScale(((18 + 46 * lvl) * pulse) / 64).setTint(st.col).setAlpha(0.15 + 0.25 * lvl);
    } else if (this.aura.visible) this.aura.setVisible(false);
    // ---- the full-view flash: 160 ms fade
    if (this.flashRect.visible) {
      const f = (now - this.flashAt) / 160;
      if (f >= 1) this.flashRect.setVisible(false);
      else this.flashRect.setAlpha(0.13 * this.lvl * (1 - f));
    }
  }

  private drawTrail(t: TrailItem, age: number, reduce: boolean) {
    const st = t.st;
    const p = Math.min(1, age / t.ms); // the head along the flight
    const fade = age > t.ms ? 1 - (age - t.ms) / fadeOf(t) : 1;
    const t0 = Math.max(0, p - st.len);
    const tail = age > t.ms ? t0 + (1 - t0) * (1 - fade) : t0; // (landed: the tail catches up with the head)
    const k = t.k;
    const w = st.w * k * 1.6;
    // the ambush: nothing for the first third, then it fades in
    const vis = st.motion === 'ambush' ? Math.max(0, Math.min(1, (p - 0.3) / 0.15)) : 1;
    const a = fade * vis;
    if (a <= 0.01) return;
    const curved = !(st.motion === 'straight' || st.motion === 'fast' || st.motion === 'accel' || st.motion === 'tracer' || st.motion === 'double' || st.motion === 'ambush');
    for (const m of HEADS[st.motion] ?? ONE) {
      const hp = this.pos(t, p, m);
      const hx = hp.x;
      const hy = hp.y;
      // ---- the tail along the path (a polyline when the path bends)
      const steps = curved ? SEG : 1;
      let px0 = 0;
      let py0 = 0;
      for (let i = 0; i <= steps; i++) {
        const q = tail + ((p - tail) * i) / steps;
        const pp = this.pos(t, q, m);
        if (i > 0) {
          const f = i / steps; // 0 at the tail end, 1 at the head
          const x1 = pp.x;
          const y1 = pp.y;
          const bx = curved && i > 1 ? 'agx_bar' : 'agx_streak'; // (a bent tail: even pieces after the soft first one)
          switch (st.tail) {
            case 'thick':
              if (i === steps || curved) this.streak(px0, py0, x1, y1, w * 2.6, t.col, a * 0.3, false, bx);
              this.streak(px0, py0, x1, y1, w, t.col, a, true, bx);
              break;
            case 'streak':
              this.streak(px0, py0, x1, y1, w, t.col, a, true, bx);
              break;
            case 'ribbon':
              this.streak(px0, py0, x1, y1, w * (0.5 + 0.5 * f), t.col, a * (0.5 + 0.5 * f), true, bx);
              break;
            case 'hair':
              this.streak(px0, py0, x1, y1, Math.max(1, w * 0.4), t.col, a * 0.8, true, bx);
              break;
            case 'dashes':
              if (i % 2 === 1 || !curved) {
                if (curved) this.streak(px0, py0, x1, y1, w, t.col, a, true, 'agx_bar');
                else
                  for (let d = 0; d < 4; d++) {
                    const q1 = p - d * (st.len / 4);
                    const qa = q1 - st.len / 8;
                    if (q1 <= tail || qa < 0) break;
                    const A = { x: t.x0 + (t.x1 - t.x0) * qa, y: t.y0 + (t.y1 - t.y0) * qa };
                    const B = this.pos(t, q1, m);
                    this.streak(A.x, A.y, B.x, B.y, w, t.col, a * (1 - d * 0.2), true);
                  }
              }
              break;
            case 'beads': // a chain of glowing beads
              this.img('agx_glow', true).setPosition(x1, y1).setScale(((4 + 4 * f) * k) / 64).setTint(t.col).setAlpha(a);
              this.glow(x1, y1, (5 + 6 * f) * k, st.core, a * (0.5 + 0.5 * f));
              break;
            case 'speed': {
              this.streak(px0, py0, x1, y1, w, t.col, a, true);
              if (!reduce) {
                const L = Math.hypot(x1 - px0, y1 - py0) || 1;
                const nx = (-(y1 - py0) / L) * 5 * k;
                const ny = ((x1 - px0) / L) * 5 * k;
                for (const sgn of [-1, 1]) {
                  const sx = px0 + (x1 - px0) * 0.35;
                  const sy = py0 + (y1 - py0) * 0.35;
                  this.streak(sx + nx * sgn, sy + ny * sgn, x1 - (x1 - px0) * 0.1 + nx * sgn, y1 - (y1 - py0) * 0.1 + ny * sgn, w * 0.55, t.col, a * 0.5);
                  this.streak(sx + nx * sgn * 2, sy + ny * sgn * 2, x1 - (x1 - px0) * 0.3 + nx * sgn * 2, y1 - (y1 - py0) * 0.3 + ny * sgn * 2, w * 0.4, t.col, a * 0.3);
                }
              }
              break;
            }
          }
        }
        px0 = pp.x;
        py0 = pp.y;
      }
      // ---- a hot core near the head (thick tails), then the head shape
      if (st.tail === 'thick' && p < 1) {
        const b = this.pos(t, Math.max(tail, p - 0.12), m);
        this.streak(b.x, b.y, hx, hy, Math.max(1.5, w * 0.3), st.core, a);
      }
      if (p < 1 && st.head !== 'none') {
        const back = this.pos(t, Math.max(0, p - 0.03), m);
        const rot = Math.atan2(hy - back.y, hx - back.x);
        const sz = st.size * Math.sqrt(k);
        if (st.head === 'rock') {
          // a solid stone (normal blend only): a dark outline, the stone, a lit face; a slow tumble
          const spin = age * 0.012 + t.ph;
          this.img('agx_h_rock', true).setPosition(hx, hy).setRotation(spin).setScale((sz * 1.22) / 64).setTint(0x2a2016).setAlpha(a);
          this.img('agx_h_rock', true).setPosition(hx, hy).setRotation(spin).setScale(sz / 64).setTint(t.col).setAlpha(a);
          this.img('agx_h_rock', true).setPosition(hx - sz * 0.22, hy - sz * 0.25).setRotation(spin).setScale((sz * 0.45) / 64).setTint(st.core).setAlpha(a);
        } else if (st.head === 'orb') {
          this.glow(hx, hy, sz * 1.6, t.col, a * 0.8);
          this.glow(hx, hy, sz * 0.8, st.core, a);
        } else {
          const tex = HEAD_TEX[st.head];
          const spin = st.head === 'gear' || st.head === 'star' ? age * 0.03 : rot;
          // the colour silhouette (normal blend) and its glowing core (additive), so the shape reads on any ground
          if (st.fletch !== undefined) {
            // a steel great arrow (normal blend only, no glow): a dark outline, the steel, a crimson fletching
            this.img(tex, true).setPosition(hx, hy).setRotation(spin).setScale((sz * 1.3) / 64).setTint(0x262a30).setAlpha(a);
            this.img(tex, true).setPosition(hx, hy).setRotation(spin).setScale(sz / 64).setTint(st.core).setAlpha(a);
            this.img('agx_h_fletch', true).setPosition(hx, hy).setRotation(spin).setScale((sz * 1.15) / 64).setTint(st.fletch).setAlpha(a);
            continue;
          }
          this.img(tex, true).setPosition(hx, hy).setRotation(spin).setScale((sz * 1.15) / 64).setTint(t.col).setAlpha(a);
          this.img(tex).setPosition(hx, hy).setRotation(spin).setScale(sz / 64).setTint(st.core).setAlpha(a);
          if (st.motion === 'spiral') this.glow(hx, hy, sz * (1.1 + 0.5 * Math.cos(p * Math.PI * 9 + t.ph)), t.col, a * 0.5); // (the corkscrew's near / far side)
        }
      }
      // ---- the wake (only the middle head of a fan / one braid)
      if (!reduce && p < 1 && m >= 0 && st.wake !== 'none') this.wake(t, p, hx, hy, k);
    }
  }

  /** Particles shed during the flight (4-5 a trail). */
  private wake(t: TrailItem, p: number, hx: number, hy: number, k: number) {
    const st = t.st;
    const n = st.wake === 'ripple' || st.wake === 'splash' ? 3 : 4;
    if (t.shed >= n || p <= (t.shed + 1) / (n + 1)) return;
    t.shed++;
    const R = Math.random;
    const sk = Math.sqrt(k);
    switch (st.wake) {
      case 'sparks':
        this.part(hx, hy, (R() - 0.5) * 0.06, -0.03 - R() * 0.03, 0.0002, 380, 6 * sk, 2, st.core, 'agx_spark', false);
        break;
      case 'petals':
        this.part(hx, hy, (R() - 0.5) * 0.03, 0.01, 0.00005, 700, 5 * sk, 4 * sk, R() < 0.5 ? t.col : 0xffffff, 'agx_h_kite', false, 0.9, R() * 6, 1, (R() - 0.5) * 0.012);
        break;
      case 'leaves':
        this.part(hx, hy, (R() - 0.5) * 0.04, 0.015, 0.00004, 650, 6 * sk, 5 * sk, t.col, 'agx_h_kite', true, 0.9, R() * 6, 0.6, (R() - 0.5) * 0.01);
        break;
      case 'bubbles':
        this.part(hx + (R() - 0.5) * 6, hy, 0, -0.03, 0, 600, 3 * sk, 6 * sk, st.core, 'agx_ring', false, 0.9);
        break;
      case 'smoke':
        this.part(hx, hy, 0, -0.015, 0, 600, 5 * sk, 12 * sk, 0x707070, 'agx_puff', true, 0.7);
        this.part(hx, hy, (R() - 0.5) * 0.06, (R() - 0.5) * 0.06, 0, 240, 5 * sk, 2, t.col, 'agx_spark', false);
        break;
      case 'darksmoke':
        this.part(hx, hy, 0, -0.012, 0, 700, 5 * sk, 13 * sk, 0x241c20, 'agx_puff', true, 0.8);
        break;
      case 'flame': // fat flame tongues that rise and shrink
        this.part(hx, hy, (R() - 0.5) * 0.02, -0.05, 0, 380, 10 * sk, 3, R() < 0.5 ? t.col : st.core, 'agx_glow', false, 1);
        this.part(hx, hy, (R() - 0.5) * 0.05, -0.07, 0, 420, 7 * sk, 2, t.col, 'agx_h_flame', false, 1, -Math.PI / 2);
        break;
      case 'ripple': // rings spreading on the water behind it
        this.part(hx, hy + 6, 0, 0, 0, 650, 4 * sk, 20 * sk, t.col, 'agx_ring', true, 0.9, 0, 0.45);
        this.part(hx, hy + 6, 0, 0, 0, 500, 2 * sk, 13 * sk, st.core, 'agx_ring', false, 0.8, 0, 0.45);
        break;
      case 'splash': // a splash where it touches down between hops
        this.part(hx, hy + 4, 0, 0, 0, 420, 3 * sk, 14 * sk, t.col, 'agx_ring', true, 0.9, 0, 0.45);
        this.part(hx, hy, (R() - 0.5) * 0.05, -0.08, 0.0006, 360, 4, 2, st.core, 'agx_glow', false);
        break;
      case 'shards': // ice slivers that fall and spin
        this.part(hx, hy, (R() - 0.5) * 0.04, 0.01, 0.0004, 520, 6 * sk, 4 * sk, R() < 0.5 ? t.col : 0xffffff, 'agx_h_shard', false, 1, R() * 6, 1, (R() - 0.5) * 0.02);
        break;
      case 'twinkle': // little stars that blink where it passed
        this.part(hx + (R() - 0.5) * 10, hy + (R() - 0.5) * 10, 0, 0, 0, 450, 2, 7 * sk, R() < 0.5 ? st.core : t.col, 'agx_h_star', false, 1, 0, 1, 0.004);
        break;
    }
  }
}
