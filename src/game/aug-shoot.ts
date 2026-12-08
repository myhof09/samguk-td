// 증강 개인 only: the chosen general's shooting animation (2026-12-09). Frames: art/sprites/shoot/<id>.png + .json, one
// trimmed atlas per general (art/units/build_shoot.py; meta.durations = ms per frame at the base pace, meta.release =
// the frame the arrow / bullet leaves on). Only the chosen general's atlas is loaded.
// Timing: the loop is laid so its release frame shows on each volley (the sim's shot); faster attacks play it faster
// (one loop per volley), slower ones at the base pace with the rest pose held between; very fast attacks show only the
// aim and release frames, so it never lags the shots. No volley for a while: the field sprite (idle).
const URLS = import.meta.glob('../../art/sprites/shoot/*.{png,json}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const SAME_VOLLEY = 30; // ms: shots this close are one volley
const FAST = 0.45;
const BREATH = { ms: 1800, px: 1, sy: 0.012, in: 400, out: 120 }; // idle: a 1.8 s loop, +-1 px, +1.2% height at the top; eased in / out (ms) // a volley period under this x the loop's base length: aim / release only

export class AugShoot {
  private id = '';
  private key = '';
  private names: string[] = [];
  private starts: number[] = [];
  private total = 0;
  private rel = 0;
  private last = -1;
  private period = 0;

  constructor(private scene: Phaser.Scene) {}

  /** The general's atlas (loaded once, in the background). */
  private want(id: string) {
    if (this.id === id) return;
    this.id = id;
    this.key = '';
    this.last = -1;
    this.period = 0;
    const png = URLS[`../../art/sprites/shoot/${id}.png`];
    const json = URLS[`../../art/sprites/shoot/${id}.json`];
    if (!png || !json) return;
    const key = `shoot_${id}`;
    const ready = () => {
      if (this.id !== id || !this.scene.textures.exists(key)) return;
      const tex = this.scene.textures.get(key);
      const meta = (tex.customData as { meta?: { durations?: number[]; release?: number } }).meta ?? {};
      const frames = tex.getFrameNames(false).sort((a, b) => +a.slice(a.lastIndexOf(' ') + 1) - +b.slice(b.lastIndexOf(' ') + 1));
      // each frame its own texture at the field sprite's size (the tier glow's shader reads a whole texture: on an
      // atlas frame it washed the figure out), 2x art drawn smaller: linear
      const src = tex.getSourceImage() as HTMLImageElement;
      this.names = frames.map((name, i) => {
        const f = tex.get(name);
        const k = `${key}:${i}`;
        if (!this.scene.textures.exists(k)) {
          const c = document.createElement('canvas');
          c.width = f.realWidth;
          c.height = f.realHeight;
          c.getContext('2d')!.drawImage(src, f.cutX, f.cutY, f.cutWidth, f.cutHeight, f.x, f.y, f.cutWidth, f.cutHeight);
          this.scene.textures.addCanvas(k, c)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
        }
        return k;
      });
      const d = meta.durations?.length === this.names.length ? meta.durations : this.names.map(() => 100);
      this.starts = d.map((_, i) => d.slice(0, i).reduce((p, c) => p + c, 0));
      this.total = d.reduce((p, c) => p + c, 0);
      this.rel = Math.min(this.names.length - 1, meta.release ?? Math.floor(this.names.length / 2));
      this.key = key;
    };
    if (this.scene.textures.exists(key)) return ready();
    this.scene.load.atlas(key, png, json);
    this.scene.load.once(`filecomplete-atlasjson-${key}`, ready);
    this.scene.load.start();
  }

  private bw = 1; // breath weight: 0 while shooting, eased back to 1 after
  private bt = -1;

  /** The idle breath (no art): a slow bob of BREATH.px up and down and a hair of height, eased out while it shoots
   *  and back in after, so it never jumps into or out of the shooting frames. */
  breath(now: number, shooting: boolean): { dy: number; sy: number } {
    const dt = this.bt < 0 ? 0 : Math.min(100, now - this.bt);
    this.bt = now;
    this.bw = shooting ? Math.max(0, this.bw - dt / BREATH.out) : Math.min(1, this.bw + dt / BREATH.in);
    const w = this.bw * this.bw * (3 - 2 * this.bw); // (smoothstep)
    const ph = (now / BREATH.ms) * Math.PI * 2;
    return { dy: -w * BREATH.px * Math.sin(ph), sy: 1 + w * BREATH.sy * (0.5 + 0.5 * Math.sin(ph)) }; // (up = taller)
  }

  /** A shot of the general (the sim's 'shot' event). */
  shot(now: number) {
    if (this.last >= 0 && now - this.last < SAME_VOLLEY) return;
    if (this.last >= 0 && now - this.last < 4000) this.period = this.period ? this.period * 0.7 + (now - this.last) * 0.3 : now - this.last;
    this.last = now;
  }

  /** What to draw for this general now: a frame's texture key, or undefined (the field sprite). */
  frame(id: string, now: number): string | undefined {
    this.want(id);
    if (!this.key || this.last < 0) return undefined;
    const P = this.period || this.total;
    const since = now - this.last;
    if (since > Math.max(P * 1.25, this.total)) return undefined; // (no volley came: idle)
    const at = (t: number) => {
      let i = this.starts.length - 1;
      while (i > 0 && this.starts[i] > t) i--;
      return this.names[i];
    };
    if (P < this.total * FAST) return this.names[since < P * 0.5 ? this.rel : Math.max(0, this.rel - 1)];
    const r = Math.max(1, this.total / P); // (playback rate: one loop per volley at most, never slower than the base pace)
    const after = this.starts[this.rel] + since * r;
    if (after < this.total) return at(after);
    const before = this.starts[this.rel] - (P - since) * r; // (the draw toward the next volley)
    return at(Math.max(0, before));
  }
}
