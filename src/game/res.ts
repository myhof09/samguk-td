// The game canvas's render resolution: device pixels per stage pixel (src/game/stage.ts sets it from the stage scale x
// devicePixelRatio). The canvas is that many times larger than the 1200x720 stage and shown at the stage size; the
// main camera zooms by it, so sprites are drawn at the screen's real resolution (no stretching of a small canvas).
export let RES = 1;
export function setRes(r: number) {
  RES = r;
}
