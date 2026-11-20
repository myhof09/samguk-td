// Skill VFX recipes (sa-fx@1, the format of sprite-aligner: _tools/sprite-aligner/docs/fx-format.md), our own designs:
// one per general skill (by what it looks like, docs/generals.md), the extra phases (charges, rain hits, mine booms,
// 풍림화산), 무기 각성, 조합 and the bosses' moves. Element colors are fixed (fire red-orange, lightning blue-white,
// poison green, ice cyan, strategy ink black / gold); the rest take the general's own color. Size by rarity: 영웅 small
// and clean, 전설 bigger with a glow, 고대 and 각성 the biggest.
//   npx tsx scripts/fx-recipes.ts      -> art/fx-recipes/<key>.safx.json + index.json   (then scripts/build-fx.mjs)
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { BALANCE, GENERALS } from '../config/balance';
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

function recipe(name: string, r: R, layers: Layer[], palette: string[], o: { impact?: number; blend?: 'add' | 'normal'; frames?: number; size?: number; loop?: boolean; hold?: number } = {}) {
  const F = o.frames ?? FRAMES[r];
  const imp = o.impact ?? 3;
  // hit-stop: the impact frame held `hold` ms longer (the game also nudges the camera then: sheets.json hitStop)
  const timing = o.hold ? { durations: Array.from({ length: F }, (_, i) => Math.round(1000 / 24) + (i === imp ? o.hold! : 0)), hitStop: o.hold } : {};
  return {
    format: 'sa-fx@1', name, size: o.size ?? SIZE[r], frames: F, fps: 24, ...timing, loop: !!o.loop, blend: o.blend ?? 'add',
    impactFrame: imp, seed: Math.abs([...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 997, palette,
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
  // 2026-11-14
  dengai: ['rain'],
  lukang: ['impact', { points: 3 }, 'each'],
  gwanggaeto: ['charge', {}, 'aim'],
  zhonghui: ['impact', { points: 4 }, 'each'],
  caopi: ['volley', { n: 3 }, 'aim'],
  yuejin: ['charge', { dust: true }, 'aim'],
  dingfeng: ['slash', { cross: true, thick: 10 }],
  xusheng: ['burst', { smoke: true }],
  yuanshu: ['aura', { banner: true }],
  diaochan: ['burst', { petals: 5 }],
  liubiao: ['charge', {}, 'aim'],
  huatuo: ['cloud'],
  euljimundeok: ['quake'],
  gangamchan: ['impact', { points: 3, ring: false }, 'each'],
  xushu: ['seal', { gaps: 8, flat: true }],
  wangping: ['thrust', { count: 2 }, 'aim'],
  huangyueying: ['volley', { n: 3 }, 'aim'],
  guanping: ['slash', { aspect: 0.6, thick: 10 }],
  chengpu: ['thrust', { long: true }, 'aim'],
  gyebaek: ['slash', { thick: 11, heavy: true }],
  toshiie: ['thrust', { long: true }, 'aim'],
  masamune: ['volley', { n: 2 }, 'aim'],
  musashi: ['slash', { cross: true, thick: 8 }],
  mitsuhide: ['blast'],
};

// ---------------------------------------------------------------- signatures (2026-11-03)
// Every general's own look, from the weapon, the famous episode or the nickname (docs/fx-signature.md is written from
// this). 고대 / 전설: a unique composite - the shape above, motif layers of our own (dragon, roar rings, afterimages,
// wind, starlight, waves, glyphs...) and a recolored pixelfx accent (scripts/fx-accents.mjs -> art/fx-accents; the
// recipe names it `accent:<key>`, scripts/build-fx.mjs swaps in the picture); 무기 각성 the same, bigger (g_<id>_awk).
// 희귀 (영웅): a themed variant of the shared shapes (palette / shape), no extra pictures.
type Motif = (r: R, F: number, imp: number) => Layer[];
/** The pixelfx accents (scripts/fx-accents.mjs): canvas px and frames of each strip. */
const ACCENTS: Record<string, { size: number; frames: number; impact: number }> = JSON.parse(readFileSync(new URL('../art/fx-accents/index.json', import.meta.url), 'utf8'));
const dragon = (pal: string[], o: { rot?: number; y?: number; flip?: boolean } = {}): Motif => (r, F, imp) => [{
  type: 'slash', shape: 'ribbon', y: o.y ?? 0.5, radius: px(r, 22), aspect: 0.55, start: o.flip ? 150 : -150, sweep: o.flip ? -300 : 300, rot: o.rot ?? 0, taper: 1.2,
  head: ks([0, 0], [imp, 0.85, 'out'], [F - 1, 1.35]), tail: 0.8, thick: ks([0, 1], [imp, px(r, 6), 'out'], [F - 1, 1]), echo: { copies: 2, step: 1, decay: 0.5 }, palette: pal,
}, { type: 'sparks', count: r >= 3 ? 10 : 6, start: imp, life: 6, outward: true, w: px(r, 16), h: px(r, 10), speed: 1.1, drag: 0.15, shape: 'diamond', size: 1, palette: pal }];
const roar = (pal: string[]): Motif => (r, F) => [0, 2, 4].map((d) => ({ type: 'ring', y: 0.58, aspect: 0.5, radius: ks([d, px(r, 4)], [Math.min(F - 1, d + 7), px(r, 30), 'out']), thick: ks([d, 2], [F - 1, 1]), opacity: ks([d, 0], [d + 1, 1], [Math.min(F - 1, d + 8), 0]), palette: pal }));
const afterimage = (pal: string[]): Motif => (r, F, imp) => [{ type: 'line', x0: 0.02, y0: 0.5, x1: 0.9, y1: 0.5, count: 3, spacing: px(r, 4), jitter: px(r, 3), head: ks([0, 0], [imp, 1, 'out'], [F - 1, 1.5]), tail: 0.7, taper: 1, thick: px(r, 2), echo: { copies: 3, step: 1, decay: 0.55 }, palette: pal }];
const gusts = (pal: string[], n = 3): Motif => (r, F, imp) => Array.from({ length: n }, (_, i) => ({ type: 'slash', shape: 'spiral', radius: px(r, 14 + i * 5), aspect: 0.5, start: -120 + i * 70, sweep: 220, rot: i * 40, taper: 1.4, head: ks([i, 0], [imp + i, 1, 'out'], [F - 1, 1.4]), tail: 0.6, thick: ks([0, 1], [imp, px(r, 2.5)], [F - 1, 1]), palette: pal }));
const starlight = (pal: string[]): Motif => (r, F, imp) => [{ type: 'sparks', count: r >= 3 ? 14 : 9, start: imp, stream: Math.max(1, F - imp - 4), life: 7, outward: true, w: px(r, 30), h: px(r, 22), speed: 0.4, drag: 0.1, shape: 'plus', size: 1, palette: pal }];
const waves = (pal: string[]): Motif => (r, F, imp) => [0, 1].map((k) => ({ type: 'slash', shape: 'ribbon', y: 0.72 - k * 0.06, radius: px(r, 26 - k * 6), aspect: 0.3, start: k ? 200 : -20, sweep: k ? -200 : 200, taper: 1, head: ks([k, 0], [imp + k, 1, 'out'], [F - 1, 1.4]), tail: 0.9, thick: ks([0, 1], [imp, px(r, 4)], [F - 1, 1]), palette: pal }));
const auraOf = (pal: string[]): Motif => (r, F, imp) => [{ type: 'glow', y: 0.55, radius: px(r, 24), aspect: 1.2, power: 1.6, strength: ks([0, 0], [imp, 0.8, 'out'], [F - 1, 0]), palette: pal }, { type: 'ring', y: 0.78, aspect: 0.35, radius: ks([0, px(r, 8)], [imp + 2, px(r, 28), 'out']), thick: 2, gaps: 8, spin: ks([0, 0], [F - 1, 90]), palette: pal }];
const crescent = (pal: string[]): Motif => (r, F, imp) => [{ type: 'slash', shape: 'halfmoon', radius: px(r, 30), aspect: 0.45, start: -100, sweep: 200, taper: 1.1, head: ks([0, 0], [imp, 1.05, 'out'], [F - 1, 1.4]), tail: 0.85, thick: ks([0, 2], [imp, px(r, 14), 'out'], [F - 1, 1]), palette: pal }];
const flames = (pal: string[]): Motif => (r, F, imp) => [{ type: 'sparks', y: 0.7, w: px(r, 40), h: px(r, 6), count: r >= 3 ? 16 : 10, start: imp - 1, stream: F - imp - 3, life: 7, outward: false, angle: -90, spread: 30, speed: 0.9, gravity: -0.02, shape: 'streak', stretch: 2, palette: pal }];
const cannons = (pal: string[]): Motif => (r, F) => [[0.25, 0.62, 2], [0.6, 0.7, 4], [0.45, 0.45, 6], [0.78, 0.5, 8], [0.35, 0.78, 10]].flatMap(([x, y, d]) => [
  { type: 'flash', shape: 'circle', x, y, size: ks([d - 1, 0], [d, px(r, 9), 'out'], [Math.min(F - 1, d + 4), 0, 'in']), falloff: 0.7, palette: pal },
  { type: 'ring', x, y, aspect: 0.6, radius: ks([d, px(r, 2)], [Math.min(F - 1, d + 4), px(r, 12), 'out']), thick: 1, opacity: ks([d - 1, 0], [d, 1], [Math.min(F - 1, d + 4), 0]), palette: pal }]);
const glyph = (i: number, at = 0.24): Motif => (_r, F, imp) => [{ type: 'image', src: `accent:glyph_${i}`, y: at, opacity: ks([0, 0], [Math.max(0, imp - 1), 0], [imp, 1], [F - 3, 1], [F - 1, 0]) }];
const accent = (key: string, n: number, F: number): Layer => ({ type: 'image', src: `accent:${key}`, frameWidth: n, to: F - 1 });

const GREEN = ['#0a2a14', '#1f6a34', '#3fb05a', '#9ff0a8', '#f0fff0'], CRIMSON = ['#2a0608', '#7a1018', '#d02a2a', '#ff8a6a', '#fff0e0'];
const SILVER = ['#1a2230', '#5a6a80', '#b8c8dc', '#eef4ff', '#ffffff'], SEA = ['#04203a', '#0a5a8a', '#2aa0d0', '#9ae8ff', '#f0ffff'];
const WIND = ['#0e2a30', '#3a7a86', '#9ad8e0', '#e8fbff'], VIOLET = ['#1a0a2a', '#4a1a7a', '#9a4ae0', '#d8a8ff', '#fff0ff'];
interface Sig { d: string; motif?: Motif; awk?: Motif; pal?: string[] }
const SIG: Record<string, Sig> = {
  // 고대
  caocao: { d: '간웅의 호령: 보랏빛 군기 오라가 구역을 덮고 깃발 빛줄기가 솟음', motif: auraOf(VIOLET), awk: starlight(GOLD) },
  guanyu: { d: '청룡언월도: 초록 청룡이 언월도 궤적을 따라 휘감아 도는 베기', motif: dragon(GREEN), awk: dragon(GREEN, { flip: true, y: 0.42 }) },
  lubu: { d: '천하무쌍: 진홍 투기 오라 + 거대한 초승달 일격', motif: (r, F, i) => [...auraOf(CRIMSON)(r, F, i), ...crescent(CRIMSON)(r, F, i)], awk: roar(CRIMSON) },
  xiangyu: { d: '역발산기개세: 진홍 대지 강타, 산을 뽑는 충격파', motif: roar(CRIMSON), awk: crescent(CRIMSON) },
  zhouyu: { d: '적벽 화공: 불화살이 떨어지고 불길이 번져 나가는 불바다', motif: flames(PAL.fire), awk: flames(PAL.fire) },
  zhugeliang: { d: '팔진도: 동남풍 바람결과 깃털부채의 별빛이 진형을 그림', motif: (r, F, i) => [...gusts(WIND)(r, F, i), ...starlight(GOLD)(r, F, i)], awk: gusts(WIND, 4) },
  yisunsin: { d: '천자총통: 쌍룡 무늬 물결이 갈라지며 포탄 작렬 (각성: 포격 일제사)', motif: (r, F, i) => [...waves(SEA)(r, F, i), ...dragon(SEA, { y: 0.4 })(r, F, i)], awk: cannons(PAL.fire) },
  nobunaga: { d: '철포 3단 사격: 화약 연기 속 삼연 탄도 + 붉은 총구 섬광', motif: afterimage(PAL.fire), awk: cannons(PAL.fire) },
  kenshin: { d: '비사문천의 낙뢰: 하늘에서 내리꽂히는 푸른 번개 기둥', motif: starlight(PAL.lightning), awk: roar(PAL.lightning) },
  // 전설
  liubei: { d: '인덕: 초록 치유의 빛이 피어오르는 덕의 오라', motif: starlight(GREEN) },
  zhangliao: { d: '소요진 돌격: 푸른 쌍검 X자 베기 + 질주 잔상', motif: afterimage(PAL.lightning) },
  zhangfei: { d: '장판교 일갈: 포효의 충격파 고리가 퍼져 적이 움찔', motif: roar(PAL.fire), awk: roar(PAL.fire) },
  sunce: { d: '소패왕: 붉은 치명타 화살이 별처럼 터짐', motif: starlight(PAL.fire) },
  zhaoyun: { d: '단기돌파: 은빛 창 연격 + 백마 잔상이 일직선으로 질주', motif: afterimage(SILVER) },
  machao: { d: '서량 철기: 은빛 창 휘두르기와 모래바람', motif: gusts(['#3a2a12', '#8a6e44', '#d8b878', '#f4e4b8'], 2) },
  simayi: { d: '응시낭고: 보랏빛 늑대의 눈 표식이 적에게 새겨짐', motif: starlight(VIOLET) },
  luxun: { d: '이릉 화계: 불기둥이 솟고 불씨가 옆 적으로 번짐', motif: flames(PAL.fire) },
  jiangwei: { d: '일기당천: 금빛 창이 한 줄을 꿰뚫는 관통 섬광', motif: afterimage(GOLD) },
  sunquan: { d: '강동의 주인: 금빛 후광과 호랑이 기세의 오라', motif: auraOf(GOLD) },
  jiaxu: { d: '독계: 초록 독안개가 땅을 기며 퍼짐', motif: flames(PAL.poison) },
  yiseonggye: { d: '대우전 관통: 금빛 거대 화살이 일직선을 관통', motif: afterimage(GOLD) },
  gwonyul: { d: '행주 독전: 금빛 대지 진동과 독전 깃발의 기세', motif: roar(GOLD) },
  gwakjaeu: { d: '홍의 기만: 붉은 옷자락 환영이 연기와 함께 펼쳐짐', motif: flames(['#3a0606', '#9a1a1a', '#ff4a4a', '#ffc0b0']) },
  shingen: { d: '풍림화산: 風·林·火·山 글자가 차례로 빛나며 각 효과', motif: gusts(WIND, 2) },
  tadakatsu: { d: '톤보키리 일섬: 잠자리도 베는 은빛 창끝 섬광', motif: afterimage(SILVER) },
  yukimura: { d: '십문자 돌파: 진홍 십자창 X자 돌파', motif: crescent(CRIMSON) },
  motonari: { d: '삼시의 가르침: 세 줄기 화살 같은 푸른 낙뢰', motif: starlight(PAL.lightning) },
  ieyasu: { d: '인내의 맹주: 금빛 진법 원이 천천히 도는 인내의 결계', motif: auraOf(GOLD) },
  // 희귀 (영웅): a themed palette / shape on the shared shapes
  xiahoudun: { d: '발시담목: 붉은 X자 베기 (처형의 일격)', pal: CRIMSON },
  xuchu: { d: '호치: 땅이 갈라지는 묵직한 철퇴 강타', pal: ['#2a1a0a', '#6a4a22', '#c89a5a', '#f4dca8'] },
  weiyan: { d: '자오곡 기습: 기울어진 붉은 기습 베기', pal: CRIMSON },
  ganning: { d: '금범적: 방울 소리 같은 금빛 원형 파동', pal: GOLD },
  dianwei: { d: '쌍극: 두 갈래 극이 교차하는 X 베기', pal: ['#1a1a1a', '#4a3a2a', '#a07a4a', '#f0d8a8'] },
  zhanghe: { d: '교병: 연속 공격마다 쌓이는 마름모 표식' },
  xuhuang: { d: '장구직입: 대부로 땅을 쪼개는 균열', pal: ['#1a1a20', '#4a4a5a', '#9a9aaa', '#e8e8f0'] },
  xiahouyuan: { d: '신속: 세 줄 연속 화살 궤적' },
  huangzhong: { d: '백보천양: 금빛 관통 화살이 꽂히는 저격 별', pal: GOLD },
  taishici: { d: '신궁: 갈라지는 삼각 화살 별' },
  yanliang: { d: '하북 맹장: 첫 일격의 대지 진동' },
  gongsunzan: { d: '백마의종: 하얀 백마 기병 환영의 질주', pal: SILVER },
  sunjian: { d: '강동의 맹호: 호랑이 발톱 세 줄기', pal: ['#2a1606', '#8a4a10', '#f0a030', '#ffe0a0'] },
  lumeng: { d: '괄목상대: 은은히 쌓이는 서책 빛 오라' },
  lusu: { d: '군량 지원: 금빛 곡식 오라', pal: GOLD },
  guojia: { d: '십승십패: 발을 묶는 회색 책략 안개' },
  pangde: { d: '결사: 관을 짊어진 듯 무거운 돌진 잔상', pal: ['#1a1a1a', '#3a3030', '#8a7a6a', '#d8ccc0'] },
  caoren: { d: '철벽: 네모난 방진 표식' },
  xunyu: { d: '왕좌지재: 왕좌의 금빛 오라', pal: GOLD },
  pangtong: { d: '연환계: 사슬처럼 이어지는 둥근 표식' },
  madai: { d: '기습: 별 모양 기습 타격' },
  yanyan: { d: '노익장: 길게 뻗는 노장의 화살' },
  fazheng: { d: '정군산 계책: 다섯 꽃잎 책략 폭발' },
  zhoutai: { d: '호위: 상처투성이 방패의 십자 표식' },
  huanggai: { d: '고육계 화공: 불 붙는 폭염', pal: PAL.fire },
  lingtong: { d: '결사대: 곧게 뻗는 결사의 찌르기' },
  sunshangxiang: { d: '궁요희: 분홍빛 다섯 갈래 화살 별', pal: ['#3a0a20', '#9a2a5a', '#ff6aa8', '#ffd0e4'] },
  huaxiong: { d: '효용: 처치할수록 붉게 타오르는 깃발 오라', pal: CRIMSON },
  gaoshun: { d: '함진영: 두 갈래 관통 창', pal: SILVER },
  zhangxiu: { d: '북지창왕: 창왕의 일직선 찌르기' },
  wenchou: { d: '맹장: 쓰러뜨린 자리의 충격파' },
  mateng: { d: '서량철기: 모래먼지 없는 연속 돌진', pal: ['#3a2a12', '#8a6e44', '#d8b878', '#f4e4b8'] },
  zhangren: { d: '낙봉파 매복: 세 갈래 매복 화살' },
  huangzu: { d: '현산 매복: 기병을 노리는 매복 화살' },
  chengong: { d: '지략: 여덟 꽃잎 책략 원' },
  gimsimin: { d: '현자총통: 총통 한 발의 직선 포연' },
  yieokgi: { d: '수군 연환사: 푸른 물결 연쇄 타격', pal: SEA },
  byeonijung: { d: '화차 일제사: 표시된 원에 쏟아지는 화살비' },
  gimdeokryeong: { d: '비호 철퇴: 날아드는 철퇴의 균열 강타' },
  jeongun: { d: '정충보국: 충성의 푸른 원호 베기', pal: SEA },
  samyeong: { d: '선장 호법: 금빛 선장(禪杖) 찌르기', pal: GOLD },
  jeonggiryong: { d: '상주 돌격: 질풍 같은 돌격 잔상' },
  ryuseongnyong: { d: '징비 책략: 차분한 징비록 결계 원' },
  ijangson: { d: '비격진천뢰: 묻어 둔 진천뢰의 파편 폭발' },
  hanzo: { d: '닌자 연막: 시야를 가리는 회색 연막', pal: ['#1a1a20', '#3a3a44', '#7a7a86', '#c8c8d0'] },
  masakage: { d: '적비 돌격: 붉은 갑옷 기병의 돌격 잔상', pal: CRIMSON },
  naomasa: { d: '적귀 일섬: 붉은 귀신의 비스듬한 베기', pal: CRIMSON },
  magoichi: { d: '철포대 일제사격: 한 줄 탄도와 포연' },
  katsuie: { d: '병할: 항아리를 깨는 듯한 대지 강타' },
  kansuke: { d: '안개 독운: 기는 독안개' },
  // 2026-11-14
  dengai: { d: '음평 강하: 절벽 위에서 쏟아져 내리는 병사들', motif: roar(['#2a2414', '#6a5a34', '#b8a06a', '#f0e4c4']) },
  lukang: { d: '서릉 방진: 성벽 위에서 쏟아지는 푸른 쇠뇌', motif: starlight(SEA) },
  gwanggaeto: { d: '개마무사 돌격: 금빛 철갑 기병의 거대한 돌파', motif: (r, F, i) => [...afterimage(GOLD)(r, F, i), ...roar(GOLD)(r, F, i)], awk: crescent(GOLD) },
  zhonghui: { d: '검각 우회: 산길을 따라 튀는 은빛 칼날', motif: afterimage(SILVER) },
  caopi: { d: '기사 연사: 말 위에서 쏘는 남빛 화살', motif: afterimage(ramp(0x6a7ad8)) },
  yuejin: { d: '선등 돌격: 성벽에 가장 먼저 오르는 흙먼지 돌격', motif: roar(ramp(0xc89a4a)) },
  dingfeng: { d: '설중 단병: 눈발 속 짧은 칼날의 연격', motif: starlight(SILVER) },
  xusheng: { d: '의성 위장: 길 위에 솟는 가짜 성벽', motif: auraOf(ramp(0x7a9a6a)) },
  yuanshu: { d: '옥새의 위세: 금빛 옥새의 빛무리', motif: auraOf(GOLD) },
  diaochan: { d: '폐월: 달빛 꽃잎의 장막', motif: starlight(ramp(0xf08ab8)) },
  liubiao: { d: '단기입형주: 홀로 달리는 푸른 기마', motif: afterimage(ramp(0x8ab0d0)) },
  huatuo: { d: '마비산: 약초 안개', motif: auraOf(ramp(0x9ad890)) },
  euljimundeok: { d: '살수 수공: 둑이 터져 쏟아지는 물결', motif: waves(SEA) },
  gangamchan: { d: '귀주 협공: 양쪽에서 엇갈리는 보랏빛 기병', motif: crescent(ramp(0xc0a0e0)) },
  xushu: { d: '팔문금쇄 간파: 깨지는 팔문 진형' },
  wangping: { d: '무당비군: 밀고 나가는 창의 벽' },
  huangyueying: { d: '연노: 톱니가 도는 연발 쇠뇌' },
  guanping: { d: '부자 협공: 초록 칼바람' },
  chengpu: { d: '철척사모: 불꼬리를 단 뱀창' },
  gyebaek: { d: '황산벌 결사: 결사대의 붉은 일격' },
  toshiie: { d: '창의 마타자: 긴 창끝의 폭발' },
  masamune: { d: '기마 철포: 달리며 쏘는 철포의 궤적', pal: ['#14142a', '#3a3a6a', '#8a8ac8', '#e8e8ff'] },
  musashi: { d: '이천일류: 엇갈리는 두 칼' },
  mitsuhide: { d: '혼노지 화공: 사찰을 삼키는 불길' },
};
const HOLD: Record<R, number> = { 1: 0, 2: 60, 3: 100, 4: 130 }; // full signature (각성): 전설 100 ms, 고대 130 ms
const LIGHT_HOLD: Record<R, number> = { 1: 0, 2: 40, 3: 60, 4: 60 };
/** The light version's touch: a few small glints in the signature colors (dragon scales, embers, stars...). */
const sparkle = (pal: string[]) => (r: R, F: number, imp: number): Layer => ({ type: 'sparks', count: r >= 3 ? 7 : 5, start: imp, life: 5, outward: true, w: px(r, 12), h: px(r, 8), speed: 0.9, drag: 0.2, shape: 'diamond', size: 1, palette: pal.slice(-3), opacity: ks([imp, 1], [F - 1, 0]) });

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
  const sig = SIG[id];
  if (!sig) throw new Error(`no signature for ${id}`);
  const pal = el ? PAL[el] : sig.pal ?? ramp(FX_COLOR[id] ?? 0xffffff); // (element colors stay fixed)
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
  const blend = (ink && (shape === 'cloud' || shape === 'burst')) || OPAQUE.has(shape) ? 'normal' : 'add';
  if (r === 1 || !sig.motif) {
    add(`g_${id}`, label, '삼국지 TD · 장수', use ?? 'at', reach, recipe(label, r, b.layers, pal, { impact: b.imp, frames: b.F, blend }));
    continue;
  }
  // 고대 / 전설, before the weapon awakens: the light themed version (the shape in the signature colors + small
  // sparkles, e.g. 관우: a blue-green slash with dragon-scale glints), a short hit-stop
  const F = b.F ?? FRAMES[r];
  add(`g_${id}`, label, '삼국지 TD · 장수', use ?? 'at', reach, recipe(label, r, [...b.layers, sparkle(pal)(r, F, b.imp)], pal, { impact: b.imp, frames: F, blend, hold: LIGHT_HOLD[r] }));
  // after the awakening: the full signature (the pixelfx accent + the motif + the awakening extra), bigger, a longer
  // hit-stop. The game plays it at most once every ~3 s per unit (and on the awakening skill), the light one otherwise
  const acc = ACCENTS[id];
  const a = S[shape](4, opts as never), FA = a.F ?? FRAMES[4];
  const full = [...(acc ? [accent(id, acc.size, acc.frames)] : []), ...a.layers, ...sig.motif(4, FA, a.imp), ...(sig.awk ? sig.awk(4, FA, a.imp) : [])];
  add(`g_${id}_awk`, `${label} (각성)`, '삼국지 TD · 무기 각성', use ?? 'at', (SIZE[4] * 26) / 64, recipe(`${label} 각성`, 4, full, pal, { impact: a.imp, frames: FA, blend, hold: HOLD[r === 3 ? 4 : 3] }));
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
    const b = f(2, o as never), F = b.F ?? FRAMES[2];
    // the phase's own character glows over it (風 林 火 山 in turn: scripts/fx-glyphs.py)
    add(`g_shingen_${i}`, `다케다 신겐 · 풍림화산 (${ch})`, '삼국지 TD · 장수', 'at', 34, recipe(`풍림화산 ${ch}`, 2, [...b.layers, ...glyph(+i)(2, F, b.imp)], pal, { impact: b.imp, frames: F, hold: HOLD[2] }));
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

// enemies' footsteps: a small dust puff at the feet (src/game/scene.ts; bosses every few steps, 1 in 5 grunts)
{
  const A = ACCENTS.dust_step, DUST = ['#4a3c2a', '#7a6a50', '#a8967a', '#d0c0a0'];
  const L: Layer[] = [{ type: 'smoke', y: 0.8, w: 10, count: 4, start: 0, life: 8, rise: 0.25, spread: 0.6, sizeFrom: 1, sizeTo: 3, bright: 0.6 }, accent('dust_step', A.frames, A.frames)];
  add('dust_step', '적 발걸음 먼지', '삼국지 TD · 적', 'at', 12, recipe('발걸음 먼지', 1, L, DUST, { impact: A.impact, frames: A.frames, blend: 'normal', size: 32 }));
}

// the 조합 of 2026-11-14: the shape of their kind (config fx; 4 members: each his own burst) in the 조합's colors, with a
// recolored pixelfx accent of its own (scripts/fx-accents.mjs cb_<id>); keys combo_<id>_act / combo_<id>_<member>
{
  const SHAPE_OF: Record<string, [Shape, Record<string, unknown>, Use]> = {
    line: [slash as Shape, { thick: 9 }, 'each'], burst: [impact as Shape, { points: 4 }, 'at'], strongest: [bolt as Shape, {}, 'each'],
    volley: [impact as Shape, { points: 3, ring: false }, 'each'], member: [blast as Shape, { smoke: false }, 'at'],
  };
  const PAL_OF: Record<string, string[]> = {
    fancheng: ramp(0xd02a2a), simashi: ramp(0x9a4ae0), shouchan: GOLD, shuijing: ramp(0xdff0ff), hanzhong: GOLD, jingzhou: ramp(0x3fb05a),
    yiling: PAL.fire, jiujiang: ramp(0xe83030), zhushi: ramp(0x4a9aff), junfa: GOLD, dongzhuo: PAL.fire, jingyi: ramp(0xb8c8dc),
    liezhuan: ramp(0xe83030), samguk: GOLD, gyeokto: PAL.lightning, jingbi: ramp(0x3fb05a), oda: PAL.fire, hoiimou: PAL.lightning, osaka: ramp(0xd0352f),
  };
  for (const [id, c] of Object.entries(BALANCE.combos) as [string, { name: string; fx?: string; members: readonly string[] }][]) {
    if (!PAL_OF[id]) continue;
    const A = ACCENTS[`cb_${id}`];
    const kinds = c.fx ? [['act', c.fx]] : c.members.map((m) => [m, 'member']);
    for (const [kind, fx] of kinds) {
      const [f, o, use] = SHAPE_OF[fx];
      const b = f(2, o as never);
      const F = Math.max(b.F ?? FRAMES[2], A.frames);
      add(`combo_${id}_${kind}`, `${c.name}${kind === 'act' ? '' : ` · ${kind}`}`, '삼국지 TD · 조합', use, 34, recipe(c.name, 2, [...b.layers, accent(`cb_${id}`, A.frames, A.frames)], PAL_OF[id], { impact: b.imp, frames: F }));
    }
  }
}

// 백귀야행 mini-bosses' skills (2026-11-14): a recolored pixelfx accent (scripts/fx-accents.mjs yk_<kind>) over a few
// sa-fx layers of their own (glow, ring, sparks), at the boss (갓파 / 기: at their circle); yk_kui_hit on each general hit
{
  const SEA = ['#04203a', '#0a5a8a', '#2aa0d0', '#9ae8ff', '#f0ffff'], SKY = ['#0a1a3a', '#1f4a9a', '#4a9aff', '#bfe0ff', '#ffffff'];
  const GLD = ['#3a2604', '#9a6a10', '#f0c040', '#fff0a0', '#ffffff'], DUSK = ['#2a2238', '#4a3e62', '#7a6a98', '#b0a0cc', '#e8e0f4'];
  const SIL = ['#1a2230', '#5a6a80', '#b8c8dc', '#eef4ff', '#ffffff'], RED = ['#2a0404', '#8a1010', '#e83030', '#ff9a8a', '#fff0f0'];
  const WND = ['#0e2a30', '#3a7a86', '#9ad8e0', '#e8fbff'];
  const YK: [string, string, string[], (F: number, imp: number) => Layer[], 'add' | 'normal'][] = [
    ['kappa', '갓파 · 물보라', SEA, (F, i) => [{ type: 'ring', y: 0.7, aspect: 0.4, radius: ks([i - 1, 4], [F - 1, 30, 'out']), thick: 2, gaps: 10, opacity: ks([i - 1, 0], [i, 1], [F - 1, 0]) }], 'add'],
    ['jangsan', '장산범 · 괴성', DUSK, (F, i) => [0, 2, 4].map((d) => ({ type: 'ring', y: 0.5, aspect: 0.6, radius: ks([i + d, 4], [Math.min(F - 1, i + d + 6), 26, 'out']), thick: 1, opacity: ks([i + d - 1, 0], [i + d, 1], [Math.min(F - 1, i + d + 7), 0]) })), 'normal'],
    ['baize', '백택 · 벽사 부적', GLD, (F, i) => [{ type: 'glow', y: 0.5, radius: 22, aspect: 1.2, power: 1.6, strength: ks([0, 0], [i, 0.8, 'out'], [F - 1, 0]) }], 'add'],
    ['tengu', '텐구 · 돌풍', WND, (F, i) => [{ type: 'line', x0: 0.05, y0: 0.55, x1: 0.95, y1: 0.55, count: 3, spacing: 4, jitter: 3, head: ks([0, 0], [i, 1, 'out'], [F - 1, 1.5]), tail: 0.7, taper: 1, thick: 2 }], 'add'],
    ['imugi', '이무기 · 몸통 박치기', SEA, (F, i) => [{ type: 'flash', shape: 'diamond', y: 0.62, aspect: 1.8, size: ks([i - 1, 0], [i, 20, 'out'], [i + 4, 0, 'in']), falloff: 0.8 }, ...[0, 2].map((d) => ({ type: 'ring', y: 0.75, aspect: 0.35, radius: ks([i + d, 4], [F - 1, 30 - d * 4, 'out']), thick: 2, opacity: ks([i + d - 1, 0], [i + d, 1], [F - 1, 0]) })), { type: 'sparks', y: 0.75, count: 12, start: i, life: 7, outward: true, w: 20, h: 4, speed: 1.6, drag: 0.1, gravity: 0.06, angle: -90, spread: 140, shape: 'square', size: 1 }], 'add'],
    ['nue', '누에 · 먹구름', DUSK, (F) => [{ type: 'smoke', y: 0.55, w: 26, count: 10, start: 0, life: F - 2, rise: 0.15, spread: 0.6, sizeFrom: 4, sizeTo: 10, bright: 0.5 }, { type: 'sparks', y: 0.5, w: 24, h: 14, count: 5, start: 3, life: 4, outward: false, shape: 'streak', size: 1, palette: ['#3a2a6a', '#b0a0ff', '#ffffff'] }], 'normal'],
    ['bulgasari', '불가사리 · 쇠 먹기', SIL, (F, i) => [{ type: 'ring', y: 0.55, aspect: 0.8, radius: ks([0, 30], [i + 2, 8, 'in']), thick: 2, gaps: 8, opacity: ks([0, 0.4], [i, 1], [i + 3, 0]) }, { type: 'sparks', count: 14, start: 0, stream: i, life: 6, outward: false, w: 34, h: 26, speed: 1.4, drag: 0.1, shape: 'diamond', size: 1 }, { type: 'glow', y: 0.55, radius: 18, aspect: 1.1, power: 1.8, strength: ks([i, 0], [i + 2, 0.8, 'out'], [F - 1, 0]) }], 'add'],
    ['kui', '기 · 뇌고', SKY, (_F, i) => [{ type: 'flash', shape: 'circle', y: 0.55, size: ks([i - 1, 0], [i, 22, 'out'], [i + 4, 0, 'in']), falloff: 0.7 }], 'add'],
    ['shuten', '슈텐도지 · 술 마시기', RED, (F, i) => [{ type: 'glow', y: 0.55, radius: 20, aspect: 1.2, power: 1.6, strength: ks([0, 0], [i, 0.7, 'out'], [F - 1, 0]) }, { type: 'sparks', y: 0.75, w: 26, h: 4, count: 12, start: i - 1, stream: F - i - 3, life: 7, outward: false, angle: -90, spread: 30, speed: 0.9, gravity: -0.02, shape: 'streak', stretch: 2 }], 'add'],
  ];
  // (이무기 / 누에 / 불가사리 / 슈텐도지: their pixelfx accents did not read at this size or take the palette: sa-fx layers only)
  const OWN = new Set(['imugi', 'nue', 'bulgasari', 'shuten']);
  for (const [k, label, pal, extra, blend] of YK) {
    const key = `yk_${k}`, A = OWN.has(k) ? { frames: 14, impact: 3 } : ACCENTS[key];
    add(key, label, '삼국지 TD · 보스', 'at', 40, recipe(label, 2, [...extra(A.frames, A.impact), ...(OWN.has(k) ? [] : [accent(key, A.frames, A.frames)])], pal, { impact: A.impact, frames: A.frames, blend }));
  }
  const H = ACCENTS.yk_kui_hit;
  add('yk_kui_hit', '기 · 뇌고 (기절)', '삼국지 TD · 보스', 'at', 18, recipe('뇌고 기절', 1, [accent('yk_kui_hit', H.frames, H.frames)], SKY, { impact: H.impact, frames: H.frames }));
  const d = rainHit(1);
  add('yk_kappa_hit', '갓파 · 물보라 (젖음)', '삼국지 TD · 보스', 'at', 18, recipe('물보라 젖음', 1, d.layers, SEA, { impact: d.imp }));
}

// 일기토 (2026-11-17): the champions' five skills (at the aim: a cleave's cone / a slam's circle / a charge's end / each
// volley target / a hex circle), a general's hit, a knocked-out general's stars and the win burst. A recolored pixelfx
// accent (scripts/fx-accents.mjs du_<key>) over a couple of sa-fx layers each
{
  const RED = ['#2a0404', '#8a1010', '#e83030', '#ff9a8a', '#fff0f0'], DUST = ['#4a3c2a', '#7a6a50', '#a8967a', '#d0c0a0', '#ece2cc'];
  const SIL = ['#1a2230', '#5a6a80', '#b8c8dc', '#eef4ff', '#ffffff'], VIO = ['#1a0a2a', '#4a1a7a', '#9a4ae0', '#d8a8ff', '#fff0ff'];
  const GLD = ['#3a2604', '#9a6a10', '#f0c040', '#fff0a0', '#ffffff'], WHT = ['#30343c', '#7a808c', '#c8ccd4', '#f4f6fa', '#ffffff'];
  const DU: [string, string, string[], (F: number, i: number) => Layer[], 'add' | 'normal', number][] = [
    ['cleave', '일기토 · 적장 휘두르기', RED, (F, i) => [{ type: 'sparks', y: 0.55, count: 10, start: i, life: 6, outward: true, w: 30, h: 10, speed: 1.6, drag: 0.12, shape: 'streak', size: 1 }, { type: 'glow', y: 0.55, radius: 18, aspect: 1.6, power: 1.8, strength: ks([i - 1, 0], [i, 0.7, 'out'], [F - 1, 0]) }], 'add', 40],
    ['slam', '일기토 · 적장 내려찍기', DUST, (F, i) => [0, 2].map((d) => ({ type: 'ring', y: 0.75, aspect: 0.35, radius: ks([i + d, 4], [F - 1, 30 - d * 5, 'out']), thick: 2, opacity: ks([i + d - 1, 0], [i + d, 1], [F - 1, 0]) })), 'normal', 40],
    ['charge', '일기토 · 적장 돌격', RED, (F, i) => [{ type: 'line', x0: 0.05, y0: 0.55, x1: 0.95, y1: 0.55, count: 3, spacing: 4, jitter: 2, head: ks([0, 0], [i, 1, 'out'], [F - 1, 1.4]), tail: 0.6, taper: 1, thick: 2 }], 'add', 40],
    ['volley', '일기토 · 적장 일제 사격', SIL, (_F, i) => [{ type: 'sparks', y: 0.6, count: 8, start: i, life: 5, outward: true, w: 16, h: 6, speed: 1.2, drag: 0.15, shape: 'square', size: 1 }], 'add', 28],
    ['hex', '일기토 · 적장 요술', VIO, (F, i) => [{ type: 'ring', y: 0.7, aspect: 0.45, radius: ks([0, 26], [i + 2, 10, 'in']), thick: 2, gaps: 8, opacity: ks([0, 0.3], [i, 1], [F - 1, 0]) }, { type: 'glow', y: 0.55, radius: 16, aspect: 1.1, power: 1.6, strength: ks([i, 0], [i + 2, 0.8, 'out'], [F - 1, 0]) }], 'add', 40],
    ['hit', '일기토 · 장수 피격', WHT, () => [], 'add', 14],
    ['ko', '일기토 · 장수 쓰러짐', GLD, () => [], 'add', 20],
    ['win', '일기토 · 승리', GLD, (_F, i) => [{ type: 'flash', shape: 'circle', y: 0.5, size: ks([i - 1, 0], [i, 24, 'out'], [i + 5, 0, 'in']), falloff: 0.7 }], 'add', 44],
  ];
  for (const [k, label, pal, extra, blend, scale] of DU) {
    const key = `du_${k}`, A = ACCENTS[key];
    add(key, label, '삼국지 TD · 일기토', 'at', scale, recipe(label, 2, [...extra(A.frames, A.impact), accent(key, A.frames, A.frames)], pal, { impact: A.impact, frames: A.frames, blend }));
  }
}

// 신화 (2026-11-19): the 4 -> 1 merge (a big prismatic burst), the mythic aura at the feet (a soft rainbow ring and rising
// light, shown every ~1.4 s) and each mythic skill's moment: a recolored pixelfx accent (scripts/fx-accents.mjs my_<key>)
// over a few sa-fx layers
{
  const PRISM = ['#3a0a5a', '#e0306a', '#ffb030', '#6af0a0', '#eaf6ff'], RB = ['#ff5a5a', '#ffb84a', '#ffe95a', '#6af08a', '#5ad8ff', '#8a7aff', '#ff6ae0'];
  const GLD = ['#3a2604', '#9a6a10', '#f0c040', '#fff0a0', '#ffffff'], FIRE = ['#3a0a04', '#9a2410', '#ff6a2a', '#ffc060', '#fff4d0'];
  const glowL = (F: number, i: number, r = 20): Layer => ({ type: 'glow', y: 0.55, radius: r, aspect: 1.2, power: 1.6, strength: ks([0, 0], [i, 0.8, 'out'], [F - 1, 0]) });
  const ringL = (F: number, i: number, r = 30, pal?: string[]): Layer => ({ type: 'ring', y: 0.78, aspect: 0.35, radius: ks([i, 4], [F - 1, r, 'out']), thick: 2, gaps: 10, opacity: ks([i - 1, 0], [i, 1], [F - 1, 0]), ...(pal ? { palette: pal } : {}) });
  const MY: [string, string, string[], (F: number, i: number) => Layer[], 'add' | 'normal', number][] = [
    ['merge', '신화 강림 · 합체', PRISM, (F, i) => [{ type: 'flash', shape: 'circle', y: 0.5, size: ks([i - 1, 0], [i, 30, 'out'], [i + 6, 0, 'in']), falloff: 0.6 }, ringL(F, i, 44, RB), ringL(F, i + 2, 36, RB), { type: 'sparks', y: 0.5, count: 22, start: i, life: 9, outward: true, w: 30, h: 24, speed: 1.8, drag: 0.08, shape: 'diamond', size: 1, palette: RB }], 'add', 56],
    ['caocao', '신화 조조 · 천하통일', PRISM, (F, i) => [glowL(F, i, 24), ringL(F, i, 34)], 'add', 48],
    ['guanyu', '신화 관우 · 오관참육장', ['#0a2a14', '#1f6a34', '#3fb05a', '#9ff0a8', '#f0fff0'], (F, i) => [glowL(F, i)], 'add', 44],
    ['lubu', '신화 여포 · 배신', ['#2a0608', '#7a1018', '#d02a2a', '#ff8a6a', '#fff0e0'], (F, i) => [glowL(F, i, 16)], 'add', 32],
    ['xiangyu', '신화 항우 · 파부침주', ['#2a0608', '#7a1018', '#d02a2a', '#ff8a6a', '#fff0e0'], (F, i) => [glowL(F, i, 22), ringL(F, i, 30)], 'add', 48],
    ['nobunaga', '신화 노부나가 · 삼단 철포', FIRE, (F, i) => [{ type: 'smoke', y: 0.55, w: 22, count: 8, start: i, life: F - i - 1, rise: 0.2, spread: 0.5, sizeFrom: 3, sizeTo: 8, bright: 0.7 }], 'normal', 40],
    ['cannon', '신화 이순신 · 판옥선 포대', FIRE, () => [], 'add', 22],
    ['cannon_hit', '신화 이순신 · 포탄', FIRE, () => [], 'add', 22],
    ['dengai', '신화 등애 · 적진 잠입', ['#4a3c2a', '#7a6a50', '#a8967a', '#d0c0a0', '#ece2cc'], () => [], 'normal', 30],
    ['zhouyu', '신화 주유 · 적벽 연소', FIRE, () => [], 'add', 22],
    ['lukang', '신화 육항 · 양육지교', ['#0a2a14', '#1f6a34', '#3fb05a', '#9ff0a8', '#f0fff0'], (_F, i) => [{ type: 'sparks', y: 0.6, count: 8, start: i, life: 7, outward: false, angle: -90, spread: 40, speed: 0.6, gravity: -0.02, shape: 'plus', size: 1 }], 'add', 30],
    ['gwanggaeto', '신화 광개토대왕 · 비문 폭발', GLD, (F, i) => [{ type: 'flash', shape: 'circle', y: 0.5, size: ks([i - 1, 0], [i, 28, 'out'], [i + 5, 0, 'in']), falloff: 0.7 }, ringL(F, i, 44)], 'add', 56],
    ['gwanggaeto_hit', '신화 광개토대왕 · 폭발 적중', GLD, () => [], 'add', 22],
    ['stele', '신화 광개토대왕 · 비문 한 줄', GLD, () => [], 'add', 30],
    // 광개토대왕릉비: the landing - a white-hot flash, a prismatic shock ring and a dust ring, debris flung out and falling,
    // dust rising; the crumbling - a smaller dust burst and falling chunks (normal blend: dust is dark)
    ['stele_impact', '신화 광개토대왕 · 능비 낙하', ['#2a2216', '#5a4a34', '#8a7a5e', '#c8b896', '#f4ead4'], (F, i) => [
      { type: 'flash', shape: 'circle', y: 0.7, size: ks([i - 1, 0], [i, 34, 'out'], [i + 4, 0, 'in']), falloff: 0.5 },
      ringL(F, i, 58, RB), ringL(F, i + 1, 46),
      { type: 'sparks', y: 0.72, count: 26, start: i, life: 11, outward: true, w: 34, h: 10, speed: 2.2, drag: 0.04, gravity: 0.09, shape: 'square', size: 2 },
      { type: 'smoke', y: 0.75, w: 46, count: 12, start: i, life: F - i - 1, rise: 0.15, spread: 0.9, sizeFrom: 4, sizeTo: 12, bright: 0.8 },
    ], 'normal', 112],
    ['stele_crumble', '신화 광개토대왕 · 능비 붕괴', ['#2a2216', '#5a4a34', '#8a7a5e', '#c8b896', '#f4ead4'], (F, i) => [
      { type: 'sparks', y: 0.5, count: 16, start: i, life: 10, outward: true, w: 20, h: 26, speed: 1.4, drag: 0.03, gravity: 0.1, shape: 'square', size: 2 },
      { type: 'smoke', y: 0.7, w: 34, count: 9, start: i, life: F - i - 1, rise: 0.25, spread: 0.7, sizeFrom: 3, sizeTo: 9, bright: 0.75 },
    ], 'normal', 72],
  ];
  for (const [k, label, pal, extra, blend, scale] of MY) {
    const key = `my_${k}`, A = ACCENTS[key];
    add(key, label, '삼국지 TD · 신화', 'at', scale, recipe(label, 3, [...extra(A.frames, A.impact), accent(key, A.frames, A.frames)], pal, { impact: A.impact, frames: A.frames, blend }));
  }
  // the aura (no accent): a slow prismatic ground ring and a few rising motes, at the feet
  const F = 20;
  add('my_aura', '신화 · 오라', '삼국지 TD · 신화', 'at', 40, recipe('신화 오라', 3, [
    { type: 'ring', y: 0.8, aspect: 0.32, radius: ks([0, 10], [F - 1, 24, 'out']), thick: 2, gaps: 12, spin: ks([0, 0], [F - 1, 60]), opacity: ks([0, 0], [3, 0.9], [F - 1, 0]), palette: RB },
    { type: 'sparks', y: 0.78, w: 26, h: 4, count: 7, start: 1, stream: F - 8, life: 9, outward: false, angle: -90, spread: 20, speed: 0.55, gravity: -0.01, shape: 'diamond', size: 1, palette: RB },
  ], PRISM, { impact: 3, frames: F, blend: 'add' }));
}

// ---------------------------------------------------------------- write
const DIR = new URL('../art/fx-recipes/', import.meta.url);
mkdirSync(DIR, { recursive: true });
for (const f of readdirSync(DIR)) if (f.endsWith('.safx.json')) rmSync(new URL(f, DIR));
for (const e of out) {
  // blend: smoke-only / ink recipes normal (dark colors vanish when added)
  writeFileSync(new URL(`${e.key}.safx.json`, DIR), JSON.stringify(e.recipe, null, 1) + '\n');
}
/**
 * Where an effect sits on a unit: a ground aura (a flat ring low in the canvas: aura shapes, kit / 각성 auras, 風) is
 * 'feet' with its ring's height as the pivot (that line goes on the unit's baseline); everything else 'body' (the canvas
 * centre on the torso / the point). scripts/build-fx.mjs -> sheets.json; src/game/vfx.ts places by it.
 */
function anchorOf(rec: Record<string, unknown>): { anchor: 'feet' | 'body'; pivot: number } {
  const ring = (rec.layers as Layer[]).find((L) => L.type === 'ring' && typeof L.y === 'number' && (L.y as number) >= 0.75 && typeof L.aspect === 'number' && (L.aspect as number) <= 0.4);
  return ring ? { anchor: 'feet', pivot: ring.y as number } : { anchor: 'body', pivot: 0.5 };
}
writeFileSync(new URL('index.json', DIR), JSON.stringify(out.map(({ recipe, ...e }) => ({ ...e, ...anchorOf(recipe), file: `${e.key}.safx.json` })), null, 1) + '\n');
console.log(`${out.length} recipes -> art/fx-recipes/`);

// docs/fx-signature.md: every general's signature, from SIG (the one place it is written)
{
  const TIER = { 3: '고대', 2: '전설', 1: '희귀' } as Record<number, string>;
  const FACTION: Record<string, string> = {};
  for (const t of ['rare', 'legend', 'ancient'] as const) for (const g of GENERALS[t]) FACTION[g.id] = g.faction ?? '';
  const rows = Object.keys(G).sort((x, y) => RARITY[y] - RARITY[x]).map((id) => {
    const r = RARITY[id], how = r === 1 ? '공유 효과의 색·모양 변형' : `${ACCENTS[id] ? 'pixelfx 강조 + ' : ''}sa-fx 모티프 · 각성 전 가벼운 버전 / 각성 후 풀 버전`;
    return `| ${NAME[id]} | ${TIER[r]} | ${FACTION[id]} | ${SIG[id].d} | ${how} |`;
  });
  writeFileSync(new URL('../docs/fx-signature.md', import.meta.url), `# 장수 시그니처 효과

\`scripts/fx-recipes.ts\`의 SIG 표에서 자동으로 만든 목록 (\`npx tsx scripts/fx-recipes.ts\`). 고대·전설은 고유 효과:
각성 전에는 가벼운 버전(\`g_<id>\`: 기본 모양 + 시그니처 색 반짝임), 무기 각성 뒤에는 풀 시그니처(\`g_<id>_awk\`:
pixelfx 강조(\`scripts/fx-accents.mjs\`, 다시 칠한 pixelfx 효과) + sa-fx 모티프 + 각성 보너스, 타격 프레임 멈춤)를
유닛마다 3초에 한 번까지(각성 스킬은 항상), 그 사이는 가벼운 버전. 희귀(영웅)는 공유 모양의 색·모양 변형.

| 장수 | 등급 | 진영 | 시그니처 | 구현 |
|---|---|---|---|---|
${rows.join('\n')}
`);
}
