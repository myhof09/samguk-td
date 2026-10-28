// The stage: map canvas + HUD in one fixed 1200x720 box, scaled as a whole to fit the window (aspect kept,
// centered). Integer scale when it costs little, otherwise the exact fit. The canvas renders at the screen's own
// resolution (src/game/res.ts). Phaser maps clicks
// through the scaled canvas bounds (scale.refresh after every change).

import type Phaser from 'phaser';
import { CANVAS_H, CANVAS_W } from './scene';
import { RES, setRes } from './res';

export function mountStage(game: Phaser.Game) {
  const stage = document.getElementById('stage')!;
  const fit = () => {
    const top = document.getElementById('sandbox')?.offsetHeight ?? 0; // sandbox tool bar above the stage
    const w = window.innerWidth;
    const h = window.innerHeight - top;
    const exact = Math.min(w / CANVAS_W, h / CANVAS_H);
    const whole = Math.floor(exact);
    const k = whole >= 1 && whole / exact >= 0.88 ? whole : exact;
    const x = Math.round((w - CANVAS_W * k) / 2);
    const y = top + Math.round((h - CANVAS_H * k) / 2);
    stage.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    document.documentElement.style.setProperty('--stage-k', String(k));
    // a small stage on a touch screen (a phone held sideways): bigger frequent buttons (style.css html.tight)
    document.documentElement.classList.toggle('tight', k < 0.8 && matchMedia('(pointer: coarse)').matches);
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
  document.addEventListener('fullscreenchange', fit);
  game.events.once('ready', fit);
  fit();
  return fit;
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.().catch(() => {});
}
