// Seeded RNG (mulberry32). State is a plain uint32 kept inside the sim state,
// so the whole simulation can be serialized, hashed and replayed.

export function nextU32(s: { rng: number }): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Float in [0, 1). */
export function rand(s: { rng: number }): number {
  return nextU32(s) / 4294967296;
}

/** Integer in [0, n). */
export function randInt(s: { rng: number }, n: number): number {
  return Math.floor(rand(s) * n);
}

/** Index picked by (not necessarily normalized) weights. */
export function pickWeighted(s: { rng: number }, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let r = rand(s) * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}

/** A fresh RNG state keyed by its parts (오늘의 도전: a roll that depends only on what is rolled, not on what came before). */
export function keyed(...parts: (number | string)[]): { rng: number } {
  let h = 0x811c9dc5;
  const mix = (v: number) => {
    h = Math.imul(h ^ (v >>> 0), 0x01000193) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  };
  for (const p of parts) {
    if (typeof p === 'number') mix(p);
    else {
      for (let i = 0; i < p.length; i++) mix(p.charCodeAt(i));
      mix(0xffff); // (a string's end: 'ab','c' != 'a','bc')
    }
  }
  return { rng: h };
}

/** The keyed state as one number (a unit's 오늘의 도전 identity). */
export const keyedId = (...parts: (number | string)[]): number => keyed(...parts).rng;
