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
 * The stage's width (stage px; the height is always 720). 1200 everywhere except phones in the onestore edition, where
 * the canvas takes the screen's shape (src/game/stage.ts) and the camera shows my camp up close (src/game/scene.ts
 * framePhone).
 */
export let STAGE_WIDTH = 1200;
export let PHONE_CAM = false;
export function setStageShape(width: number, phoneCam: boolean) {
  STAGE_WIDTH = width;
  PHONE_CAM = phoneCam;
}
