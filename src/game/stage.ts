// The stage: map canvas + HUD in one fixed 1200x720 box, scaled as a whole to fit the window (aspect kept,
// centered). Integer scale when it costs little, otherwise the exact fit. The canvas renders at the screen's own
// resolution (src/game/res.ts). Phaser maps clicks
// through the scaled canvas bounds (scale.refresh after every change).
//
// Phones (onestore edition, a touch screen held sideways, 16:9 and wider): the map fills the screen's height and the
// stage grows sideways to the screen's shape; the action buttons move into a column on each side (src/game/ui.ts
// phone columns), which may reach over the map's own side margin where nothing is played (2인 협동: river and trees)
// but never over a road, cell or slot. Too narrow for that (16:9 on the 경쟁 map): the map gets a little smaller.
// Safe-area insets (notch, home bar) are kept clear. Tablets (4:3, 16:10) and desktop: the plain fit.

import type Phaser from 'phaser';
import { CANVAS_H, CANVAS_W } from './scene';
import { RES, setRes } from './res';
import { ONESTORE } from '../edition';
import { currentPlayRects, setHudInset } from './hudfit';

export interface PhoneLayout {
  on: boolean;
  sw: number; // stage width (stage px)
  mapx: number; // the map's left edge in the stage
  col: number; // each side column's width
  inset: number; // how far a column reaches over the map's edge (0 when the screen is wide enough)
}
const COL_MIN = 132; // stage px (~70 screen px on a phone: one big button wide)
const COL_MAX = 210;
const PHONE_ASPECT = 1.7; // wider than this (16:9 = 1.78, 19.5:9, 20:9): side columns; else the plain fit

let phone: PhoneLayout = { on: false, sw: CANVAS_W, mapx: 0, col: 0, inset: 0 };
const listeners: ((l: PhoneLayout) => void)[] = [];
/** The phone layout now and whenever it changes (src/game/ui.ts moves the buttons). */
export function onPhoneLayout(f: (l: PhoneLayout) => void) {
  listeners.push(f);
  f(phone);
}

/** Safe-area insets in screen px (a notch or the home bar), read from a probe that uses env(). */
let probe: HTMLDivElement | null = null;
function insets() {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
  }
  const cs = getComputedStyle(probe);
  return { l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0, t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0 };
}

/** How far into the map a side column may reach: its free side margin (no road, cell or slot), stage px. */
function sideMargin(): number {
  const rs = currentPlayRects();
  if (!rs.length) return 0;
  const l = Math.min(...rs.map((r) => r.x));
  const r = CANVAS_W - Math.max(...rs.map((r) => r.x + r.w));
  return Math.max(0, Math.floor(Math.min(l, r) - 6));
}

export function mountStage(game: Phaser.Game) {
  const stage = document.getElementById('stage')!;
  const root = document.documentElement;
  let hint: HTMLDivElement | null = null;
  let margin = 0;
  const fit = () => {
    const top = document.getElementById('sandbox')?.offsetHeight ?? 0; // sandbox tool bar above the stage
    const coarse = matchMedia('(pointer: coarse)').matches;
    const ins = ONESTORE && coarse ? insets() : { l: 0, r: 0, t: 0, b: 0 };
    const w = window.innerWidth - ins.l - ins.r;
    const h = window.innerHeight - top - ins.t - ins.b;
    // a phone held upright (onestore): ask to turn it (the game is landscape)
    const upright = ONESTORE && coarse && h > w;
    root.classList.toggle('portrait', upright);
    if (upright && !hint) {
      hint = document.createElement('div');
      hint.className = 'rotatehint';
      hint.innerHTML = '<div><b>⟳</b><p>휴대폰을 가로로 돌려 주세요</p></div>';
      document.body.append(hint);
    }
    let next: PhoneLayout = { on: false, sw: CANVAS_W, mapx: 0, col: 0, inset: 0 };
    let k: number;
    if (ONESTORE && coarse && w / h >= PHONE_ASPECT) {
      margin = sideMargin();
      const full = CANVAS_H * (w / h); // the stage width at the full height
      const side = (full - CANVAS_W) / 2;
      if (side >= COL_MIN) {
        // 19.5:9, 20:9: room beside the map
        k = h / CANVAS_H;
        next = { on: true, sw: full, mapx: side, col: Math.min(COL_MAX, side), inset: 0 };
      } else if (side + margin >= COL_MIN) {
        // 16:9 - 18:9: the columns reach over the map's free margin
        k = h / CANVAS_H;
        next = { on: true, sw: full, mapx: side, col: COL_MIN, inset: Math.ceil(COL_MIN - side) };
      } else {
        // not even that (16:9 on the 경쟁 map, no free margin): the map a little smaller
        const sw = CANVAS_W + 2 * (COL_MIN - margin);
        k = Math.min(w / sw, h / CANVAS_H);
        next = { on: true, sw, mapx: (sw - CANVAS_W) / 2, col: COL_MIN, inset: margin };
      }
    } else {
      const exact = Math.min(w / CANVAS_W, h / CANVAS_H);
      const whole = Math.floor(exact);
      k = whole >= 1 && whole / exact >= 0.88 ? whole : exact;
    }
    const x = ins.l + Math.round((w - next.sw * k) / 2);
    const y = top + ins.t + Math.round((h - CANVAS_H * k) / 2);
    stage.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    stage.style.width = `${Math.round(next.sw)}px`;
    root.style.setProperty('--stage-k', String(k));
    root.style.setProperty('--mapx', `${Math.round(next.mapx)}px`);
    root.style.setProperty('--colw', `${Math.round(next.col)}px`);
    root.style.setProperty('--colin', `${next.inset}px`);
    setHudInset(next.inset);
    root.classList.toggle('phonewide', next.on);
    if (next.on !== phone.on || Math.round(next.col) !== Math.round(phone.col) || Math.round(next.sw) !== Math.round(phone.sw) || next.inset !== phone.inset) {
      phone = next;
      for (const f of listeners) f(phone);
    }
    // a small stage on a touch screen (a phone held sideways): bigger frequent buttons (style.css html.tight)
    root.classList.toggle('tight', k < 0.8 && coarse);
    // render at the screen's resolution: the canvas backing store is RES x the stage, its CSS size stays the stage's
    const res = Math.max(1, Math.min(3, Math.round(k * (window.devicePixelRatio || 1) * 4) / 4));
    if (res !== RES) {
      setRes(res);
      game.scale.resize(Math.round(CANVAS_W * res), Math.round(CANVAS_H * res));
      game.events.emit('renderres', res);
    }
    game.canvas.style.width = `${CANVAS_W}px`;
    game.canvas.style.height = `${CANVAS_H}px`;
    game.scale.refresh();
  };
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);
  document.addEventListener('fullscreenchange', fit);
  game.events.once('ready', fit);
  fit();
  // the map's free side margin changes with the map (2인 협동 / 경쟁 / 4인 and its camera): look again now and then
  // (cheap: ~100 rects, only on phones)
  if (ONESTORE)
    setInterval(() => {
      if (phone.on && sideMargin() !== margin) fit();
    }, 1000);
  return fit;
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}
