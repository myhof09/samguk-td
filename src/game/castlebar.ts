// Castle HP bar on the map, over the castle gate (wood / metal frame), with the number. On damage the lost part
// first shows white, holds for a moment, then shrinks smoothly so the drop is visible. Green above 50%, yellow
// 25-50%, red below 25% (pulsing). Rendering only (reads the sim's castle HP); the top bar keeps its own HP chip.

import Phaser from 'phaser';
import { textRes } from './res';

const W = 124; // bar inside the frame (px)
const H = 12;
const HOLD_MS = 280; // the white part stays this long ...
const SHRINK_PER_MS = 0.06; // ... then shrinks this many HP per ms (a 10 HP hit: ~170 ms)

export class CastleBar {
  private g: Phaser.GameObjects.Graphics;
  private text: Phaser.GameObjects.Text;
  private shown = -1; // HP the white part reaches down to (the lagging value)
  private last = -1;
  private holdUntil = 0;

  constructor(scene: Phaser.Scene, private max: number) {
    this.g = scene.add.graphics().setDepth(45);
    this.text = scene.add
      .text(0, 0, '', { fontSize: '14px', fontStyle: 'bold', color: '#fff8e1', stroke: '#2b1a0e', strokeThickness: 3, resolution: textRes() })
      .setOrigin(0.5)
      .setDepth(46);
  }

  /** Shown or not (증강 개인: the partner's castle bar while a partner plays). */
  setVisible(on: boolean) {
    if (this.g.visible !== on) (this.g.setVisible(on), this.text.setVisible(on));
  }

  /** cx, top: where the bar goes (center x, top y of the frame). */
  update(now: number, dt: number, hp: number, cx: number, top: number) {
    hp = Math.min(this.max, Math.max(0, hp)); // (never past the bar)
    if (this.shown < 0 || hp > this.last) this.shown = hp; // start / new game / heal: no white part
    else if (hp < this.last) this.holdUntil = now + HOLD_MS; // a new hit restarts the hold
    this.last = hp;
    if (now >= this.holdUntil && this.shown > hp) this.shown = Math.max(hp, this.shown - SHRINK_PER_MS * dt);

    const g = this.g;
    g.clear();
    const x = Math.round(cx - W / 2);
    const y = Math.round(top);
    // frame: dark wood with a lighter rim and small iron corner studs
    g.fillStyle(0x3b2414, 1);
    g.fillRoundedRect(x - 5, y - 4, W + 10, H + 8, 3);
    g.lineStyle(2, 0x8a5a2b, 1);
    g.strokeRoundedRect(x - 5, y - 4, W + 10, H + 8, 3);
    g.fillStyle(0x9aa4ab, 1);
    for (const [sx, sy] of [[x - 3, y - 2], [x + W + 1, y - 2], [x - 3, y + H], [x + W + 1, y + H]]) g.fillRect(sx, sy, 2, 2);
    // trough
    g.fillStyle(0x140c06, 1);
    g.fillRect(x, y, W, H);
    // lost part (white), then the current HP
    const frac = hp / this.max;
    const lag = this.shown / this.max;
    if (lag > frac) {
      g.fillStyle(0xffffff, 0.95);
      g.fillRect(x + Math.round(W * frac), y, Math.round(W * (lag - frac)), H);
    }
    const color = frac > 0.5 ? 0x5cbf4f : frac >= 0.25 ? 0xf2c230 : 0xe03a2f;
    const alpha = frac < 0.25 ? 0.65 + 0.35 * Math.sin(now / 140) : 1;
    g.fillStyle(color, alpha);
    g.fillRect(x, y, Math.round(W * frac), H);
    g.fillStyle(0xffffff, 0.18); // a little shine on the upper half
    g.fillRect(x, y, Math.round(W * frac), Math.floor(H / 2) - 1);
    this.text.setText(`${Math.ceil(hp)}/${this.max}`).setPosition(cx, y + H / 2);
  }
}
