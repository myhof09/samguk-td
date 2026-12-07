// 증강 개인 auto quality: the frame time is watched; when it stays slow the drawing steps down (fewer effects, trails and
// crowd details, a lower render resolution on a touch screen), and back up when there is room again (slow for 2.5 s to
// go down, fast for 8 s to go up, a pause between steps: no flicker). "효과 줄이기" holds the lowest step.
// `augQ.level` is read-only for the rest of the game's drawing: 0 full, 1 lighter, 2 light, 3 lowest.
import { prefs } from './prefs';

export const augQ = { level: 0, ema: 16 };
if (import.meta.env.DEV) (window as unknown as { __augQ: unknown }).__augQ = augQ; // (the perf scripts read the step it settled on)
const DPR_CAP = [1.5, 1.5, 1.25, 1];
let slow = 0;
let fast = 0;
let hold = 0;

/** The render resolution cap (devicePixelRatio) of the current step, on touch screens. */
export const augDprCap = () => DPR_CAP[augQ.level];

/** One frame (ms since the last one) of a 증강 개인 game. Returns true when the step changed. */
export function augQualityFrame(dt: number): boolean {
  const d = Math.min(dt, 250);
  augQ.ema = augQ.ema * 0.9 + d * 0.1;
  const before = augQ.level;
  if (prefs.reduceFx) augQ.level = 3;
  else if (hold > 0) hold -= d;
  else if (augQ.ema > 38) {
    fast = 0;
    if ((slow += d) > 2500 && augQ.level < 3) ((augQ.level += 1), (slow = 0), (hold = 3000));
  } else if (augQ.ema < 21) {
    slow = 0;
    if ((fast += d) > 8000 && augQ.level > 0) ((augQ.level -= 1), (fast = 0), (hold = 3000));
  } else (slow = 0, (fast = 0));
  return augQ.level !== before;
}
