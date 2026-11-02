// pixelfx sheets (tools/pixelfx, rendered by `npm run fx:render <category/name>` into art/fx-pixelfx/<name>/):
// a transparent PNG + Aseprite-style JSON (frames with durations; meta.pixelfx: fps, loop, frame size, pivot, act;
// meta.play: impact frame / ms and blend, added by scripts/fx-render.mjs). Loaded as a Phaser atlas (its meta lands in
// texture.customData) and played by Vfx.pixelfx like the skill sheets: own frame durations, additive or normal blend,
// the pivot as origin, the ms until impact returned.

import Phaser from 'phaser';
import type { SheetMeta } from './vfx';

export interface PixelfxJson {
  frames: { filename: string; duration: number }[];
  meta: {
    pixelfx: { id: string; fps: number; loop: boolean; frames: number; frameSize: [number, number]; pivot: [number, number]; act?: { hits: { t: number; freeze: number }[] } };
    play?: { impactFrame: number; impactMs: number; blend: 'add' | 'normal'; freezeMs?: number };
  };
}

export interface PixelfxSheet extends SheetMeta {
  tex: string; // the atlas key
  names: string[]; // frame names, in order
  origin: [number, number]; // the pivot as a 0..1 origin
  freezeMs: number; // hit-stop the act asks for at impact (0: none)
}

/** The play data of a pixelfx sheet (JSON as written by scripts/fx-render.mjs, or a plain pixelfx --sheet JSON). */
export function pixelfxSheet(tex: string, j: PixelfxJson): PixelfxSheet {
  const p = j.meta.pixelfx;
  const durations = j.frames.map((f) => f.duration || Math.round(1000 / p.fps));
  const hit = p.act?.hits?.[0];
  const impactFrame = j.meta.play?.impactFrame ?? (hit ? Math.round(hit.t * p.fps) : 0);
  const clamp = Math.min(durations.length - 1, Math.max(0, impactFrame));
  return {
    tex,
    names: j.frames.map((f) => f.filename),
    frames: durations.length,
    durations,
    impactFrame: clamp,
    impactMs: durations.slice(0, clamp).reduce((a, b) => a + b, 0),
    blend: j.meta.play?.blend ?? 'add',
    size: Math.max(...p.frameSize),
    loop: p.loop,
    use: 'at',
    reach: 0,
    origin: [p.pivot[0] / p.frameSize[0], p.pivot[1] / p.frameSize[1]],
    freezeMs: j.meta.play?.freezeMs ?? Math.round((hit?.freeze ?? 0) * 1000),
  };
}

export const pixelfxKey = (name: string) => `pfx:${name}`;

/**
 * Queue a pixelfx sheet in a scene's loader: its PNG and JSON urls (in the game: import the two files from
 * art/fx-pixelfx/<name>/ with ?url). Outside preload, call scene.load.start() and play it on 'complete'.
 */
export function loadPixelfx(scene: Phaser.Scene, name: string, png: string, json: string) {
  if (!scene.textures.exists(pixelfxKey(name))) scene.load.atlas(pixelfxKey(name), png, json);
}

/** A loaded pixelfx atlas's play data (undefined: not loaded, or not a pixelfx sheet). */
export function loadedPixelfx(scene: Phaser.Scene, key: string): PixelfxSheet | undefined {
  if (!scene.textures.exists(key)) return undefined;
  const tex = scene.textures.get(key);
  const meta = (tex.customData as { meta?: PixelfxJson['meta'] }).meta;
  if (!meta?.pixelfx) return undefined;
  const frames = tex.getFrameNames(false).map((name) => ({ filename: name, duration: (tex.get(name).customData as { duration?: number }).duration ?? 0 }));
  frames.sort((a, b) => +a.filename.slice(a.filename.lastIndexOf(' ') + 1) - +b.filename.slice(b.filename.lastIndexOf(' ') + 1));
  return pixelfxSheet(key, { frames, meta });
}
