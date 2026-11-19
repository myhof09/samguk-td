// 신화 grade color: one shared slowly shifting rainbow (the field ring, the name labels, the glow), stepped at
// STEP_MS so a label's texture re-renders a few times a second at most. The DOM uses the CSS gradient (.tier-6).
const PERIOD = 6000; // ms for one turn of the hue
const STEP_MS = 120;

function hsl(h: number, s: number, l: number): number {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

/** The rainbow now (0xRRGGBB); `shift` 0..1 moves along it (several things at once, not all one color). */
export function rainbowHex(now: number, shift = 0, light = 0.62): number {
  const t = Math.floor(now / STEP_MS) * STEP_MS;
  return hsl(((t / PERIOD + shift) % 1) * 360, 0.95, light);
}

export const rainbowCss = (now: number, shift = 0, light = 0.7): string => '#' + rainbowHex(now, shift, light).toString(16).padStart(6, '0');
