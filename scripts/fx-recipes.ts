// Skill VFX recipes (sa-fx@1, the format of sprite-aligner: _tools/sprite-aligner/docs/fx-format.md), our own designs:
// one per general skill (by what it looks like, docs/generals.md), the extra phases (charges, rain hits, mine booms,
// 풍림화산), 무기 각성, 조합 and the bosses' moves. Element colors are fixed (fire red-orange, lightning blue-white,
// poison green, ice cyan, strategy ink black / gold); the rest take the general's own color. Size by rarity: 영웅 small
// and clean, 전설 bigger with a glow, 고대 and 각성 the biggest.
//   npx tsx scripts/fx-recipes.ts      -> art/fx-recipes/<key>.safx.json + index.json   (then scripts/build-fx.mjs)
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { GENERALS } from '../config/balance';
import { GENERAL_TEXT } from '../config/generalText';
import { KIT } from '../config/kits';
import { ELEMENT_OF, FX_COLOR, KIT_ELEMENT, type Element } from '../src/game/fxcolors';

type K = [number, number, string?][];
type Layer = Record<string, unknown>;
type R = 1 | 2 | 3 | 4; // 영웅, 전설, 고대, 각성

/** How the game places a sheet: at the event point, aimed from the caster toward the first target, on each target. */
type Use = 'at' | 'aim' | 'each' | 'swing'; // swing: a slash at the target, turned toward it
interface Entry { key: string; label: string; group: string; use: Use; reach: number; recipe: Record<string, unknown> }

// ---------------------------------------------------------------- colors
const PAL: Record<Element, string[]> = {
  fire: ['#5a0e08', '#b8261a', '#ff6a2a', '#ffb347', '#fff1c2'],
  lightning: ['#1c2a6e', '#4a7cff', '#9cc8ff', '#cfe8ff', '#ffffff'],
  poison: ['#16380f', '#2f7d25', '#5ad84a', '#c8ff9a'],
  ice: ['#0c3a4a', '#2aa9c9', '#6fe3ff', '#effdff'],
  ink: ['#0b0b10', '#2a2630', '#8a6a28', '#e0b84a', '#fff0b8'],
};
const GOLD = ['#5a3a06', '#b8860f', '#ffd76a', '#fff3c4', '#ffffff'];
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const mix = (c: number, to: number, t: number) => {
  const ch = (s: number) => Math.round(((c >> s) & 255) * (1 - t) + ((to >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
/** Dark → bright bands from one color: shadow, deep, the color, light, near white. */
const ramp = (c: number) => [hex(mix(c, 0, 0.72)), hex(mix(c, 0, 0.38)), hex(c), hex(mix(c, 0xffffff, 0.5)), hex(mix(c, 0xffffff, 0.85))];
const elementOf = (id: string): Element | undefined => ELEMENT_OF[id] ?? KIT_ELEMENT[KIT.get(id)?.kind ?? ''];

// ---------------------------------------------------------------- building blocks
const SIZE = { 1: 48, 2: 64, 3: 96, 4: 96 } as const;
const FRAMES = { 1: 10, 2: 12, 3: 14, 4: 16 } as const;
const ks = (...k: K): K => {
  const m = new Map<number, [number, number, string?]>();
  for (const x of k) m.set(Math.round(x[0]), [Math.round(x[0]), +x[1].toFixed(3), ...(x[2] ? [x[2]] : [])] as [number, number, string?]);
  return [...m.values()].sort((a, b) => a[0] - b[0]);
};
const fade = (F: number, from = 0.5): K => ks([Math.round(F * from), 1], [F - 1, 0, 'in']);
/** px at 64 → px at this size */
const px = (r: R, v: number) => Math.max(1, Math.round((v * SIZE[r]) / 64));

function recipe(name: string, r: R, layers: Layer[], palette: string[], o: { impact?: number; blend?: 'add' | 'normal'; frames?: number; size?: number; loop?: boolean } = {}) {
  const F = o.frames ?? FRAMES[r];
  return {
    format: 'sa-fx@1', name, size: o.size ?? SIZE[r], frames: F, fps: 24, loop: !!o.loop, blend: o.blend ?? 'add',
    impactFrame: o.impact ?? 3, seed: Math.abs([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 997, palette,
    // normal blend (opaque pixel art, readable on the bright maps): a glow keeps only its bright core
    layers: layers.map((L) => (o.blend === 'normal' && L.type === 'glow' ? { ...L, cutoff: 0.6 } : L)).map((L) => (L.opacity !== undefined || o.loop ? L : { ...L, opacity: fade(F) })),
  };
}

/** Rarity extras under the main shape: 전설+ a soft glow at the impact, 고대+ an expanding ring and more sparks. */
function extras(r: R, imp: number, F: number, y = 0.5): Layer[] {
  const L: Layer[] = [];
  if (r >= 2) L.push({ type: 'glow', y, radius: px(r, r >= 3 ? 22 : 16), power: 2, strength: ks([0, 0], [imp, r >= 3 ? 0.85 : 0.65, 'out'], [F - 1, 0]), cutoff: 0.2 });
  if (r >= 3) L.push({ type: 'ring', y, radius: ks([imp - 1, px(r, 4)], [F - 2, px(r, 28), 'out']), thick: 1, opacity: ks([imp - 1, 0], [imp, 1], [F - 1, 0]), cutoff: 0.5 });
  return L;
}
const sparks = (r: R, o: Layer = {}): Layer => ({ type: 'sparks', count: [6, 6, 10, 14, 18][r], start: 2, life: 6, outward: true, w: px(r, 10), h: px(r, 8), speed: 1.4 * (0.7 + r * 0.25), drag: 0.1, shape: 'streak', stretch: 2.5, ...o });

// slash: a crescent toward the right (the game turns it toward the target)
function slash(r: R, o: { rot?: number; aspect?: number; shape?: string; cross?: boolean; thick?: number; heavy?: boolean } = {}) {
  const F = FRAMES[r], imp = 3, t = px(r, (o.thick ?? 10) * (o.heavy ? 1.3 : 1));
  const arc = (rot: number, delay = 0, sweep = 160): Layer => ({
    type: 'slash', y: 0.5, radius: px(r, 24), aspect: o.aspect ?? 0.5, start: -80, sweep, rot, taper: 1.1, shape: o.shape ?? 'crescent',
    head: ks([0, 0], [delay, 0], [delay + imp, 1.05, 'out'], [F - 1, 1.4]), tail: ks([0, 0.3], [delay + imp, 0.8], [F - 1, 0.3]),
    thick: ks([0, 1], [delay, Math.max(1, t * 0.4)], [delay + imp, t, 'out'], [F - 1, 1]),
  });
  const main = o.cross ? [arc(-40 + (o.rot ?? 0)), arc(40 + (o.rot ?? 0), 2, -160)] : [arc(o.rot ?? 0)];
  return { layers: [...extras(r, imp, F), ...main, sparks(r, { x: 0.62 })], imp };
}

// thrust: a straight line to the right, a flash at the tip
function thrust(r: R, o: { long?: boolean; count?: number; tip?: boolean } = {}) {
  const F = FRAMES[r], imp = 2;
  return {
    layers: [...extras(r, imp, F, 0.5),
      { type: 'line', x0: o.long ? 0.04 : 0.12, y0: 0.5, x1: 0.94, y1: 0.5, count: o.count ?? 1, spacing: px(r, 5), head: ks([0, 0], [imp, 1, 'out']), tail: ks([0, 0.9], [F - 1, 0.4]), taper: 0.8, thick: ks([0, px(r, 2)], [imp, px(r, r >= 3 ? 6 : 4), 'out'], [F - 1, 1]) },
      ...(o.tip === false ? [] : [{ type: 'flash', shape: 'star', points: 4, inner: 0.25, x: 0.86, size: ks([imp - 1, 0], [imp, px(r, 7), 'out'], [imp + 4, 0]), falloff: 0.5 }]),
      sparks(r, { x: 0.86, count: [0, 4, 5, 8, 10][r] })],
    imp,
  };
}

// charge: speed lines to the right, dust behind
function charge(r: R, o: { dust?: boolean } = {}) {
  const F = FRAMES[r], imp = 3;
  return {
    layers: [...extras(r, imp, F, 0.55),
      ...(o.dust === false ? [] : [{ type: 'smoke', x: 0.3, y: 0.68, w: px(r, 24), count: [0, 4, 6, 8, 9][r], life: F - 2, rise: 0.3, spread: 0.5, sizeFrom: px(r, 2), sizeTo: px(r, 5), bright: 0.5, palette: ['#4a3f33', '#8a7a62', '#c8b896'] }]),
      { type: 'line', x0: 0.05, y0: 0.55, x1: 0.95, y1: 0.55, count: 3, spacing: px(r, 6), jitter: px(r, 6), head: ks([0, 0], [imp, 1.1, 'out'], [F - 1, 1.6]), tail: 0.6, taper: 1.2, thick: px(r, r >= 3 ? 4 : 3) },
      { type: 'flash', shape: 'diamond', x: 0.86, y: 0.55, size: ks([imp - 1, 0], [imp, px(r, 6), 'out'], [imp + 3, 0]), aspect: 0.6, falloff: 0.4 }],
    imp,
  };
}

// impact: a crit / piercing hit at the target
function impact(r: R, o: { points?: number; ring?: boolean } = {}) {
  const F = FRAMES[r], imp = 1;
  return {
    layers: [...extras(r, imp + 1, F),
      ...(o.ring === false ? [] : [{ type: 'ring', radius: ks([0, px(r, 3)], [F - 3, px(r, 18), 'out']), thick: 1, opacity: ks([0, 1], [F - 3, 0]), cutoff: 0.5 }]),
      sparks(r, { start: 0, life: 5, speed: 2 }),
      { type: 'flash', shape: 'star', points: o.points ?? 4, inner: 0.25, rot: 45, size: ks([0, px(r, 4)], [imp, px(r, 11), 'out'], [imp + 4, 0, 'in']), falloff: 0.55 }],
    imp,
  };
}

// burst: a strategist's bloom
function burst(r: R, o: { petals?: number; smoke?: boolean } = {}) {
  const F = FRAMES[r], imp = 2;
  return {
    layers: [...extras(r, imp, F),
      ...(o.smoke ? [{ type: 'smoke', count: 6, w: px(r, 16), life: F - 2, rise: 0.4, spread: 0.6, sizeFrom: px(r, 3), sizeTo: px(r, 7), bright: 0.55, cutoff: 0.2 }] : []),
      { type: 'ring', radius: ks([0, px(r, 3)], [F - 3, px(r, 20), 'out']), thick: ks([0, 2], [F - 1, 1]), gaps: o.petals ?? 0, spin: ks([0, 0], [F - 1, 60]) },
      { type: 'flash', shape: o.petals ? 'star' : 'circle', points: o.petals ?? 4, inner: 0.5, size: ks([0, px(r, 3)], [imp, px(r, 10), 'out'], [F - 3, 0, 'in']), falloff: 0.7 },
      sparks(r, { start: 1, outward: true, w: 0, h: 0 })],
    imp,
  };
}

// quake: a shockwave on the ground (flat rings, dust)
function quake(r: R, o: { crack?: boolean; dark?: boolean } = {}) {
  const F = FRAMES[r], imp = 2;
  return {
    layers: [...extras(r, imp, F, 0.6),
      { type: 'smoke', y: 0.62, w: px(r, 30), count: [0, 5, 7, 9, 10][r], start: 1, life: F - 2, rise: 0.2, spread: 0.9, sizeFrom: px(r, 2), sizeTo: px(r, 5), bright: 0.55, palette: ['#3a3128', '#7a6a52', '#bfae8c'] },
      { type: 'ring', y: 0.62, aspect: 0.4, radius: ks([0, px(r, 3)], [F - 3, px(r, 28), 'out']), thick: ks([0, px(r, 3)], [F - 1, 1]) },
      { type: 'ring', y: 0.62, aspect: 0.4, radius: ks([2, 1], [F - 2, px(r, 18), 'out']), thick: 1, gaps: 10, opacity: ks([1, 0], [2, 1], [F - 1, 0]) },
      ...(o.crack ? [{ type: 'lightning', x0: 0.3, y0: 0.62, x1: 0.72, y1: 0.64, jag: 0.5, detail: 4, branches: 2, branchLen: 0.3, thick: 1, flicker: 0, grow: ks([0, 0], [imp, 1, 'out']), palette: ['#2a1d12', '#5a4630', '#9a8060'] }] : []),
      sparks(r, { y: 0.62, shape: 'square', size: 1, gravity: 0.12, speed: 1.6, angle: -90, spread: 120, outward: false })],
    imp,
  };
}

// bolt: lightning from the sky onto the target
function bolt(r: R, o: { branches?: number } = {}) {
  const F = FRAMES[r], imp = 2;
  return {
    layers: [
      { type: 'glow', y: 0.84, radius: ks([1, 0], [imp, px(r, 16), 'out'], [F - 2, 0]), aspect: 0.45, power: 1.6, strength: 0.9 },
      { type: 'lightning', x0: 0.45, y0: 0, x1: 0.5, y1: 0.84, detail: 5, jag: 0.45, branches: o.branches ?? (r >= 3 ? 3 : 1), branchLen: 0.35, flicker: 2, thick: ks([0, 1], [imp, r >= 3 ? 3 : 2], [F - 3, 1]), grow: ks([0, 0], [imp, 1, 'out']) },
      { type: 'flash', shape: 'circle', y: 0.84, aspect: 0.45, size: ks([1, 0], [imp, px(r, 9), 'out'], [F - 4, 0]), falloff: 0.7 },
      sparks(r, { y: 0.84, start: imp, speed: 1.8, angle: -90, spread: 140, outward: false })],
    imp,
  };
}

// blast: fire explosion
function blast(r: R, o: { smoke?: boolean; shards?: boolean } = {}) {
  const F = FRAMES[r], imp = 2;
  return {
    layers: [
      ...(o.smoke === false ? [] : [{ type: 'smoke', y: 0.55, w: px(r, 14), count: [0, 5, 7, 9, 10][r], start: 3, life: F - 3, rise: 0.6, spread: 0.5, sizeFrom: px(r, 3), sizeTo: px(r, 8), bright: 0.45, palette: ['#22201e', '#4a4440', '#7a7068'] }]),
      { type: 'glow', y: 0.56, radius: ks([0, 2], [imp, px(r, 20), 'out'], [F - 3, px(r, 12)], [F - 1, 0, 'in']), power: 1.2 },
      { type: 'flash', shape: 'star', points: 7, inner: 0.6, y: 0.56, size: ks([0, 2], [imp, px(r, 13), 'out'], [F - 4, px(r, 7)], [F - 1, 0, 'in']), falloff: 0.8, rot: ks([0, 0], [F - 1, 40]) },
      sparks(r, { y: 0.56, start: 1, shape: o.shards ? 'square' : 'dot', size: o.shards ? 2 : 1, gravity: 0.06, speed: 1.6, ...(o.shards ? { palette: ['#1e1e24', '#3a3a44', '#6a6a78'] } : {}) })],
    imp,
  };
}

// cloud: a poison / smoke cloud
function cloud(r: R, o: { bubbles?: boolean } = {}) {
  const F = FRAMES[r] + 4, imp = 3;
  return {
    layers: [
      { type: 'smoke', y: 0.6, w: px(r, 30), count: [0, 7, 9, 11, 12][r], life: F - 2, rise: 0.25, spread: 0.6, sizeFrom: px(r, 4), sizeTo: px(r, 9), bright: 0.8 },
      ...(o.bubbles === false ? [] : [{ type: 'sparks', y: 0.62, w: px(r, 30), h: px(r, 10), count: 7, stream: F - 4, life: 6, outward: false, angle: -90, spread: 20, speed: 0.7, drag: 0, shape: 'plus', size: 1 }])],
    imp, F,
  };
}

// seal: a glyph circle on the ground (팔괘, the calm rings of the strategists)
function seal(r: R, o: { gaps?: number; flat?: boolean } = {}) {
  const F = FRAMES[r] + 2, imp = 3, asp = o.flat ? 0.45 : 1;
  return {
    layers: [...extras(r, imp, F),
      { type: 'ring', aspect: asp, radius: ks([0, px(r, 6)], [imp, px(r, 24), 'out'], [F - 1, px(r, 26)]), thick: 1, gaps: o.gaps ?? 8, spin: ks([0, 0], [F - 1, 90]) },
      { type: 'ring', aspect: asp, radius: ks([0, px(r, 3)], [imp, px(r, 15), 'out'], [F - 1, px(r, 16)]), thick: 1, gaps: (o.gaps ?? 8) / 2, spin: ks([0, 0], [F - 1, -120]) },
      { type: 'flash', shape: 'diamond', aspect: asp, size: ks([0, 0], [imp, px(r, 8), 'out'], [F - 1, 0, 'in']), falloff: 0.6 }],
    imp, F,
  };
}

// aura: an ally buff (ground ring, rising lights)
function aura(r: R, o: { banner?: boolean } = {}) {
  const F = FRAMES[r] + 4, imp = 3;
  return {
    layers: [
      { type: 'glow', y: 0.6, radius: px(r, 16), aspect: 1.2, power: 2.5, strength: ks([0, 0], [imp, 0.55], [F - 1, 0]) },
      { type: 'ring', y: 0.8, aspect: 0.32, radius: ks([0, px(r, 6)], [imp + 2, px(r, 22), 'out']), thick: 1, gaps: 6, spin: ks([0, 0], [F - 1, 60]) },
      { type: 'sparks', y: 0.8, w: px(r, 30), h: px(r, 6), count: [0, 8, 10, 14, 16][r], stream: F - 6, life: 8, outward: false, angle: -90, spread: 10, speed: 1, drag: 0, shape: o.banner ? 'streak' : 'plus', stretch: 2 }],
    imp, F,
  };
}

// mark: a debuff mark over an enemy
function mark(r: R, o: { shape?: string; points?: number } = {}) {
  const F = FRAMES[r], imp = 2;
  return {
    layers: [
      { type: 'ring', radius: ks([0, px(r, 14)], [imp, px(r, 8), 'out'], [F - 1, px(r, 7)]), thick: 1 },
      { type: 'flash', shape: o.shape ?? 'diamond', points: o.points ?? 4, inner: 0.35, size: ks([0, 0], [imp, px(r, 7), 'out'], [F - 1, px(r, 4)]), falloff: 0.5 }],
    imp,
  };
}

// claw: three parallel tears
function claw(r: R) {
  const F = FRAMES[r], imp = 2;
  const one = (k: number): Layer => ({ type: 'line', x0: 0.25 + k * 0.12, y0: 0.22, x1: 0.55 + k * 0.12, y1: 0.78, head: ks([0, 0], [imp, 1.05, 'out'], [F - 1, 1.3]), tail: 0.8, taper: 1.2, thick: px(r, 3) });
  return { layers: [...extras(r, imp, F), one(0), one(1), one(2), sparks(r, { x: 0.55 })], imp };
}

// volley: thin tracer lines and white gun smoke at the muzzle (left)
function volley(r: R, o: { n?: number } = {}) {
  const F = FRAMES[r], imp = 1;
  return {
    layers: [
      { type: 'smoke', x: 0.12, y: 0.5, w: px(r, 8), count: [0, 5, 6, 8, 8][r], life: F - 2, rise: 0.35, spread: 0.4, sizeFrom: px(r, 2), sizeTo: px(r, 6), bright: 0.9, palette: ['#6a6a72', '#b4b4bc', '#ececf0'] },
      { type: 'line', x0: 0.1, y0: 0.5, x1: 0.98, y1: 0.5, count: o.n ?? 3, spacing: px(r, 4), jitter: px(r, 4), head: ks([0, 0], [imp, 1, 'out'], [F - 1, 1.6]), tail: 0.5, taper: 1, thick: 1 },
      { type: 'flash', shape: 'star', points: 6, inner: 0.4, x: 0.1, size: ks([0, px(r, 6)], [imp + 2, 0, 'in']), falloff: 0.5 }],
    imp,
  };
}

// rain: the warning circle (mark) and the barrage (fire arrows falling in)
function rainMark(r: R) {
  const F = FRAMES[r] + 2;
  return { layers: [{ type: 'ring', y: 0.6, aspect: 0.45, radius: ks([0, px(r, 26)], [4, px(r, 22), 'out']), thick: 2, gaps: 12, spin: ks([0, 0], [F - 1, 45]) }, { type: 'ring', y: 0.6, aspect: 0.45, radius: px(r, 12), thick: 1, opacity: ks([0, 0], [3, 1], [F - 1, 0]) }], imp: 0, F };
}
function rainHit(r: R) {
  const F = FRAMES[r], imp = 3;
  const arrow = (x: number, d: number): Layer => ({ type: 'line', x0: x - 0.12, y0: 0, x1: x, y1: 0.66, head: ks([d, 0], [d + imp, 1, 'in']), tail: 0.35, thick: 1, taper: 1 });
  return { layers: [arrow(0.3, 0), arrow(0.52, 1), arrow(0.72, 0), arrow(0.42, 2), { type: 'flash', shape: 'circle', y: 0.68, aspect: 0.45, size: ks([imp, 0], [imp + 1, px(r, 9), 'out'], [F - 1, 0]), falloff: 0.6 }, sparks(r, { y: 0.68, start: imp, gravity: 0.08, angle: -90, spread: 100, outward: false })], imp };
}
function minePlant(r: R) {
  const F = FRAMES[r] + 2;
  return { layers: [{ type: 'flash', shape: 'circle', y: 0.6, size: px(r, 4), falloff: 0.2, palette: ['#1e1e24', '#3a3a44', '#6a6a78'], opacity: ks([0, 1], [F - 1, 1]) }, { type: 'ring', y: 0.6, aspect: 0.5, radius: ks([0, px(r, 3)], [F - 1, px(r, 12), 'out']), thick: 1, opacity: ks([0, 1], [F - 1, 0]) }], imp: 0, F };
}

// heal / enrage / summon / fog / split / crumble: the bosses
function heal(r: R) {
  const F = FRAMES[r] + 4, imp = 3;
  return { layers: [{ type: 'glow', y: 0.55, radius: ks([0, 2], [imp, px(r, 18), 'out'], [F - 1, px(r, 10)]), power: 2, strength: 0.75 }, { type: 'sparks', y: 0.75, w: px(r, 26), h: px(r, 6), count: 12, stream: F - 6, life: 8, outward: false, angle: -90, spread: 10, speed: 1, drag: 0, shape: 'plus', size: 1 }, { type: 'flash', shape: 'cross', y: 0.45, size: ks([0, 0], [imp, px(r, 7), 'out'], [F - 1, 0, 'in']), falloff: 0.4 }], imp, F };
}
function fogFall(r: R) {
  const F = FRAMES[r] + 6, imp = 4;
  return { layers: [{ type: 'smoke', y: 0.3, w: px(r, 40), count: 12, life: F - 2, rise: -0.6, spread: 0.7, sizeFrom: px(r, 4), sizeTo: px(r, 10), bright: 0.85 }, { type: 'sparks', y: 0.3, w: px(r, 40), h: px(r, 10), count: 8, start: 2, life: 8, outward: false, angle: 90, spread: 20, speed: 1.2, shape: 'streak', stretch: 2, palette: ['#3a3a44', '#8a8a96', '#d8d8e0'] }], imp, F };
}

// ---------------------------------------------------------------- every general: [shape, options]
type Shape = (r: R, o?: never) => { layers: Layer[]; imp: number; F?: number };
const S = { slash, thrust, charge, impact, burst, quake, bolt, blast, cloud, seal, aura, mark, claw, volley } as unknown as Record<string, Shape>;
const G: Record<string, [string, Record<string, unknown>?, Use?]> = {
  caocao: ['aura', { banner: true }], guanyu: ['slash', { aspect: 0.55, thick: 12 }, 'swing'], lubu: ['charge', {}, 'aim'],
  xiangyu: ['slash', { aspect: 0.7, thick: 13, heavy: true }, 'swing'], zhouyu: ['blast'], zhugeliang: ['seal', { gaps: 8 }],
  yisunsin: ['blast', { shards: true }], nobunaga: ['volley', { n: 3 }, 'aim'], kenshin: ['bolt', { branches: 2 }, 'each'],
  liubei: ['aura'], zhangliao: ['slash', { cross: true }], zhangfei: ['quake', { dark: true }], sunce: ['impact', { points: 6 }],
  zhaoyun: ['thrust', { long: true }, 'aim'], machao: ['impact', { points: 5 }], simayi: ['mark', { shape: 'star', points: 6 }, 'each'],
  luxun: ['blast', { smoke: false }, 'each'], jiangwei: ['thrust', { long: true, count: 2 }, 'aim'], sunquan: ['burst', { petals: 6 }],
  jiaxu: ['cloud'], yiseonggye: ['thrust', { long: true }, 'aim'], gwonyul: ['quake'], gwakjaeu: ['burst', { smoke: true }],
  shingen: ['burst', { petals: 4 }], tadakatsu: ['thrust', {}, 'aim'], yukimura: ['slash', { cross: true, thick: 8 }], motonari: ['bolt', { branches: 0 }, 'each'],
  ieyasu: ['seal', { gaps: 6, flat: true }], xiahoudun: ['slash', { cross: true, thick: 12 }], xuchu: ['quake', { crack: true }],
  weiyan: ['slash', { rot: 30, thick: 9 }], ganning: ['burst', { petals: 0 }], dianwei: ['slash', { cross: true, thick: 9 }],
  zhanghe: ['mark', { shape: 'diamond' }], xuhuang: ['quake', { crack: true }], xiahouyuan: ['thrust', { count: 3, tip: false }, 'aim'],
  huangzhong: ['impact', { points: 8 }], taishici: ['impact', { points: 3 }], yanliang: ['quake'], gongsunzan: ['charge', {}, 'each'],
  sunjian: ['claw'], lumeng: ['aura'], lusu: ['aura'], guojia: ['cloud', { bubbles: false }], pangde: ['charge', { dust: false }, 'aim'],
  caoren: ['mark', { shape: 'square' }], xunyu: ['aura'], pangtong: ['mark', { shape: 'circle' }, 'each'], madai: ['impact', { points: 5, ring: false }],
  yanyan: ['thrust', { long: true, tip: false }, 'aim'], fazheng: ['burst', { petals: 5 }], zhoutai: ['mark', { shape: 'cross' }],
  huanggai: ['blast', { smoke: false }], lingtong: ['thrust', {}, 'aim'], sunshangxiang: ['impact', { points: 5 }, 'each'],
  huaxiong: ['aura', { banner: true }], gaoshun: ['thrust', { count: 2 }, 'aim'], zhangxiu: ['thrust', {}, 'aim'], wenchou: ['quake'],
  mateng: ['charge', { dust: false }], zhangren: ['impact', { points: 3, ring: false }], huangzu: ['impact', { points: 3, ring: false }],
  chengong: ['burst', { petals: 8 }], gimsimin: ['volley', { n: 1 }, 'aim'], yieokgi: ['impact', { points: 4 }, 'each'], byeonijung: ['rain'],
  gimdeokryeong: ['quake', { crack: true }], jeongun: ['slash', { aspect: 0.6 }], samyeong: ['thrust', {}, 'aim'], jeonggiryong: ['charge', {}, 'aim'],
  ryuseongnyong: ['seal', { gaps: 4, flat: true }], ijangson: ['mine'], hanzo: ['cloud', { bubbles: false }], masakage: ['charge', {}, 'aim'],
  naomasa: ['slash', { rot: -25, thick: 11 }], magoichi: ['volley', { n: 1 }, 'aim'], katsuie: ['quake'], kansuke: ['cloud'],
};

/** Strokes drawn opaque (additive pixel strokes wash out on the sand / grass maps); light, fire and glows stay additive. */
const OPAQUE = new Set(['slash', 'thrust', 'charge', 'claw', 'mark', 'volley']);
const out: Entry[] = [];
const add = (key: string, label: string, group: string, use: Use, reach: number, rec: Record<string, unknown>) => out.push({ key, label, group, use, reach, recipe: rec });
const RARITY: Record<string, R> = {};
for (const [t, r] of [['rare', 1], ['legend', 2], ['ancient', 3]] as const) for (const g of GENERALS[t]) RARITY[g.id] = r;
const NAME: Record<string, string> = {};
for (const t of ['rare', 'legend', 'ancient'] as const) for (const g of GENERALS[t]) NAME[g.id] = g.name;
const skillName = (id: string) => (GENERAL_TEXT[id]?.ko ?? KIT.get(id)?.skill ?? '').split(/\s*[(（:：]/)[0];

for (const [id, [shape, opts, use]] of Object.entries(G)) {
  const r = RARITY[id], el = elementOf(id);
  if (!r) throw new Error(`no general ${id}`);
  const pal = el ? PAL[el] : ramp(FX_COLOR[id] ?? 0xffffff);
  const ink = el === 'ink', label = `${NAME[id]} · ${skillName(id)}`;
  const reach = (SIZE[r] * 26) / 64;
  if (shape === 'rain') {
    const m = rainMark(r), h = rainHit(r);
    add(`g_${id}`, `${label} (표시)`, '삼국지 TD · 장수', 'at', reach, recipe(label + ' 표시', r, m.layers, pal, { impact: m.imp, frames: m.F }));
    add(`g_${id}_hit`, `${label} (화살비)`, '삼국지 TD · 장수', 'at', reach, recipe(label + ' 화살비', r, h.layers, pal, { impact: h.imp }));
    continue;
  }
  if (shape === 'mine') {
    const m = minePlant(r), b = blast(r, { shards: true });
    add(`g_${id}`, `${label} (설치)`, '삼국지 TD · 장수', 'at', reach, recipe(label + ' 설치', r, m.layers, PAL.fire, { impact: 0, frames: m.F }));
    add(`g_${id}_boom`, `${label} (폭발)`, '삼국지 TD · 장수', 'at', reach, recipe(label + ' 폭발', r, b.layers, PAL.fire, { impact: b.imp }));
    continue;
  }
  const b = S[shape](r, opts as never);
  add(`g_${id}`, label, '삼국지 TD · 장수', use ?? 'at', reach, recipe(label, r, b.layers, pal, { impact: b.imp, frames: b.F, blend: (ink && (shape === 'cloud' || shape === 'burst')) || OPAQUE.has(shape) ? 'normal' : 'add' }));
}
// extra phases
{
  const q = quake(3, { dark: false }), w = charge(3);
  add('g_yisunsin_charge', '이순신 · 거북선 돌격', '삼국지 TD · 장수', 'aim', 40, recipe('이순신 거북선 돌격', 3, [...w.layers.slice(0, -1), ...q.layers.slice(-2)], ramp(0xcfe6ff), { impact: w.imp }));
  const four: [string, string, Shape, Record<string, unknown>, string[]][] = [
    ['0', '風', aura as Shape, { banner: true }, ramp(0x7ad0c8)], ['1', '林', aura as Shape, {}, ramp(0x5aa050)],
    ['2', '火', blast as Shape, {}, PAL.fire], ['3', '山', quake as Shape, {}, ramp(0xa08a6a)],
  ];
  for (const [i, ch, f, o, pal] of four) {
    const b = f(2, o as never);
    add(`g_shingen_${i}`, `다케다 신겐 · 풍림화산 (${ch})`, '삼국지 TD · 장수', 'at', 34, recipe(`풍림화산 ${ch}`, 2, b.layers, pal, { impact: b.imp, frames: b.F }));
  }
}
// 무기 각성: the biggest, gold with the weapon's element
const AWK: [string, string, Shape, Record<string, unknown>, string[]][] = [
  ['area', '각성 · 범위', quake as Shape, {}, GOLD], ['line', '각성 · 관통', thrust as Shape, { long: true, count: 2 }, GOLD],
  ['chain', '각성 · 연쇄', bolt as Shape, { branches: 3 }, PAL.lightning], ['multi', '각성 · 연타', slash as Shape, { cross: true, thick: 12 }, GOLD],
  ['burn', '각성 · 화염', blast as Shape, {}, PAL.fire], ['slow', '각성 · 빙결', seal as Shape, { gaps: 6 }, PAL.ice],
  ['aura', '각성 · 군령', aura as Shape, { banner: true }, GOLD], ['brk', '각성 · 파갑', burst as Shape, { petals: 8 }, GOLD],
];
for (const [k, label, f, o, pal] of AWK) {
  const b = f(4, o as never);
  add(`awk_${k}`, label, '삼국지 TD · 무기 각성', k === 'line' ? 'aim' : k === 'multi' ? 'swing' : 'at', 40, recipe(label, 4, b.layers, pal, { impact: b.imp, frames: b.F }));
}
// 조합 and 적벽대화
const COMBO: [string, string, Shape, Record<string, unknown>, string[], Use][] = [
  ['dudu.zhouyu', '대도독 · 화염 회오리', blast as Shape, {}, PAL.fire, 'each'], ['dudu.lusu', '대도독 · 봉인', mark as Shape, { shape: 'square' }, ramp(0x4a8aff), 'each'],
  ['dudu.lumeng', '대도독 · 돌진', charge as Shape, {}, ramp(0xd9a441), 'aim'], ['dudu.luxun', '대도독 · 불길', blast as Shape, { smoke: false }, PAL.fire, 'each'],
  ['zongqin.caocao', '종친 · 낙뢰', bolt as Shape, {}, PAL.lightning, 'each'], ['zongqin.xiahouyuan', '종친 · 화살비', impact as Shape, { points: 3 }, ramp(0xc8b07a), 'each'],
  ['zongqin.caoren', '종친 · 팔괘진', seal as Shape, { gaps: 8, flat: true }, ramp(0xe8c35a), 'at'], ['wuzi.act', '오자양장 · 금빛 베기', slash as Shape, { thick: 9 }, ramp(0xf2c94c), 'each'],
  ['weimou.act', '위의 모사 · 책략', burst as Shape, { petals: 6 }, PAL.ink, 'at'], ['zhinang.act', '촉의 지낭 · 팔진도', seal as Shape, { gaps: 8 }, ramp(0x5fa36a), 'at'],
  ['beifa.act', '북벌 · 연노', impact as Shape, { points: 4, ring: false }, ramp(0x9ad0ff), 'each'], ['haojie.act', '하북 호걸 · 유령 기병', charge as Shape, { dust: false }, ramp(0xe8f4ff), 'each'],
  ['xiapi.act', '하비 · 맹약', mark as Shape, { shape: 'star', points: 5 }, ramp(0xff2e2e), 'each'], ['hebei.act', '백마 · 일제사', impact as Shape, { points: 6 }, ramp(0xffffff), 'at'],
  ['xiliang.act', '서량 · 모래 폭풍', cloud as Shape, { bubbles: false }, ['#4a3a22', '#8a6e44', '#d8b878', '#f4e4b8'], 'each'],
];
for (const [k, label, f, o, pal, use] of COMBO) {
  const b = f(2, o as never);
  add(`combo_${k.replace('.', '_')}`, label, '삼국지 TD · 조합', use, 34, recipe(label, 2, b.layers, pal, { impact: b.imp, frames: b.F, blend: pal === PAL.ink || k === 'xiliang.act' ? 'normal' : 'add' }));
}
{
  const F = 16, b: Layer[] = [
    { type: 'smoke', y: 0.55, w: 14, count: 6, start: 4, life: 10, rise: 0.8, spread: 0.3, sizeFrom: 2, sizeTo: 5, bright: 0.4, palette: ['#22201e', '#4a4440', '#7a7068'] },
    { type: 'flash', shape: 'diamond', y: 0.62, aspect: 1.8, size: ks([0, 2], [3, 11, 'out'], [10, 8], [15, 0, 'in']), falloff: 0.85 },
    { type: 'sparks', y: 0.6, w: 12, h: 4, count: 10, stream: 10, life: 7, outward: false, angle: -90, spread: 30, speed: 1.2, gravity: -0.02, shape: 'square', size: 1 },
  ];
  add('chibi_flame', '적벽대화 · 불길', '삼국지 TD · 조합', 'at', 20, recipe('적벽대화 불길', 2, b, PAL.fire, { impact: 3, frames: F }));
}
// bosses
{
  const h = heal(3), fw = seal(3, { gaps: 12, flat: true }), ff = fogFall(3), sm = quake(3), en = burst(3, { petals: 8 }), sp = cloud(1, { bubbles: false });
  add('boss_peach', '손오공 · 반도 복숭아', '삼국지 TD · 보스', 'at', 40, recipe('반도 복숭아', 3, h.layers, ['#0f4a2a', '#2fae5c', '#9dff9a', '#f0fff0'], { impact: h.imp, frames: h.F }));
  add('boss_fogwarn', '치우천왕 · 병장기 안개 (예고)', '삼국지 TD · 보스', 'at', 40, recipe('안개 예고', 3, fw.layers, ['#2a2a32', '#6a6a78', '#b8b8c4', '#f0f0f4'], { impact: fw.imp, frames: fw.F }));
  add('boss_fog', '치우천왕 · 병장기 안개', '삼국지 TD · 보스', 'at', 40, recipe('병장기 안개', 3, ff.layers, ['#2a2a32', '#5a5a66', '#9a9aa6', '#d8d8e0'], { impact: ff.imp, frames: ff.F, blend: 'normal' }));
  add('boss_brothers', '치우천왕 · 청동 형제', '삼국지 TD · 보스', 'at', 40, recipe('청동 형제', 3, sm.layers, ramp(0xd4a85a), { impact: sm.imp }));
  add('boss_enrage', '치우천왕 · 격노', '삼국지 TD · 보스', 'at', 40, recipe('격노', 3, en.layers, PAL.fire.map((c, i) => (i === 2 ? '#ff2e2e' : c)), { impact: en.imp }));
  add('boss_split', '둔갑 요괴 · 분열', '삼국지 TD · 보스', 'at', 18, recipe('둔갑 분열', 1, sp.layers, ['#2a1846', '#6a4aa8', '#c8a8ff', '#f0e8ff'], { impact: 2, frames: sp.F, blend: 'normal' }));
  const cr = quake(1), ri = aura(1);
  add('boss_crumble', '병마용 · 무너짐', '삼국지 TD · 보스', 'at', 18, recipe('병마용 무너짐', 1, cr.layers, ['#3a2a1a', '#7a5a3a', '#b08a5a', '#d8b07a'], { impact: cr.imp, blend: 'normal' }));
  add('boss_rise', '병마용 · 흙인형 부활', '삼국지 TD · 보스', 'at', 18, recipe('흙인형 부활', 1, ri.layers, ['#3a2a1a', '#7a5a3a', '#d8b07a', '#f4dca8'], { impact: ri.imp, frames: ri.F }));
}

// ---------------------------------------------------------------- write
const DIR = new URL('../art/fx-recipes/', import.meta.url);
mkdirSync(DIR, { recursive: true });
for (const f of readdirSync(DIR)) if (f.endsWith('.safx.json')) rmSync(new URL(f, DIR));
for (const e of out) {
  // blend: smoke-only / ink recipes normal (dark colors vanish when added)
  writeFileSync(new URL(`${e.key}.safx.json`, DIR), JSON.stringify(e.recipe, null, 1) + '\n');
}
writeFileSync(new URL('index.json', DIR), JSON.stringify(out.map(({ recipe, ...e }) => ({ ...e, file: `${e.key}.safx.json` })), null, 1) + '\n');
console.log(`${out.length} recipes -> art/fx-recipes/`);
