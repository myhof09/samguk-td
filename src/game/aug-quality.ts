// Auto quality (증강 개인 first; every mode from 2026-12-11): the frame time is watched; when it stays slow the drawing steps down (fewer effects, trails and
// crowd details, a lower render resolution on a touch screen), and back up when there is room again (slow for 2.5 s to
// go down, fast for 8 s to go up, a pause between steps: no flicker). "효과 줄이기" and "저사양 모드" hold the lowest step.
// Every mode: step 2+ draws no unit glow and halves the particles (fewerFx); the other modes' touch screens keep their full
// resolution at step 0 (the look as it was) and cap it from step 1 (OTHER_DPR_CAP).
// `augQ.level` is read-only for the rest of the game's drawing: 0 full, 1 lighter, 2 light, 3 lowest.
import { prefs } from './prefs';

export const augQ = { level: 0, ema: 16 };
if (import.meta.env.DEV) (window as unknown as { __augQ: unknown }).__augQ = augQ; // (the perf scripts read the step it settled on)
const DPR_CAP = [1.5, 1.5, 1.25, 1];
const OTHER_DPR_CAP = [Infinity, 2, 1.5, 1.25];
let slow = 0;
let fast = 0;
let hold = 0;

/** The render resolution cap (devicePixelRatio) of the current step, on touch screens (증강 개인 / the other modes). */
export const augDprCap = (aug = true) => (aug ? DPR_CAP : OTHER_DPR_CAP)[augQ.level];
/** Fewer particles (half): 효과 줄이기, or the drawing stepped down to 2+ (저사양 모드: always). */
export const fewerFx = () => prefs.reduceFx || augQ.level >= 2;

/** One frame (ms since the last one) of a 증강 개인 game. Returns true when the step changed. */
export function augQualityFrame(dt: number): boolean {
  const d = Math.min(dt, 250);
  augQ.ema = augQ.ema * 0.9 + d * 0.1;
  const before = augQ.level;
  if (prefs.reduceFx || prefs.lowSpec) augQ.level = 3;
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
