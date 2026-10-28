// Screen-wide effects (the whole view), client only. During play effects stay at the unit / target; the whole view only
// gets a soft pulse for rare big moments (an ancient general revealed, 도원결의-type events, a boss falls): at most 15%
// opacity, one every few seconds, never stacked. 화면 번쩍임 줄이기 (default on) turns off every screen-wide pulse and
// shake (camera shakes of skills too).

import { prefs } from './prefs';

const GAP_MS = 4000; // at most one pulse per this long
let last = -GAP_MS;
let el: HTMLDivElement | null = null;

/** Screen-wide flashes and shakes allowed (화면 번쩍임 줄이기 off; 효과 줄이기 also turns shakes off). */
export const screenFxOn = () => !prefs.reduceFlash;

/** A soft full-view pulse in `color` (max 15% opacity, ~0.3 s) for a rare big moment. */
export function screenPulse(color = '#fff2cc') {
  if (!screenFxOn()) return;
  const now = performance.now();
  if (now - last < GAP_MS) return;
  last = now;
  const stage = document.getElementById('stage');
  if (!stage) return;
  if (!el) {
    el = document.createElement('div');
    el.className = 'screenpulse';
  }
  if (el.parentElement !== stage) stage.append(el);
  el.style.setProperty('--pulse', color);
  el.classList.remove('on');
  void el.offsetWidth; // restart the animation
  el.classList.add('on');
}
