// 무기 각성 on the field (visual only, driven by the sim's 'awaken' / 'awkSkill' / 'shot' events):
//   awakening  the weapon appears big over the general, flies onto him, a golden flash, "<장수> — <무기>!" (~1.5 s)
//   spirits    each awakened skill: a big translucent golden weapon spirit doing the skill's motion (slash, pierce,
//              whirlwind, chain lightning, arrows...), at most MAX_SPIRITS at once (more: a trail instead); other
//              players' generals get smaller ones. The effects themselves are drawn in code.
//   trails     an awakened general's normal attacks leave a streak in the weapon's color
import Phaser from 'phaser';
import type { Awaken } from '../../config/weapons';
import { ICON_PX, onWeaponArt, weaponBadge, weaponColorNum, weaponIcon } from './weaponArt';
import { spiritMotion, type SpiritMotion } from './weaponText';
import { prefs } from './prefs';

const MAX_SPIRITS = 6;
const GOLD = 0xffd76a;
type P = { x: number; y: number };

interface Spirit {
  img: Phaser.GameObjects.Image;
  motion: SpiritMotion;
  t0: number;
  dur: number;
  from: P;
  to: P;
  pts: P[];
  size: number; // px: the spirit's length
  color: number;
}

export class WeaponFx {
  private g: Phaser.GameObjects.Graphics;
  private spirits: Spirit[] = [];
  private trails: { x0: number; y0: number; x1: number; y1: number; color: number; t0: number; dur: number }[] = [];
  private bolts: { pts: P[]; t0: number; dur: number; color: number }[] = [];
  private flashes: { x: number; y: number; t0: number; dur: number; r: number }[] = [];
  private shows: { img: Phaser.GameObjects.Image; text: Phaser.GameObjects.Text; t0: number; at: () => P | null; start: P; done: boolean }[] = [];

  constructor(
    private scene: Phaser.Scene,
    private T: number,
  ) {
    this.g = scene.add.graphics().setDepth(26).setBlendMode(Phaser.BlendModes.ADD);
    onWeaponArt(() => {
      for (const k of scene.textures.getTextureKeys()) if (k.startsWith('wpn')) (scene.textures.get(k) as Phaser.Textures.CanvasTexture).refresh?.();
    });
  }

  /** The textures of a weapon: 'wpn_<id>' (the icon) and 'wpnb_<id>' (the badge). */
  keys(id: string): { icon: string; badge: string } {
    const icon = `wpn_${id}`;
    const badge = `wpnb_${id}`;
    const tx = this.scene.textures;
    if (!tx.exists(icon)) tx.addCanvas(icon, weaponIcon(id));
    if (!tx.exists(badge)) tx.addCanvas(badge, weaponBadge(id));
    return { icon, badge };
  }

  /** The awakening moment over a general (at(): where he is now; null when gone). */
  awaken(a: Awaken, name: string, start: P, at: () => P | null, now: number) {
    const { icon } = this.keys(a.id);
    const img = this.scene.add.image(start.x, start.y - this.T * 1.6, icon).setDepth(40).setAlpha(0);
    const text = this.scene.add
      .text(start.x, start.y - this.T, `${name} — ${a.weapon}!`, { fontSize: '15px', fontStyle: 'bold', color: '#ffe58a', stroke: '#2a1600', strokeThickness: 4 })
      .setOrigin(0.5, 1)
      .setDepth(41)
      .setAlpha(0);
    this.shows.push({ img, text, t0: now, at, start, done: false });
  }

  /** An awakened skill: its spirit (or a trail when MAX_SPIRITS are already up). */
  skill(a: Awaken, ranged: boolean, from: P, to: P, pts: P[], mine: boolean, now: number) {
    const color = weaponColorNum(a);
    if (this.spirits.length >= MAX_SPIRITS || prefs.reduceFx) {
      this.trail(from, to, color, now, 260);
      return;
    }
    const motion = spiritMotion(a, ranged);
    const { icon } = this.keys(a.id);
    const size = this.T * (mine ? 2.1 : 1.4);
    const img = this.scene.add.image(to.x, to.y, icon).setDepth(27).setBlendMode(Phaser.BlendModes.ADD).setTint(GOLD).setAlpha(0);
    img.setScale(size / ICON_PX);
    const dur = { chain: 600, pierce: 420, whirl: 700, slash: 420, volley: 600, combo: 520, flame: 600, seal: 650, rally: 750 }[motion];
    this.spirits.push({ img, motion, t0: now, dur, from, to, pts, size, color });
    if (motion === 'chain') this.bolts.push({ pts: [to, ...pts], t0: now + 120, dur: 380, color: 0xfff3b0 });
  }

  /** A normal attack's streak in the weapon's color. */
  trail(from: P, to: P, color: number, now: number, dur = 150) {
    if (this.trails.length > 120) this.trails.shift();
    this.trails.push({ x0: from.x, y0: from.y, x1: to.x, y1: to.y, color, t0: now, dur });
  }

  update(now: number) {
    const g = this.g;
    g.clear();
    // trails
    this.trails = this.trails.filter((t) => {
      const k = (now - t.t0) / t.dur;
      if (k >= 1) return false;
      const a = 1 - k;
      g.lineStyle(5, t.color, 0.25 * a).lineBetween(t.x0, t.y0, t.x1, t.y1);
      g.lineStyle(2, t.color, 0.9 * a).lineBetween(t.x0 + (t.x1 - t.x0) * k * 0.6, t.y0 + (t.y1 - t.y0) * k * 0.6, t.x1, t.y1);
      return true;
    });
    // chain lightning
    this.bolts = this.bolts.filter((b) => {
      const k = (now - b.t0) / b.dur;
      if (k >= 1) return false;
      if (k < 0) return true;
      const a = 1 - k;
      for (let i = 1; i < b.pts.length; i++) {
        const p = b.pts[i - 1];
        const q = b.pts[i];
        const seg: P[] = [p];
        for (let j = 1; j < 5; j++) {
          const f = j / 5;
          seg.push({ x: p.x + (q.x - p.x) * f + (Math.random() - 0.5) * 10, y: p.y + (q.y - p.y) * f + (Math.random() - 0.5) * 10 });
        }
        seg.push(q);
        g.lineStyle(5, GOLD, 0.3 * a).strokePoints(seg);
        g.lineStyle(2, b.color, a).strokePoints(seg);
      }
      return true;
    });
    // golden flashes
    this.flashes = this.flashes.filter((f) => {
      const k = (now - f.t0) / f.dur;
      if (k >= 1) return false;
      g.fillStyle(0xfff1a8, 0.55 * (1 - k)).fillCircle(f.x, f.y, f.r * (0.4 + 0.8 * k));
      g.lineStyle(3, GOLD, 0.9 * (1 - k)).strokeCircle(f.x, f.y, f.r * (0.5 + 1.1 * k));
      return true;
    });
    // spirits
    this.spirits = this.spirits.filter((s) => {
      const k = (now - s.t0) / s.dur;
      if (k >= 1) {
        s.img.destroy();
        return false;
      }
      this.moveSpirit(s, Math.max(0, k), now);
      return true;
    });
    // awakening moments
    this.shows = this.shows.filter((s) => {
      const k = (now - s.t0) / 1500;
      const at = s.at() ?? s.start;
      if (k >= 1) {
        s.img.destroy();
        s.text.destroy();
        return false;
      }
      const big = (this.T * 2.4) / ICON_PX;
      const small = (this.T * 0.4) / ICON_PX;
      if (k < 0.3) {
        // appears big over him, a slow turn
        const f = k / 0.3;
        s.img.setPosition(at.x, at.y - this.T * 1.6).setScale(big * (0.6 + 0.4 * f)).setAlpha(f).setAngle(-20 + 20 * f);
      } else if (k < 0.6) {
        // flies down onto him, shrinking
        const f = (k - 0.3) / 0.3;
        const e = f * f;
        s.img.setPosition(at.x, at.y - this.T * 1.6 * (1 - e)).setScale(big + (small - big) * e).setAlpha(1).setAngle(0);
      } else {
        if (!s.done) {
          s.done = true;
          this.flashes.push({ x: at.x, y: at.y, t0: now, dur: 600, r: this.T * 0.9 });
          if (!prefs.reduceFx) this.scene.cameras.main.flash(120, 255, 220, 120, false);
        }
        s.img.setPosition(at.x, at.y).setAlpha(Math.max(0, 1 - (k - 0.6) / 0.15));
      }
      const tk = Math.max(0, (k - 0.55) / 0.45);
      s.text.setPosition(at.x, at.y - this.T * 0.7 - 16 * tk).setAlpha(k < 0.55 ? 0 : tk < 0.75 ? 1 : 1 - (tk - 0.75) / 0.25);
      return true;
    });
  }

  private moveSpirit(s: Spirit, k: number, now: number) {
    const g = this.g;
    const img = s.img;
    const fadeIn = Math.min(1, k / 0.15);
    const fadeOut = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
    const alpha = 0.6 * fadeIn * fadeOut;
    const ang = Math.atan2(s.to.y - s.from.y, s.to.x - s.from.x);
    const deg = (r: number) => (r * 180) / Math.PI + 45; // the art points to the top right
    switch (s.motion) {
      case 'pierce': {
        // thrusts from the general through the target and on along the line
        const len = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y) + this.T * 2;
        const e = Math.min(1, k * 1.4);
        const x = s.from.x + Math.cos(ang) * len * e;
        const y = s.from.y + Math.sin(ang) * len * e;
        img.setPosition(x, y).setAngle(deg(ang)).setAlpha(alpha);
        g.lineStyle(this.T * 0.22, GOLD, 0.35 * fadeOut).lineBetween(s.from.x, s.from.y, x, y);
        break;
      }
      case 'whirl': {
        // spins twice around the target
        const a = k * Math.PI * 4;
        const r = this.T * 0.7;
        img.setPosition(s.to.x + Math.cos(a) * r, s.to.y + Math.sin(a) * r * 0.6).setAngle(deg(a + Math.PI / 2)).setAlpha(alpha);
        g.lineStyle(4, GOLD, 0.4 * fadeOut).beginPath();
        g.arc(s.to.x, s.to.y, r * 1.3, a - 1.6, a, false);
        g.strokePath();
        break;
      }
      case 'slash': {
        // one big arc over the target
        const a = -2.2 + k * 2.8;
        const r = this.T * 0.6;
        img.setPosition(s.to.x + Math.cos(a) * r, s.to.y - this.T * 0.2 + Math.sin(a) * r).setAngle(deg(a + Math.PI / 2)).setAlpha(alpha);
        g.lineStyle(6, GOLD, 0.45 * fadeOut).beginPath();
        g.arc(s.to.x, s.to.y - this.T * 0.2, r * 1.2, -2.2, a, false);
        g.strokePath();
        break;
      }
      case 'combo': {
        // two quick crossing slashes
        const half = k < 0.5;
        const f = half ? k / 0.5 : (k - 0.5) / 0.5;
        const d = this.T * 0.8;
        const sx = half ? -d : d;
        img.setPosition(s.to.x + sx * (1 - 2 * f), s.to.y - d + 2 * d * f).setAngle(half ? 135 : 225).setAlpha(alpha);
        g.lineStyle(4, GOLD, 0.5 * fadeOut).lineBetween(s.to.x - d, s.to.y - d, s.to.x + d * (half ? 2 * f - 1 : 1), s.to.y - d + 2 * d * (half ? f : 1));
        break;
      }
      case 'volley': {
        // a rain of spirit arrows onto the target
        img.setPosition(s.to.x, s.to.y - this.T * (1.4 - 1.2 * k)).setAngle(135).setAlpha(alpha);
        for (let i = 0; i < 4; i++) {
          const f = (k * 1.6 - i * 0.15) % 1;
          if (f < 0) continue;
          const x = s.to.x + (i - 1.5) * this.T * 0.3;
          g.lineStyle(3, GOLD, 0.7 * fadeOut).lineBetween(x, s.to.y - this.T * 1.4 * (1 - f), x + 3, s.to.y - this.T * 1.4 * (1 - f) + this.T * 0.35);
        }
        break;
      }
      case 'chain': {
        // hovers over the first target, crackling (the lightning is drawn in bolts)
        img.setPosition(s.to.x + Math.sin(now / 30) * 2, s.to.y - this.T * 0.8).setAngle(deg(-Math.PI / 2)).setAlpha(alpha);
        break;
      }
      case 'flame': {
        // slams down, the ground flares
        const f = Math.min(1, k / 0.35);
        img.setPosition(s.to.x, s.to.y - this.T * 1.2 * (1 - f)).setAngle(225).setAlpha(alpha);
        if (k > 0.35) g.fillStyle(0xff8a3a, 0.35 * fadeOut).fillEllipse(s.to.x, s.to.y, this.T * 1.6 * (k - 0.2), this.T * 0.7 * (k - 0.2));
        break;
      }
      case 'seal': {
        // rises over the target, a gold sigil ring sinks onto the enemies
        img.setPosition(s.to.x, s.to.y - this.T * (0.6 + 0.6 * k)).setAngle(-45 + 90 * k).setAlpha(alpha);
        g.lineStyle(3, GOLD, 0.6 * fadeOut).strokeEllipse(s.to.x, s.to.y, this.T * 2.2 * (1 - 0.4 * k), this.T * 0.9 * (1 - 0.4 * k));
        for (const p of s.pts) g.fillStyle(GOLD, 0.5 * fadeOut).fillCircle(p.x, p.y, 3);
        break;
      }
      case 'rally': {
        // rises over the general himself, rays of light
        img.setPosition(s.from.x, s.from.y - this.T * (0.5 + 0.9 * k)).setAngle(-45).setAlpha(alpha);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4 + k;
          g.lineStyle(2, GOLD, 0.5 * fadeOut).lineBetween(s.from.x, s.from.y, s.from.x + Math.cos(a) * this.T * 1.4 * k, s.from.y + Math.sin(a) * this.T * 1.4 * k);
        }
        break;
      }
    }
  }
}
