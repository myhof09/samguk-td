// The game canvas's render resolution: device pixels per stage pixel (src/game/stage.ts sets it from the stage scale x
// devicePixelRatio). The canvas is that many times larger than the 1200x720 stage and shown at the stage size; the
// main camera zooms by it, so sprites are drawn at the screen's real resolution (no stretching of a small canvas).
export let RES = 1;
export function setRes(r: number) {
  RES = r;
}

/** Resolution for canvas text: at least the device pixels per world pixel (and 2), so text is never a stretched bitmap. */
export const textRes = () => Math.max(2, Math.ceil(RES * 2) / 2);

/**
 * The stage's width (stage px; the height is always 720). 1200 everywhere except phones held sideways, where
 * the canvas takes the screen's shape (src/game/stage.ts) and the camera shows my camp up close (src/game/scene.ts
 * framePhone).
 */
export let STAGE_WIDTH = 1200;
export let PHONE_CAM = false;
export function setStageShape(width: number, phoneCam: boolean) {
  STAGE_WIDTH = width;
  PHONE_CAM = phoneCam;
}

/** Phones: the left column's width and the top bar's height (stage px; src/style.css uses the same via --phcol / --phbar). */
export const PHONE_COL = 188;
export const PHONE_BAR = 62;
export const PHONE_ZOOM = 92; // the zoom buttons' column at the right edge (64 px buttons + padding + gap; style.css .zoomctl)
/** Phones: where the field is drawn (stage px from the left / top, and kept free at the right): right of the left
 *  column and under the top bar, so no button covers a board (src/game/stage.ts sets it, scene.ts framePhone uses it). */
export const PHONE_VIEW = { x: 0, y: 0, r: 0 };
