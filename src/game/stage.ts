// The stage: map canvas + HUD in one fixed 1200x720 box, scaled as a whole to fit the window (aspect kept,
// centered). Integer scale when it costs little, otherwise the exact fit. The canvas renders at the screen's own
// resolution (src/game/res.ts). Phaser maps clicks
// through the scaled canvas bounds (scale.refresh after every change).
//
// Phones held sideways (both editions; onestore: tablets too, a touch screen): the stage takes the screen's own shape
// and fills it edge to edge (720 high, as wide as the screen's aspect needs); the buttons sit in a top bar and a left
// column inside the safe area (notch / camera hole / home bar), and the game camera draws the field in the space left
// over, my camp up close; a drag on empty ground looks at the other one (src/game/scene.ts framePhone).
// Desktop: the plain fit.

import { augDprCap } from './aug-quality';
import type Phaser from 'phaser';
import { CANVAS_H, CANVAS_W } from './scene';
import { PHONE_BAR, PHONE_COL, PHONE_VIEW, setRes, setStageShape, STAGE_WIDTH } from './res';
import { sdkInfo } from '../platform/onestore';
import { t } from '../i18n';

/** Portrait phones: the thumb area's height at the bottom (css px, above the home indicator): the action row (L) and
 *  the corner row (M) with their gaps. */
export const THUMB_CSS = 86; // (the bottom bar 56 + the synergy strip 30)

export interface PhoneLayout {
  on: boolean;
  sw: number; // stage width (stage px)
}
let phone: PhoneLayout = { on: false, sw: CANVAS_W };
const listeners: ((l: PhoneLayout) => void)[] = [];
/** The phone layout now and whenever it changes (src/game/ui.ts moves the buttons to the screen's edges). */
export function onPhoneLayout(f: (l: PhoneLayout) => void) {
  listeners.push(f);
  f(phone);
}

/** Safe-area insets in screen px (a notch or the home bar), read from a probe that uses env(). */
let probe: HTMLDivElement | null = null;
function insets() {
  const fake = (window as unknown as { __insets?: { l: number; r: number; t: number; b: number } }).__insets; // tests: a notch
  if (fake) return fake;
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
  }
  const cs = getComputedStyle(probe);
  const env = { l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0, t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0 };
  if (env.l || env.r || env.t || env.b) return env; // the browser knows the notch: only the side that has one
  // inside the ONE store app without env(): its insets are device px (css px x dpr); at most a notch's width
  const sa = sdkInfo()?.safeArea;
  if (!sa) return env;
  const css = (v: number) => Math.min(48, (v || 0) / (window.devicePixelRatio || 1));
  return { l: css(sa.left), r: css(sa.right), t: css(sa.top), b: css(sa.bottom) };
}

export function mountStage(game: Phaser.Game) {
  const stage = document.getElementById('stage')!;
  const root = document.documentElement;
  let hint: HTMLDivElement | null = null;
  let vhProbe: HTMLDivElement | null = null;
  let size = '';
  const fit = () => {
    const top = document.getElementById('sandbox')?.offsetHeight ?? 0; // sandbox tool bar above the stage
    const coarse = matchMedia('(pointer: coarse)').matches;
    // (iOS Safari / the home-screen app: innerHeight can lag the real screen - the dynamic viewport probe and the visual
    // viewport give the full height, so no black strip is left under or over the stage)
    if (!vhProbe) {
      vhProbe = document.createElement('div');
      vhProbe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100dvh;visibility:hidden;pointer-events:none';
      document.body.append(vhProbe);
    }
    const w = window.innerWidth;
    const h = Math.max(window.innerHeight, vhProbe.offsetHeight || 0, Math.round(window.visualViewport?.height ?? 0)) - top;
    // phones (a touch screen under ~768 px on its short side) are PORTRAIT ONLY: held sideways, a full-screen "turn it
    // upright" overlay; tablets and desktops keep the plain fit (the landscape / desktop layout)
    const isPhone = coarse && Math.min(w, h) < 768;
    const sideways = isPhone && w > h;
    root.classList.toggle('sideways', sideways);
    if (sideways && !hint) {
      hint = document.createElement('div');
      hint.className = 'rotatehint';
      hint.innerHTML = `<div><svg class="rotico" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="20" width="44" height="24" rx="4"/><path d="M46 29v6"/><path d="M22 14a20 20 0 0 1 18-4" /><path d="M40 10l0 4 -4 0"/></svg><p>${t('휴대폰을 세로로 돌려 주세요')}</p></div>`;
      document.body.append(hint);
    }
    const on = isPhone && h >= w;
    // every screen's safe area in css px (the title, the lobby, sheets: var(--ins-t) ...): env() where the browser
    // knows it, else the page's own (window.__insets: the Play app, tests) or the ONE store app's
    {
      const ins = insets();
      root.style.setProperty('--ins-t', `${ins.t}px`);
      root.style.setProperty('--ins-r', `${ins.r}px`);
      root.style.setProperty('--ins-b', `${ins.b}px`);
      root.style.setProperty('--ins-l', `${ins.l}px`);
    }
    let k: number;
    let sw = CANVAS_W;
    let x: number;
    let y: number;
    if (on) {
      // edge to edge: 720 stage px high, as wide as the (upright) screen - a narrow stage (~330 stage px at 393x852)
      k = h / CANVAS_H;
      sw = Math.round(w / k);
      x = 0;
      y = top;
      const ins = insets();
      root.style.setProperty('--sal', `${Math.round(ins.l / k)}px`);
      root.style.setProperty('--sar', `${Math.round(ins.r / k)}px`);
      root.style.setProperty('--sat', `${Math.round(ins.t / k)}px`);
      root.style.setProperty('--sab', `${Math.round(ins.b / k)}px`);
      // every tap target at least 44 css px (--tap, stage px): the bar, the column and the zoom buttons grow with it
      const tap = Math.ceil(44 / k);
      // the floating left panel's width with its margin (gold, 뽑기, 합성, 강화; pop-ups open right of it) and the thin
      // top bar (36 css px); the map is full-bleed under both (docs/mockups/ingame_phone_mockup.png)
      const col = Math.max(PHONE_COL, Math.ceil(112 / k));
      const bar = Math.max(PHONE_BAR, Math.ceil(70 / k)); // (portrait: line 1 - the chips, 2배속, ☰ - and the thin 다음 웨이브 line)
      // 증강 개인's card panel: sized from the VISIBLE height (the visual viewport / dynamic viewport, never the tall layout one),
      // minus the home-indicator inset; its height is ~1.46 x the card width + ~100 stage px of rows; it may take the screen
      // under the top bar (~64 css px) and a strip of map: the cards shrink to fit (3-card row + reroll + timer all visible)
      {
        const vis = Math.min(h, Math.round(window.visualViewport?.height ?? h)) || h;
        const room = (vis - ins.b - 64 - 56) / k - 104; // (56: the gold bar under the panel)
        root.style.setProperty('--augcw', `${Math.round(Math.max(104, Math.min(210, room / 1.4583)))}px`);
      }
      root.style.setProperty('--tap', `${tap}px`);
      root.style.setProperty('--phcol', `${col}px`);
      root.style.setProperty('--phbar', `${bar}px`);
      // the free area my camp is framed into (the camera itself covers the whole screen): under the bar, inside the
      // notch / home-indicator insets (the barracks stay above the home indicator)
      PHONE_VIEW.x = Math.round(ins.l / k) + 4;
      PHONE_VIEW.y = Math.round(ins.t / k) + bar;
      PHONE_VIEW.r = Math.round(ins.r / k) + 4;
      // (the bottom bar's content a little into the home-indicator inset - no dead band under it - and the synergy strip)
      PHONE_VIEW.b = Math.round(Math.max(ins.b - 18, 2) / k) + Math.ceil(THUMB_CSS / k);
    } else {
      const exact = Math.min(w / CANVAS_W, h / CANVAS_H);
      const whole = Math.floor(exact);
      k = whole >= 1 && whole / exact >= 0.88 ? whole : exact;
      x = Math.round((w - CANVAS_W * k) / 2);
      y = top + Math.round((h - CANVAS_H * k) / 2);
    }
    stage.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    stage.style.width = `${sw}px`;
    root.style.setProperty('--stage-k', String(k));
    root.style.setProperty('--stage-w', `${sw}px`);
    root.classList.toggle('phonecam', on);
    // the empty side margin next to the map, in stage px: the 증강 개인 panel moves into it when it fits (style.css .aughud)
    root.style.setProperty('--stage-mx', `${x / k}px`);
    root.classList.toggle('augside', !on && x / k >= 270);
    // a small stage on a touch screen (a phone held sideways): bigger frequent buttons (style.css html.tight)
    root.classList.toggle('tight', k < 0.8 && coarse);
    // render at the screen's resolution: the canvas backing store is RES x the stage, its CSS size stays the stage's
    // (a touch screen: the resolution is capped lower when the game runs slowly, 증강 개인 always a little: aug-quality.ts)
    const dpr = coarse ? Math.min(window.devicePixelRatio || 1, augDprCap(document.body.classList.contains('augmode'))) : window.devicePixelRatio || 1;
    const res = Math.max(1, Math.min(3, Math.round(k * dpr * 4) / 4));
    const shape = `${sw}x${res}x${on}`;
    if (shape !== size) {
      size = shape;
      setRes(res);
      setStageShape(sw, on);
      game.scale.resize(Math.round(sw * res), Math.round(CANVAS_H * res));
      game.events.emit('renderres', res);
    }
    game.canvas.style.width = `${STAGE_WIDTH}px`;
    game.canvas.style.height = `${CANVAS_H}px`;
    game.scale.refresh();
    if (on !== phone.on || sw !== phone.sw) {
      phone = { on, sw };
      for (const f of listeners) f(phone);
    }
  };
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);
  window.visualViewport?.addEventListener('resize', fit);
  // (iOS Safari: the toolbars sliding in / out move the visual viewport without a window resize - the input's canvas bounds follow)
  window.visualViewport?.addEventListener('scroll', () => game.scale.updateBounds());
  document.addEventListener('fullscreenchange', fit);
  document.addEventListener('webkitfullscreenchange', fit);
  game.events.once('ready', fit);
  fit();
  return fit;
}

export { toggleFullscreen } from './fullscreen';
