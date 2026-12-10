// 일기토 arena floor (2026-12-10, the user): a painted duel ground (GPT image via the Codex image tool, user-directed;
// style reference: our own map art; art/duel/) laid over the arena box in every mode with duels (1인: the right-hand
// board, 2인 / 4인: over the map's middle). Loaded only when a duel starts; one 864x672 WebP (2x the arena: phones draw
// it scaled). Ambient, subtle (the art's edges are busy): the six banners sway a little, the four torches flicker;
// 이펙트 줄이기: the still image only. It sits under everything of the duel (depth -13: over the map art, under the
// field graphics, fighters, HP bars and names).
import Phaser from 'phaser';
import floorUrl from '../../art/duel/duel_floor.webp?url';

const KEY = 'duel_floor';
const GLOW = 'duel_glow';
const ART = { w: 864, h: 672 };
/** The banners' cloth in the art (px): x, y, w, h - hung from the top edge (it sways from there). */
const BANNERS: [number, number, number, number][] = [
  [2, 116, 36, 104], [2, 258, 44, 116], [2, 402, 38, 118],
  [826, 116, 38, 104], [820, 258, 42, 116], [826, 402, 38, 118],
];
/** The torches' flames in the art (px). */
const TORCHES: [number, number][] = [[186, 40], [678, 40], [152, 598], [708, 598]];
const DEPTH = -13;

export class DuelFloor {
  private img?: Phaser.GameObjects.Image;
  private banners: Phaser.GameObjects.Image[] = [];
  private glows: Phaser.GameObjects.Image[] = [];
  private loading = false;

  constructor(private scene: Phaser.Scene) {}

  private ready(): boolean {
    const sc = this.scene;
    if (sc.textures.exists(KEY)) return true;
    if (!this.loading) {
      this.loading = true;
      sc.load.image(KEY, floorUrl);
      sc.load.once(`filecomplete-image-${KEY}`, () => {
        const tex = sc.textures.get(KEY);
        BANNERS.forEach(([x, y, w, h], i) => tex.add(`b${i}`, 0, x, y, w, h));
      });
      sc.load.start();
    }
    return false;
  }

  /** Every frame: the arena box (world px) while a duel is on, null otherwise. False while the image is still loading
   *  (the caller draws its plain floor meanwhile). */
  draw(box: { x: number; y: number; w: number; h: number } | null, now: number, calm: boolean): boolean {
    if (!box) {
      if (this.img?.visible) for (const o of [this.img, ...this.banners, ...this.glows]) o.setVisible(false);
      return false;
    }
    if (!this.ready()) return false;
    const sc = this.scene;
    const k = box.w / ART.w;
    if (!this.img) {
      this.img = sc.add.image(0, 0, KEY, '__BASE').setOrigin(0, 0).setDepth(DEPTH); // (the whole picture: with the banner frames added, the default frame would be the first banner)
      this.banners = BANNERS.map((_, i) => sc.add.image(0, 0, KEY, `b${i}`).setOrigin(0.5, 0).setDepth(DEPTH + 0.01));
      if (!sc.textures.exists(GLOW)) {
        const c = sc.textures.createCanvas(GLOW, 32, 32)!;
        const g = c.getContext();
        const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 32, 32);
        c.refresh();
      }
      this.glows = TORCHES.map(() => sc.add.image(0, 0, GLOW).setDepth(DEPTH + 0.02).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffa040));
    }
    this.img.setPosition(box.x, box.y).setDisplaySize(box.w, box.h).setVisible(true);
    BANNERS.forEach(([x, y, w], i) => {
      // a gentle sway from the top edge (each its own phase); calm: still (the art itself shows them)
      const b = this.banners[i];
      b.setVisible(!calm);
      if (calm) return;
      b.setPosition(box.x + (x + w / 2) * k, box.y + y * k).setScale(k).setRotation(Math.sin(now / 1100 + i * 1.7) * 0.022);
    });
    TORCHES.forEach(([x, y], i) => {
      const gl = this.glows[i];
      gl.setVisible(!calm);
      if (calm) return;
      // a flicker: two sines out of step and a small jitter
      const f = 0.5 + 0.25 * Math.sin(now / 90 + i * 2.1) + 0.15 * Math.sin(now / 37 + i) + 0.1 * Math.random();
      gl.setPosition(box.x + x * k, box.y + y * k).setScale((1.1 + 0.15 * f) * k * 1.6).setAlpha(0.18 + 0.22 * f);
    });
    return true;
  }
}
