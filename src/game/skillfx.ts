// Which effect each sim event plays: soldier attacks by category (bigger / brighter per tier), every general's
// own signature effect, line / road skills as a chain of bursts, plus ambient effects (fires, auras).

import type { Category } from '../../config/balance';
import { KIT, type Kit } from '../../config/kits';
import type { SimEvent, SimState, UnitDef } from '../sim';
import { prefs } from './prefs';
import { fewerFx } from './aug-quality';
import { screenPulse } from './screenfx';
import { AWAKEN } from '../../config/weapons';
import { LINGER_DEPTH, SHEET, SHEET_PX, type Vfx } from './vfx';

export { CAT_FX, ELEMENT_COLOR, elementColor, FX_COLOR } from './fxcolors';
import { CAT_FX, elementColor, FX_COLOR, SKILL_SUFFIX } from './fxcolors';

/** 0 = soldier, 1 = 영웅 (rare), 2 = 전설, 3 = 고대: how big and bright a general's skill effect is. */
export const rarityLevel = (tier: number) => (tier >= 5 ? 3 : tier === 4 ? 2 : tier === 3 ? 1 : 0);

export interface FxView {
  px: (tx: number) => number;
  py: (ty: number) => number;
  unit: (id: number) => { x: number; y: number; feet: number; body: number; def: UnitDef; left?: boolean } | undefined; // feet: the sprite's baseline, body: its torso
  lead?: (enemy: number, ms: number) => { x: number; y: number } | undefined; // where an enemy will be (tiles)
  awakened?: (unit: number) => boolean; // its weapon is awakened (the full signature effect)
}

/** An awakened unit's full signature plays at most this often; its other hits / skills use the light version. */
const FULL_EVERY = 3000;

type Ev<K extends SimEvent['e']> = Extract<SimEvent, { e: K }>;
type P = { x: number; y: number };

/** The skill sheet of a skill id (art/fx: g_<id>, else g_<general>), undefined = none. */
export function sheetKey(id: string): string | undefined {
  for (const k of [`g_${id}`, `g_${id.replace(SKILL_SUFFIX, '')}`]) if (SHEET[k]) return k;
  return undefined;
}

/** 무기 각성 sheet of a weapon: by its main effect (fire / ice / chain first, then the shape). */
const AWK_ORDER = ['burn', 'slow', 'chain', 'line', 'multi', 'area', 'aura', 'brk'] as const;
const AWK_SHEET = new Map(AWAKEN.map((a) => [a.id, `awk_${AWK_ORDER.find((k) => a.fx[k]) ?? 'area'}`]));
const PASSIVE_EVERY = 3; // generals without a skill event: their sheet on every 3rd attack
/** Generals whose skill has no event of its own (a passive / a buff on their hits): their sheet rides their attacks. */
const PASSIVE = new Set(['zhangliao', 'sunquan', 'xiahouyuan', 'taishici', 'pangde', 'caoren', 'yanyan', 'zhoutai', 'huanggai', 'lingtong', 'gaoshun', 'zhangxiu', 'zhangren', 'huangzu', 'chengong']);

const AREA_SKILLS = new Set(['zhugeliang', 'zhangfei', 'simayi', 'jiaxu', 'wenchou', 'fazheng', 'yisunsin']); // skills that hit a circle
const HAND_PX = 6; // attack effects start this far from the unit's center, on the side it faces

/** No projectile flies longer than this (the target's hit, number and death wait for it). */
export const MAX_FLIGHT_MS = 400;
const CANNON_MS = 380; // 이순신's iron ball in the air

export class SkillFx {
  /** Game speed (x2 / x3): projectiles fly that much faster, so the delayed hits keep pace with the sim. */
  timeScale = 1;

  private nextAmbient = new Map<string, number>();
  private shots = new Map<number, number>(); // unit id -> attacks so far (하후연's every-3rd streak)

  constructor(private v: Vfx, private view: FxView) {}

  private fullAt = new Map<number, number>(); // unit -> when its full signature last played
  private picked = new WeakMap<object, string | undefined>(); // (one choice per event: its timing and its look agree)

  /**
   * The signature sheet for a unit: before its weapon awakens the light themed one (g_<id>); after it the full
   * signature (g_<id>_awk) at most once every FULL_EVERY ms per unit, the light one in between. 효과 줄이기: always light.
   */
  private sigKey(unit: number, key: string | undefined, force = false): string | undefined {
    const full = key && `${key}_awk`;
    if (!full || !SHEET[full] || !this.v.hasSheet(full) || prefs.reduceFx || !this.view.awakened?.(unit)) return key;
    const now = performance.now();
    if (!force && now - (this.fullAt.get(unit) ?? -1e9) < FULL_EVERY) return key;
    this.fullAt.set(unit, now);
    if (this.fullAt.size > 200) this.fullAt.clear();
    return full;
  }

  private skillKey(e: Ev<'skill'>): string | undefined {
    if (!this.picked.has(e)) this.picked.set(e, this.sigKey(e.unit, sheetKey(e.id)));
    return this.picked.get(e);
  }

  handle(e: SimEvent) {
    if (!this.v.ready) return;
    if (e.e === 'skill') this.skill(e);
    else if (e.e === 'kill') {
      // small pixel death poof: grey puff + a few sparks
      const x = this.view.px(e.x);
      const y = this.view.py(e.y);
      this.v.fx('smoke', x, y - 4, { dur: 320, s0: 0.22, s1: 0.42, a0: 0.75, vy: -14, normal: true });
      this.v.sparks(x, y - 4, 0xfff3d0, 3, 50, 220);
    }
    else if (e.e === 'bonus') this.bonus(e);
  }

  // ---------------------------------------------------------------- basic attacks

  /**
   * A basic attack. Returns the ms until it lands (arrows / bolts), 0 = instant. ctx: the proc of this attack
   * (손책 / 황충 crit arrow) and the other targets it hits (태사자's split arrows).
   */
  /**
   * A skill whose impact arrives later (a projectile): how long until it lands, so its hits wait for it (0 = at once).
   * 주유's fireballs land 160 ms after their 90 ms steps (the middle one is used), 육손's chain jumps 90 ms + 70 ms.
   */
  impactDelay(e: Ev<'skill'>): number {
    if (!this.v.ready) return 0;
    const fly = e.id === 'zhouyu' ? 250 : e.id === 'luxun' ? 160 : e.id === 'yisunsin' ? CANNON_MS : 0;
    // the skill sheet's impact frame: the hits (flash, numbers) land on it
    const key = this.skillKey(e);
    const imp = key && this.v.hasSheet(key) ? SHEET[key].impactMs : 0;
    return Math.min(MAX_FLIGHT_MS, fly + imp) / this.timeScale;
  }

  /**
   * Play a skill sheet the way its recipe is meant to sit: 'at' the point (area skills scaled to their radius r px),
   * 'aim' from `from` toward the first target (rotated, stretched to the distance), 'each' on every target, one after
   * the other (효과 줄이기: the first three). Returns false when the sheet is not there (the old effect plays instead).
   */
  private playSheet(key: string, x: number, y: number, pts: P[], r: number, from?: P, delay = 0, on?: { feet: number; body: number }): boolean {
    const v = this.v;
    if (!v.hasSheet(key)) return false;
    const m = SHEET[key];
    const speed = this.timeScale;
    if (m.use === 'each' && pts.length) {
      pts.slice(0, fewerFx() ? 3 : 12).forEach((p, i) => v.sheet(key, p.x, p.y, { delay: delay + (i * 60) / speed, speed }));
      return true;
    }
    if (m.use === 'swing') {
      // a slash: full size at the target, turned the way the blow goes
      const a = from ?? { x, y };
      const t = pts[0] ?? { x, y };
      v.sheet(key, t.x, t.y - 6, { rot: Math.atan2(t.y - a.y, t.x - a.x), delay, speed, scale: r >= 20 ? Math.min(1.5, Math.max(1, r / (m.reach * SHEET_PX * 1.6))) : 1 });
      return true;
    }
    if (m.use === 'aim') {
      const a = from ?? { x, y };
      const t = pts[0] ?? (from ? { x, y } : { x: x + 1, y });
      const L = Math.hypot(t.x - a.x, t.y - a.y);
      const scale = L > 4 ? Math.min(1.6, Math.max(0.6, L / (m.size * 0.8 * SHEET_PX))) : 1;
      v.sheet(key, (a.x + t.x) / 2, (a.y + t.y) / 2, { rot: Math.atan2(t.y - a.y, t.x - a.x), scale, delay, speed });
      return true;
    }
    v.sheet(key, x, y, { scale: r >= 20 ? Math.min(1.6, Math.max(0.7, r / (m.reach * SHEET_PX))) : 1, delay, speed, on });
    return true;
  }

  shot(e: Ev<'shot'>, ctx: { special?: string; extra: { x: number; y: number }[] } = { extra: [] }): number {
    const u = this.view.unit(e.unit);
    if (!u || !this.v.ready) return 0;
    let bx = this.view.px(e.x1);
    let by = this.view.py(e.y1);
    // the attack leaves from the weapon side: the unit faces its target, so a few px toward it
    const ax = this.view.px(e.x0) + (u.left ? -HAND_PX : HAND_PX);
    const ay = this.view.py(e.y0);
    const d = u.def;
    if (d.category === 'bow') {
      // aim where the target will be when the arrow lands (its flight time from the unled distance)
      const L = Math.hypot(bx - ax, by - ay);
      const lead = this.view.lead?.(e.enemy, Math.min(MAX_FLIGHT_MS, Math.max(150, Math.min(250, 120 + L * 0.9))) / this.timeScale);
      if (lead) {
        bx = this.view.px(lead.x);
        by = this.view.py(lead.y);
      }
      return this.bowShot(e.unit, d, ax, ay, bx, by, ctx);
    }
    if (!d.skill) return this.soldier(d.category, [0.75, 0.9, 1.05][d.tier] ?? 1, CAT_FX[d.category], ax, ay, bx, by), 0;
    this.generalShot(e.unit, d.skill!, d.category, ax, ay, bx, by);
    return 0;
  }

  /** Every PASSIVE_EVERY-th attack of a general (per unit). */
  private nth(unit: number) {
    const n = (this.shots.get(unit) ?? 0) + 1;
    this.shots.set(unit, n);
    if (this.shots.size > 300) this.shots.clear();
    return n % PASSIVE_EVERY === 0;
  }

  private generalShot(unit: number, skill: string, cat: Category, ax: number, ay: number, bx: number, by: number) {
    const c = FX_COLOR[skill] ?? CAT_FX[cat];
    const v = this.v;
    const key = `g_${skill}`;
    // the per-hit signatures: the sheet on every hit; the passive generals: their sheet on every 3rd attack
    const perHit = ['dianwei', 'xuchu', 'weiyan', 'machao', 'zhanghe', 'yanliang', 'sunjian'].includes(skill);
    if (v.hasSheet(key) && (perHit || (PASSIVE.has(skill) && this.nth(unit)))) {
      if (!perHit || cat === 'cavalry' || cat === 'spear') this.soldier(cat, 1.1, c, ax, ay, bx, by);
      this.playSheet(this.sigKey(unit, key) ?? key, bx, by, [{ x: bx, y: by }], 0, { x: ax, y: ay });
      if (skill === 'xuchu') v.shake(60, 0.002);
      return;
    }
    if (v.hasSheet(key) && PASSIVE.has(skill)) return this.soldier(cat, 1.15, c, ax, ay, bx, by);
    switch (skill) {
      case 'dianwei':
        return v.fx('dianwei', bx, by, { dur: 260, s0: 0.35, s1: 0.5 }), v.sparks(bx, by, c, 6, 90);
      case 'xuchu':
        return v.fx('xuchu', bx, by + 6, { dur: 420, s0: 0.4, s1: 0.55, a1: 0 }), v.burst(bx, by, c, 1.1), v.shake(60, 0.002);
      case 'weiyan':
        return v.fx('weiyan', bx, by, { dur: 260, s0: 0.4, s1: 0.55 }), v.sparks(bx, by, c, 5, 80);
      case 'machao':
        return this.soldier('cavalry', 1.1, c, ax, ay, bx, by), v.fx('machao', bx, by - 6, { dur: 320, s0: 0.25, s1: 0.4, a0: 0.9 });
      case 'zhanghe':
        return this.soldier('spear', 1.1, c, ax, ay, bx, by), v.fx('zhanghe', bx, by - 16, { dur: 500, s0: 0.6, s1: 0.8, vy: -18 });
      case 'yanliang':
        return this.soldier('cavalry', 1.1, c, ax, ay, bx, by), v.fx('yanliang', bx, by, { dur: 300, s0: 0.3, s1: 0.5, a0: 0.8 });
      case 'sunjian':
        return this.soldier('cavalry', 1.1, c, ax, ay, bx, by), v.fx('sunjian', bx, by, { dur: 280, s0: 0.35, s1: 0.45 });
      default:
        return this.soldier(cat, 1.15, c, ax, ay, bx, by);
    }
  }

  /**
   * Every bow-category basic attack is a visible projectile: a 16 px arrow on a slight arc (궁병 and the bow
   * generals), or the shorter, thicker 12 px bolt of the crossbow soldiers (연노병, 선등사), faster and flatter.
   * Skill arrows only when the skill fires: 손책 / 황충 crit arrows, 태사자's split, 하후연's blue streaks.
   */
  private bowShot(unit: number, d: UnitDef, ax: number, ay: number, bx: number, by: number, ctx: { special?: string; extra: { x: number; y: number }[] }): number {
    const v = this.v;
    const L = Math.hypot(bx - ax, by - ay);
    const general = !!d.skill;
    const bolt = !general && d.tier >= 1;
    let ms = Math.max(150, Math.min(250, 120 + L * 0.9));
    let arc = 4 + L * 0.1;
    if (bolt) {
      ms *= 0.72;
      arc *= 0.3;
    }
    ms = Math.min(MAX_FLIGHT_MS, ms) / this.timeScale;
    const c = general ? FX_COLOR[d.skill!] : CAT_FX.bow;
    const trail = general ? c : [0x2f6fd0, 0x4a90ff, 0x8cc0ff][d.tier]; // higher tiers: brighter trail
    const sheet = general && PASSIVE.has(d.skill!) && v.hasSheet(`g_${d.skill}`) && this.nth(unit) ? `g_${d.skill}` : undefined;
    const impact = (x: number, y: number, k: number) => {
      if (sheet && x === bx && y === by) this.playSheet(sheet, x, y, [{ x, y }], 0, { x: ax, y: ay });
      else v.tap(x, y, c, k * 1.6);
    };
    if (ctx.special === 'sunce' || ctx.special === 'huangzhong') {
      // the crit arrow itself (its impact is the skill event, which lands with it)
      v.arrow(ctx.special, ax, ay, bx, by, ms * 0.85, arc * 0.6, c, 0.42);
      return ms * 0.85;
    }
    v.arrow(bolt ? 'proj_bolt' : 'proj_arrow', ax, ay, bx, by, ms, arc, trail, 1, () => impact(bx, by, bolt ? 0.55 : 0.5 + 0.1 * d.tier));
    if (d.skill === 'taishici' && ctx.extra.length) {
      // the arrow splits: violet arrows fan out to the other targets from a third of the way
      const sx = ax + (bx - ax) * 0.33;
      const sy = ay + (by - ay) * 0.33 - arc * 0.9;
      v.later(ms * 0.33, () => {
        v.fx('taishici', sx, sy, { dur: 220, s0: 0.3, s1: 0.45, rot: Math.atan2(by - ay, bx - ax) });
        const seen = new Set<string>();
        for (const t of ctx.extra) {
          const k = `${t.x},${t.y}`;
          if (seen.has(k)) continue;
          seen.add(k);
          const tx = this.view.px(t.x);
          const ty = this.view.py(t.y);
          v.arrow('proj_arrow', sx, sy, tx, ty, ms * 0.67, arc * 0.5, c, 1, () => impact(tx, ty, 0.45));
        }
      });
    }
    if (d.skill === 'xiahouyuan' && !sheet && !v.hasSheet('g_xiahouyuan') && this.nth(unit)) v.arrow('xiahouyuan', ax, ay, bx, by, ms * 0.6, 0, c, 0.3); // rapid-fire streak (no sheet)
    return ms;
  }

  /** Soldier-style attack by category: sword arc, spear line, cavalry streak, bow arrow, strategist burst. */
  private soldier(cat: Category, k: number, c: number, ax: number, ay: number, bx: number, by: number) {
    const v = this.v;
    const rot = Math.atan2(by - ay, bx - ax);
    const L = Math.hypot(bx - ax, by - ay);
    switch (cat) {
      case 'sword':
        v.fx('slash', bx, by, { dur: 170, rot, s0: 0.45 * k, s1: 0.65 * k, tint: c });
        v.sparks(bx, by, c, Math.round(3 * k), 70);
        break;
      case 'spear':
        v.fx('thrust', (ax + bx) / 2, (ay + by) / 2, { dur: 150, rot, s0: 0.5 * k, sx: L / (64 * 0.5 * k), tint: c, a0: 0.9 });
        v.fx('flash', bx, by, { dur: 60, s0: 0.35 * k, tint: c });
        break;
      case 'cavalry':
        v.fx('streak', bx, by, { dur: 140, rot, s0: 0.45 * k, s1: 0.6 * k, tint: c });
        v.sparks(bx, by, c, Math.round(2 * k), 60);
        break;
      case 'strategist':
        v.fx('burst', bx, by, { dur: 260, s0: 0.25 * k, s1: 0.5 * k, tint: c });
        v.fx('ring', bx, by, { dur: 260, s0: 0.1 * k, s1: 0.35 * k, tint: c, a0: 0.7 });
        v.sparks(bx, by, c, Math.round(3 * k), 60);
        break;
    }
  }

  // ---------------------------------------------------------------- skills

  private skill(e: Ev<'skill'>) {
    const v = this.v;
    const P = this.view.px;
    const Q = this.view.py;
    let x = P(e.x);
    let y = Q(e.y);
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i + 1 < (e.pts?.length ?? 0); i += 2) pts.push({ x: P(e.pts![i]), y: Q(e.pts![i + 1]) });
    const r = (e.r ?? 1) * (P(1) - P(0)); // tiles -> px
    const c = FX_COLOR[e.id.replace(SKILL_SUFFIX, '')] ?? 0xffffff;
    const key = this.skillKey(e);
    const sheet = !!key && v.hasSheet(key);
    this.skillBase(e, x, y, r, sheet);
    if (sheet && this.sheetSkill(e, key!, x, y, pts, r, c)) return;
    switch (e.id) {
      case 'caocao':
        v.fx('caocao', x, y - 18, { dur: 800, s0: 0.25, s1: 0.5, vy: -14, a0: 1, a1: 0 });
        v.fx('ring', x, y, { dur: 700, s0: 0.3, s1: 2.6, tint: c, a0: 0.8 });
        v.fx('ring', x, y, { dur: 700, delay: 160, s0: 0.3, s1: 2.2, tint: c, a0: 0.6 });
        for (const p of pts) v.fx('ring', p.x, p.y, { dur: 450, delay: 120, s0: 0.15, s1: 0.45, tint: c });
        break;
      case 'guanyu': {
        const t = pts[0] ?? { x, y };
        const rot = Math.atan2(t.y - y, t.x - x);
        v.fx('guanyu', (x + t.x) / 2, (y + t.y) / 2, { dur: 380, rot, s0: 0.45, s1: 0.95, a0: 1 });
        v.burst(t.x, t.y, c, 1.3);
        break;
      }
      case 'xiangyu': {
        // 역발산기개세: a wide crimson crescent toward the target, over his whole reach, on every hit
        const t = pts[0] ?? { x, y };
        const rot = Math.atan2(t.y - y, t.x - x);
        v.fx('guanyu', x + Math.cos(rot) * r * 0.5, y + Math.sin(rot) * r * 0.5, { dur: 300, rot, s0: 0.6, s1: 1.25, a0: 0.9, tint: c });
        v.burst(t.x, t.y, c, 1.1);
        break;
      }
      case 'lubu_charge': {
        pts.forEach((p, i) => v.fx('lubu', p.x, p.y, { dur: 360, delay: i * 70, s0: 0.45, s1: 0.55, a0: 0.85 })); // red horse afterimages
        v.chain(pts, c, 'lubu_charge', 70, 1.1);
        v.shake(160, 0.005);
        break;
      }
      case 'zhouyu':
        pts.forEach((p, i) =>
          this.v.later((i * 90) / this.timeScale, () =>
            v.projectile('zhouyu', p.x - 40, p.y - 70, p.x, p.y, 160 / this.timeScale, { s0: 0.7 }, c, () => {
              v.burst(p.x, p.y, c, 1.2);
              v.fx('fire', p.x, p.y, { dur: 420, s0: 0.6, s1: 0.9, vy: -12 });
            }),
          ),
        );
        break;
      case 'yisunsin': {
        // 천자총통: muzzle flash and smoke at the ship, a dark iron ball on a high arc, a boom of fire, smoke and dirt
        const u = this.view.unit(e.unit);
        const ax = u ? u.x + (u.left ? -10 : 10) : x - 50;
        const ay = u ? u.y - 14 : y - 50;
        const ms = CANNON_MS / this.timeScale;
        // the ball lands where its target will be (fast 몽고군 would be a tile past it)
        const lead = e.target !== undefined ? this.view.lead?.(e.target, ms) : undefined;
        if (lead) {
          x = P(lead.x);
          y = Q(lead.y);
        }
        v.fx('flash', ax, ay, { dur: 90, s0: 0.5, tint: 0xffc060 });
        v.fx('smoke', ax, ay, { dur: 600, s0: 0.3, s1: 0.75, a0: 0.8, vy: -18, normal: true });
        v.arrow('proj_cannon', ax, ay, x, y, ms, 40, -1, 1.5, () => {
          v.fx('burst', x, y, { dur: 260, s0: 0.3, s1: 0.75, tint: 0xff9a40 });
          v.fx('ring', x, y, { dur: 340, s0: 0.2, s1: (r * 2) / 96, tint: c, a0: 0.8 });
          for (let i = 0; i < (prefs.reduceFx ? 1 : 3); i++) v.fx('smoke', x + (i - 1) * 9, y - 4, { dur: 700, delay: i * 40, s0: 0.35, s1: 0.85, a0: 0.85, vy: -16, normal: true });
          v.sparks(x, y, 0x7a5a36, 14, 130, 480, 2, 260); // dirt clods
          v.sparks(x, y, 0x2a2a2e, 5, 90, 420, 2, 220);
          v.shake(140, 0.004);
        });
        break;
      }
      case 'yisunsin_charge':
        // 거북선 돌격: spray and dust along the run, the ship's wake as rings, a heavy ram
        pts.forEach((p, i) => {
          v.fx('smoke', p.x, p.y, { dur: 480, delay: i * 70, s0: 0.3, s1: 0.6, a0: 0.75, normal: true });
          v.later((i * 70) / this.timeScale, () => v.sparks(p.x, p.y, 0xcfe6ff, 7, 120, 380, 2, 240));
        });
        v.chain(pts, c, 'ring', 70, 0.9);
        v.fx('ring', x, y, { dur: 420, s0: 0.3, s1: 1.2, tint: 0xcfe6ff, a0: 0.7 });
        v.shake(180, 0.005);
        break;
      case 'zhugeliang':
        v.fx('zhugeliang', x, y, { dur: 800, s0: 0.2, s1: (r * 2) / 128, spin: 1.6, a0: 0.95, a1: 0 });
        v.fx('ring', x, y, { dur: 500, s0: 0.2, s1: (r * 2) / 96, tint: c, a0: 0.9 });
        if (!prefs.reduceFx) v.fx('flash', x, y, { dur: 70, s0: 1.4, tint: 0xffffff });
        for (const p of pts) v.fx('flash', p.x, p.y, { dur: 120, s0: 0.5, tint: c });
        break;
      case 'zhangfei':
        v.fx('zhangfei', x, y, { dur: 520, s0: 0.2, s1: (r * 2) / 128, a0: 0.95 });
        v.fx('ring', x, y, { dur: 420, delay: 80, s0: 0.2, s1: (r * 2) / 96, tint: c, a0: 0.7 });
        v.sparks(x, y, 0xb0a080, 14, 140, 420, 2, 120); // dust
        v.shake(180, 0.006);
        break;
      case 'zhaoyun': {
        const t = pts[0] ?? { x, y };
        const rot = Math.atan2(t.y - y, t.x - x);
        v.fx('zhaoyun', x + Math.cos(rot) * r * 0.5, y + Math.sin(rot) * r * 0.5, { dur: 220, rot, s0: 0.5, sx: r / 48, a0: 1 });
        v.sparks(t.x, t.y, c, 6, 100);
        break;
      }
      case 'sunce':
        v.burst(x, y, c, 1.3);
        v.fx('ring', x, y, { dur: 300, s0: 0.2, s1: 0.8, tint: c });
        break;
      case 'huangzhong':
        if (!prefs.reduceFx) v.fx('flash', x, y, { dur: 80, s0: 1.6 });
        v.burst(x, y, c, 1.4);
        v.fx('ring', x, y, { dur: 320, s0: 0.2, s1: 0.9, tint: c });
        break;
      case 'simayi':
        v.fx('ring', x, y, { dur: 500, s0: 0.2, s1: (r * 2) / 96, tint: c, a0: 0.8 });
        for (const p of pts) v.fx('simayi', p.x, p.y - 20, { dur: 800, s0: 0.5, s1: 0.6, vy: -8, a0: 1 });
        break;
      case 'luxun':
        for (let i = 0; i + 1 < pts.length; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          this.v.later((i * 70) / this.timeScale, () => v.projectile('luxun', a.x, a.y, b.x, b.y, 90 / this.timeScale, { s0: 0.6 }, c, () => v.burst(b.x, b.y, c, 0.7)));
        }
        if (pts[0]) v.burst(pts[0].x, pts[0].y, c, 0.8);
        break;
      case 'xiahoudun':
        if (!prefs.reduceFx) v.fx('flash', x, y, { dur: 60, s0: 1.2 });
        v.fx('xiahoudun', x, y, { dur: 420, s0: 0.45, s1: 0.7, a0: 1 });
        v.burst(x, y, c, 1.4);
        break;
      case 'ganning':
        v.fx('ganning', x, y - 8, { dur: 480, s0: 0.4, s1: 0.55 });
        v.fx('ring', x, y, { dur: 420, s0: 0.15, s1: 0.6, tint: c });
        break;
      case 'xuhuang':
        v.fx('xuhuang', x, y, { dur: 380, s0: 0.4, s1: 0.6 });
        v.sparks(x, y, c, 8, 120, 360, 2, 160);
        break;
      case 'pangtong': // 연환계: a chain between the linked enemies
        v.chain(pts, c, 'burst', 50, 0.7);
        break;
      case 'wenchou':
      case 'fazheng':
        v.burst(x, y, c, 1.2);
        v.fx('ring', x, y, { dur: 380, s0: 0.2, s1: (r * 2) / 96, tint: c, a0: 0.85 });
        if (e.id === 'fazheng') for (const p of pts) v.fx('flash', p.x, p.y, { dur: 100, s0: 0.4, tint: c });
        break;
      case 'jiangwei': {
        const t = pts[0] ?? { x, y };
        const rot = Math.atan2(t.y - y, t.x - x);
        v.fx('thrust', x + Math.cos(rot) * r * 0.5, y + Math.sin(rot) * r * 0.5, { dur: 260, rot, s0: 0.6, sx: r / 32, tint: c, a0: 1 });
        for (const p of pts) v.sparks(p.x, p.y, 0xdde6ff, 4, 90);
        v.shake(90, 0.003);
        break;
      }
      case 'jiaxu':
        for (let i = 0; i < (fewerFx() ? 2 : 5); i++)
          v.fx('smoke', x + Math.cos(i * 1.3) * r * 0.5, y + Math.sin(i * 1.3) * r * 0.4, { dur: 900, delay: i * 60, s0: 0.4, s1: 0.9, a0: 0.7, tint: c, normal: true });
        v.fx('ring', x, y, { dur: 600, s0: 0.2, s1: (r * 2) / 96, tint: c, a0: 0.7 });
        break;
      case 'sunshangxiang':
        for (const p of pts) v.fx('flash', p.x, p.y, { dur: 120, s0: 0.35, tint: c });
        v.fx('ring', x, y, { dur: 300, s0: 0.2, s1: 0.7, tint: c });
        break;
      case 'madai':
      case 'mateng':
        v.burst(x, y, c, 0.8);
        break;
      case 'gongsunzan':
        pts.forEach((p, i) => v.fx('gongsunzan', p.x, p.y, { dur: 420, delay: i * 80, s0: 0.45, s1: 0.5, vx: 60, a0: 0.9 }));
        v.chain(pts, c, 'burst', 80, 0.9);
        break;
      default:
        this.kitSkill(e, x, y, pts, r, c);
    }
  }

  /** A skill with its sheet: projectiles still fly (the sheet plays where they land), the rest by the sheet's use. */
  private sheetSkill(e: Ev<'skill'>, key: string, x: number, y: number, pts: P[], r: number, c: number): boolean {
    const v = this.v;
    const u = this.view.unit(e.unit);
    const from = u ? { x: u.x + (u.left ? -HAND_PX : HAND_PX), y: u.y - 8 } : undefined;
    const speed = this.timeScale;
    switch (e.id) {
      case 'zhouyu': // fire arrows rain in; each lands as a blast
        pts.forEach((p, i) =>
          v.later((i * 90) / speed, () => v.projectile('zhouyu', p.x - 40, p.y - 70, p.x, p.y, 160 / speed, { s0: 0.7 }, c, () => v.sheet(key, p.x, p.y - 6, { speed }))),
        );
        return true;
      case 'luxun': // the fire jumps between enemies
        for (let i = 0; i + 1 < pts.length; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          v.later((i * 70) / speed, () => v.projectile('luxun', a.x, a.y, b.x, b.y, 90 / speed, { s0: 0.6 }, c, () => v.sheet(key, b.x, b.y - 4, { speed, scale: 0.8 })));
        }
        if (pts[0]) v.sheet(key, pts[0].x, pts[0].y - 4, { speed });
        return true;
      case 'yisunsin': {
        // 천자총통: the iron ball flies on its arc; the boom is the sheet, with dirt and a shake
        const ax = u ? u.x + (u.left ? -10 : 10) : x - 50;
        const ay = u ? u.y - 14 : y - 50;
        const ms = CANNON_MS / speed;
        const lead = e.target !== undefined ? this.view.lead?.(e.target, ms) : undefined;
        const bx = lead ? this.view.px(lead.x) : x;
        const by = lead ? this.view.py(lead.y) : y;
        v.fx('flash', ax, ay, { dur: 90, s0: 0.5, tint: 0xffc060 });
        v.arrow('proj_cannon', ax, ay, bx, by, ms, 40, -1, 1.5, () => {
          this.playSheet(key, bx, by - 6, [], r);
          v.sparks(bx, by, 0x7a5a36, 10, 130, 480, 2, 260);
          v.shake(140, 0.004);
        });
        return true;
      }
      case 'lubu_charge':
      case 'yisunsin_charge':
      case 'gongsunzan': // a run: the sheet along the line, from the first point to the last
        if (pts.length > 1) this.playSheet(key, pts[0].x, pts[0].y, [pts[pts.length - 1]], r, pts[0]);
        else this.playSheet(key, x, y, pts, r, from);
        v.shake(140, 0.004);
        return true;
      case 'zhangfei':
      case 'xuchu':
        this.playSheet(key, x, y, pts, r);
        v.shake(160, 0.005);
        return true;
    }
    const k = KIT.get(e.id.replace(SKILL_SUFFIX, ''));
    if (k?.kind === 'mine' && e.id.endsWith('_boom')) v.shake(140, 0.004);
    if (k?.kind === 'bolts') v.shake(80, 0.002);
    const m = SHEET[key];
    // line skills of the kits: aimed from the general through the targets
    if (m.use === 'aim') return this.playSheet(key, x, y, pts.length ? [pts[pts.length - 1]] : [], r, from ?? { x, y });
    // a skill centred on the general himself (조조's 호령, a kit / 각성 aura): a ground aura sits on his feet
    const self = u && Math.hypot(x - u.x, y - u.y) < 8 ? u : undefined;
    return this.playSheet(key, x, y, pts, r, from, 0, self);
  }

  /**
   * What every general skill gets on top of its own effect: the hit-area outline of an area skill, and by rarity a
   * glow (전설) or a bigger glow + flash + shake (고대). Soldiers and 영웅 stay small and clean; the element's color
   * is the same for the outline, the glow and the skill name.
   */
  private skillBase(e: Ev<'skill'>, x: number, y: number, r: number, sheet = false) {
    const v = this.v;
    const u = this.view.unit(e.unit);
    const lvl = rarityLevel(u?.def.tier ?? 0);
    const base = e.id.replace(SKILL_SUFFIX, '');
    const col = elementColor(e.id, u?.def.category) ?? FX_COLOR[base] ?? 0xffffff;
    const kit = KIT.get(base);
    const area = AREA_SKILLS.has(base) || kit?.kind === 'cloud' || kit?.kind === 'rain' || kit?.kind === 'mine' || kit?.kind === 'smoke' || !!kit?.fx?.area;
    if (area && r >= 20 && !e.id.endsWith('_hit') && !(kit?.kind === 'mine' && !e.id.endsWith('_boom'))) v.outline(x, y, r, col, 380 + 120 * lvl);
    if (lvl < 2 || e.id === 'caocao') return;
    if (sheet) {
      // the sheet carries the glow / ring of its rarity: only the 고대 flash and shake on top
      if (lvl === 3) {
        if (!prefs.reduceFx) v.fx('flash', x, y, { dur: 70, s0: 0.9, tint: 0xffffff, a0: 0.7 });
        v.shake(110, 0.003);
      }
      return;
    }
    const k = Math.min(2.2, Math.max(0.9, (r || 40) / 48)) * (lvl === 3 ? 1.25 : 1);
    v.fx('burst', x, y, { dur: 340 + 100 * lvl, s0: 0.3 * k, s1: (lvl === 3 ? 1.3 : 0.9) * k, tint: col, a0: lvl === 3 ? 0.7 : 0.55 });
    v.fx('ring', x, y, { dur: 420, s0: 0.2, s1: (lvl === 3 ? 1.1 : 0.8) * k, tint: col, a0: 0.8 });
    v.sparks(x, y, col, lvl === 3 ? 12 : 6, 100 * k, 420);
    if (lvl === 3) {
      if (!prefs.reduceFx) v.fx('flash', x, y, { dur: 70, s0: 1.1 * k, tint: 0xffffff, a0: 0.8 });
      v.shake(110, 0.003);
    }
  }

  /** A 무기 각성 skill went off: the biggest one (a soft screen pulse and a heavier shake, both off with 효과 줄이기 / 화면 번쩍임 줄이기). */
  awakened(x: number, y: number, skill: string, cat: Category) {
    if (!this.v.ready) return;
    const v = this.v;
    const col = elementColor(skill, cat) ?? FX_COLOR[skill] ?? 0xffd76a;
    // the general's own full signature, bigger (else the shared one of the weapon's kind)
    const own = `g_${skill}_awk`;
    const key = v.hasSheet(own) ? own : AWK_SHEET.get(skill);
    if (key && v.hasSheet(key)) {
      v.sheet(key, x, y, { scale: 1.1, speed: this.timeScale });
      v.sparks(x, y, 0xffd76a, 8, 140, 520);
      v.shake(170, 0.005);
      screenPulse('#fff2cc');
      return;
    }
    v.fx('burst', x, y, { dur: 520, s0: 0.5, s1: 2.0, tint: col, a0: 0.75 });
    v.fx('ring', x, y, { dur: 560, s0: 0.2, s1: 1.7, tint: 0xffd76a, a0: 0.9 });
    v.fx('ring', x, y, { dur: 560, delay: 120, s0: 0.2, s1: 1.3, tint: col, a0: 0.7 });
    v.sparks(x, y, 0xffd76a, 16, 140, 520);
    v.shake(170, 0.005);
    screenPulse('#fff2cc');
  }

  /** 조선 / 일본 skills (config/kits.ts): the effect from what the skill is, with the shared atlas frames and code particles. */
  private kitSkill(e: Ev<'skill'>, x: number, y: number, pts: { x: number; y: number }[], r: number, c: number) {
    const v = this.v;
    const low = prefs.reduceFx;
    const m = /^(\w+?)(?:_(hit|boom|\d))?$/.exec(e.id);
    const k: Kit | undefined = m ? KIT.get(m[1]) : undefined;
    if (!k) return;
    const ring = (rx: number, ry: number, rad: number, a = 0.8, dur = 420) => v.fx('ring', rx, ry, { dur, s0: 0.2, s1: Math.max(0.4, (rad * 2) / 96), tint: elementColor(e.id) ?? c, a0: a });
    const origin = this.view.unit(e.unit);
    switch (k.kind) {
      case 'cloud':
        // 안개 독운: the first puff; the cloud itself is drawn by ambient() while the zone lasts
        for (let i = 0; i < (low ? 2 : 5); i++) v.fx('smoke', x + Math.cos(i * 1.3) * r * 0.5, y + Math.sin(i * 1.3) * r * 0.4, { dur: 800, delay: i * 60, s0: 0.4, s1: 0.9, a0: 0.7, tint: c, normal: true });
        ring(x, y, r, 0.6, 500);
        return;
      case 'rain':
        if (e.id.endsWith('_hit')) {
          // 화차 화살비: a few fire arrows fall on the marked circle, one barrage
          for (let i = 0; i < (low ? 2 : 4); i++) {
            const ax = x + Math.cos(i * 2.1 + x) * r * 0.55;
            const ay = y + Math.sin(i * 2.1 + y) * r * 0.4;
            v.arrow('proj_arrow', ax - 14, ay - 60, ax, ay, 150 / this.timeScale, 6, c, 0.8, () => v.tap(ax, ay, c, 1.2));
          }
          v.fx('fire', x, y, { dur: 300, s0: 0.35, s1: 0.55, a0: 0.8, vy: -10 });
        } else ring(x, y, r, 0.9, 900); // the mark
        return;
      case 'mine':
        if (e.id.endsWith('_boom')) {
          v.fx('burst', x, y, { dur: 280, s0: 0.35, s1: 0.8, tint: 0xff9a40 });
          ring(x, y, r, 0.9, 360);
          v.fx('fire', x, y - 4, { dur: 420, s0: 0.5, s1: 0.8, vy: -14 });
          v.sparks(x, y, 0x3a3a40, low ? 6 : 12, 140, 460, 2, 240); // iron shards
          v.shake(140, 0.004);
        } else {
          v.fx('flash', x, y, { dur: 160, s0: 0.3, tint: c });
          ring(x, y, 0.5, 0.6, 300);
        }
        return;
      case 'smoke':
      case 'decoy':
        for (let i = 0; i < (low ? 2 : 4); i++) v.fx('smoke', x + (i - 1.5) * 8, y - 2, { dur: 600, delay: i * 40, s0: 0.3, s1: 0.8, a0: 0.8, tint: k.kind === 'smoke' ? 0xcfcfd8 : c, normal: true });
        ring(x, y, r, 0.7, 400);
        for (const p of pts) v.sparks(p.x, p.y, c, 3, 70);
        return;
      case 'bolts':
        // 낙뢰 / 삼시: a white bolt falls on every struck enemy, the jumps joined by sparks
        pts.forEach((p, i) => {
          v.fx('flash', p.x, p.y - 8, { dur: 120, delay: i * 50, s0: 0.5, tint: 0xffffff });
          v.fx('streak', p.x, p.y - 26, { dur: 160, delay: i * 50, rot: Math.PI / 2, s0: 0.6, s1: 0.9, tint: c });
        });
        v.chain(pts, c, 'spark', 40, 0.7);
        v.shake(80, 0.002);
        return;
    }
    // fx / volley / cycle: by the pieces of the effect
    const fx = k.kind === 'cycle' ? k.cycle![Number(m![2])] ?? {} : (k.fx ?? {});
    if (fx.line) {
      const from = origin ? { x: origin.x, y: origin.y - 10 } : undefined;
      const chain = from ? [from, ...pts] : pts;
      v.chain(chain, c, k.skill.includes('총') || k.skill.includes('포') || k.id === 'gimsimin' ? 'burst' : 'streak', 40, 0.7);
      for (const p of pts) v.sparks(p.x, p.y, c, 3, 80);
    }
    if (fx.area) {
      v.fx('burst', x, y, { dur: 240, s0: 0.25, s1: 0.5 + fx.area.r * 0.2, tint: c });
      ring(x, y, fx.area.r * (this.view.px(1) - this.view.px(0)), 0.8, 360);
    }
    if (fx.chain) v.chain([{ x, y }, ...pts], c, 'spark', 60, 0.7);
    if (fx.multi && !fx.line && !fx.area) pts.forEach((p, i) => v.fx('slash', p.x, p.y, { dur: 150, delay: i * 70, s0: 0.4, s1: 0.55, tint: c }));
    if (fx.burn) v.fx('fire', x, y, { dur: 380, s0: 0.4, s1: 0.6, vy: -12, a0: 0.8 });
    if (fx.aura || (fx.slow && fx.slow.r) || (fx.brk && fx.brk.r)) ring(x, y, (fx.aura ? 2.5 : (fx.slow?.r ?? fx.brk?.r ?? 1.5)) * (this.view.px(1) - this.view.px(0)), 0.6, 600);
    if (fx.knock) v.shake(70, 0.002);
  }

  private bonus(e: Ev<'bonus'>) {
    const x = this.view.px(e.x);
    const y = this.view.py(e.y);
    if (this.v.hasSheet('g_lusu')) this.v.sheet('g_lusu', x, y - 6, { speed: this.timeScale });
    else this.v.fx('lusu', x, y - 10, { dur: 800, s0: 0.5, s1: 0.6, vy: -16, a0: 1 });
    for (let i = 0; i < (fewerFx() ? 3 : 6); i++) {
      this.v.fx('coin', x + (i - 2.5) * 6, y - 14, { dur: 700, delay: i * 50, s0: 0.6, vy: -40 - i * 4, vx: (i - 2.5) * 10 });
    }
  }

  // ---------------------------------------------------------------- ambient (state driven)

  ambient(now: number, s: SimState, unitPos: (id: number) => { x: number; y: number; feet: number; body: number; def: UnitDef } | undefined) {
    if (!this.v.ready) return;
    const v = this.v;
    const every = (key: string, ms: number) => {
      const t = this.nextAmbient.get(key) ?? 0;
      if (now < t) return false;
      this.nextAmbient.set(key, now + ms * (fewerFx() ? 2 : 1));
      return true;
    };
    for (const u of s.units) {
      if (u.cell < 0) continue;
      const p = unitPos(u.id);
      if (!p?.def.skill) continue;
      // the auras: their sheet now and then (the petals / wind / page below stay)
      if (['liubei', 'guojia', 'lumeng', 'xunyu', 'huaxiong'].includes(p.def.skill) && v.hasSheet('g_' + p.def.skill) && every('as' + u.id, 2600)) v.sheet('g_' + p.def.skill, p.x, p.y, { alpha: 0.85, on: p }); // (a ground aura: on his feet)
      switch (p.def.skill) {
        case 'liubei':
          if (every('lb' + u.id, 380)) v.fx('liubei', p.x + (Math.random() - 0.5) * 40, p.y - 22, { dur: 1400, s0: 0.5, vx: 8, vy: 14, spin: 2, a0: 0.9, a1: 0 });
          break;
        case 'guojia':
          if (every('gj' + u.id, 600)) v.fx('guojia', p.x, p.y - 6, { dur: 1200, s0: 0.35, s1: 0.6, spin: 2.2, a0: 0.4, a1: 0 });
          break;
        case 'lumeng':
          if (every('lm' + u.id, 1000)) {
            const k = Math.min(1, Math.max(0, s.round - (u.born ?? s.round)) / 30);
            v.fx('lumeng', p.x + 12, p.y - 26, { dur: 1000, s0: 0.45, s1: 0.5, vy: -6, a0: 0.35 + 0.65 * k, a1: 0 });
          }
          break;
      }
    }
    // 조선 / 일본: the lingering ones (독 안개, the marked rain, a planted mine)
    (s.zones ?? []).forEach((z, i) => {
      const k = KIT.get(z.id);
      const c = FX_COLOR[z.id] ?? 0xffffff;
      const R = z.r * (this.view.px(1) - this.view.px(0));
      const x = this.view.px(z.x);
      const y = this.view.py(z.y);
      const ec = elementColor(z.id) ?? c;
      // lingering zones: semi-transparent and on the ground (under units and enemies), with a faint outline of the area
      if (z.k === 'cloud' && every('zc' + i + ':' + z.x, 350)) v.fx('smoke', x + (Math.random() - 0.5) * R, y + (Math.random() - 0.5) * R * 0.6, { dur: 900, s0: 0.4, s1: 0.8, a0: 0.32, tint: ec, normal: true, depth: LINGER_DEPTH });
      else if (z.k === 'rain' && z.at !== undefined && s.tick < z.at && every('zr' + i + ':' + z.x, 300)) v.fx('ring', x, y, { dur: 300, s0: 0.2, s1: Math.max(0.4, (R * 2) / 96), tint: ec, a0: 0.5, depth: LINGER_DEPTH });
      else if (z.k === 'mine' && every('zm' + i + ':' + z.x, 500)) v.fx('flash', x, y, { dur: 200, s0: 0.2, tint: k ? 0xffa040 : c, a0: 0.4, depth: LINGER_DEPTH });
      if ((z.k === 'cloud' || z.k === 'rain') && every('zo' + i + ':' + z.x, 650)) v.outline(x, y, R, ec, 700, 0.45);
    });
    s.fires.forEach((f, i) => {
      if (!every('fire' + i + ':' + f.x + ',' + f.y, 150)) return;
      const R = f.r * (this.view.px(1) - this.view.px(0));
      v.fx('fire', this.view.px(f.x) + (Math.random() - 0.5) * R, this.view.py(f.y) + (Math.random() - 0.5) * R * 0.6, { dur: 420, s0: 0.45, s1: 0.7, vy: -14, a0: 0.5, depth: LINGER_DEPTH });
    });
    if (this.nextAmbient.size > 400) this.nextAmbient.clear();
  }
}
