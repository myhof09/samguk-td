// Baked shapes for the per-frame unit marks (category icons, kingdom flags, buff marks, selection frames, auras).
// A Phaser Graphics fill path is triangulated on the CPU every frame it is drawn (earcut) and every line is rebuilt;
// with a full late-game field that was the biggest single cost of a frame. Each shape is drawn ONCE into a texture
// (BAKE times finer, so it stays sharp when the camera zooms in) and then shown as a pooled image: one quad, tinted
// and faded per frame like the shape was.
import Phaser from 'phaser';

const BAKE = 4;

/** A shape drawn around (0, 0) inside [-r, r] (both axes, world px), into texture `key` (once). */
export function bake(scene: Phaser.Scene, key: string, r: number, draw: (g: Phaser.GameObjects.Graphics) => void): string {
  if (scene.textures.exists(key)) return key;
  const size = Math.ceil(r * 2 * BAKE);
  // drawn by the canvas renderer into a canvas texture (Graphics.generateTexture), never into a GPU DynamicTexture: a
  // DynamicTexture baked mid-game could come out holding another draw on some GPUs (a buff mark showing in a kingdom
  // flag's place, an opaque square of the map's backdrop over a unit)
  const g = scene.make.graphics({}, false);
  g.setScale(BAKE);
  g.translateCanvas(r, r); // (the shape's (0, 0) in the texture's middle)
  draw(g);
  g.generateTexture(key, size, size);
  g.destroy();
  return key;
}

/** Pooled images at one depth: `put` each frame what is to be seen, `end` hides the rest. */
export class StampLayer {
  private pool: Phaser.GameObjects.Image[] = [];
  private used = 0;
  constructor(
    private scene: Phaser.Scene,
    private depth: number,
  ) {}

  /** Start a frame. */
  begin() {
    this.used = 0;
  }

  /** Texture `key` (from bake) centered at x, y; optional tint, alpha, depth (default: the layer's). */
  put(key: string, x: number, y: number, tint = 0xffffff, alpha = 1, depth = this.depth) {
    let img = this.pool[this.used];
    if (!img) {
      img = this.scene.add.image(0, 0, key).setScale(1 / BAKE);
      this.pool.push(img);
    } else if (img.texture.key !== key) img.setTexture(key);
    this.used++;
    img.setPosition(x, y).setVisible(true).setAlpha(alpha).setDepth(depth);
    if (img.tintTopLeft !== tint) img.setTint(tint);
    return img;
  }

  /** End a frame: the images not put this frame are hidden. */
  end() {
    for (let i = this.used; i < this.pool.length; i++) if (this.pool[i].visible) this.pool[i].setVisible(false);
  }
}
