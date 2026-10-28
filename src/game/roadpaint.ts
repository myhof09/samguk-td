// Organic dirt roads and stone strips painted into a map canvas from the game geometry (2-player GPT map and the
// 4-player map): rounded corners and joins (round path corners, then morphological opening / closing on an exact
// distance field), a wobbling edge, the GPT art's dirt / grass / stone colors in 2 px grains, grass tufts over the
// edge, a few pebbles. Rendering only: the enemies still walk the sim's axis-aligned paths, which stay on the road
// (the corner point is 0.41 x radius from the rounded center line, well inside the half width).

type Pt = { x: number; y: number };

// sampled from the user's GPT map (art/map/gpt2p.webp), dark -> light
const DIRT = [[201, 141, 42], [219, 164, 59], [228, 166, 58], [230, 169, 65], [231, 173, 69], [234, 175, 73], [234, 178, 76], [238, 179, 75], [241, 181, 70], [237, 183, 85], [239, 186, 83], [243, 200, 100]];
const GRASS = [[12, 70, 18], [30, 96, 22], [56, 112, 19], [85, 138, 22], [116, 164, 39]];
const MOSS = [[54, 96, 28], [78, 122, 30], [104, 146, 40]];

function hash(x: number, y: number, s = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, y: number, cell: number, s = 0): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = x / cell - gx;
  const fy = y / cell - gy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(gx, gy, s);
  const b = hash(gx + 1, gy, s);
  const c = hash(gx, gy + 1, s);
  const d = hash(gx + 1, gy + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Exact Euclidean distance from every pixel to the nearest set pixel (Felzenszwalb-Huttenlocher, two passes). */
function edt(set: Uint8Array, W: number, H: number): Float32Array {
  const INF = 1e12;
  const f = new Float64Array(Math.max(W, H));
  const d = new Float64Array(Math.max(W, H));
  const v = new Int32Array(Math.max(W, H));
  const z = new Float64Array(Math.max(W, H) + 1);
  const g = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = set[i] ? 0 : INF;
  const pass = (n: number) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = g[y * W + x];
    pass(H);
    for (let y = 0; y < H; y++) g[y * W + x] = d[y];
  }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = g[y * W + x];
    pass(W);
    for (let x = 0; x < W; x++) out[y * W + x] = Math.sqrt(d[x]);
  }
  return out;
}

const not = (m: Uint8Array) => m.map((v) => (v ? 0 : 1));
const below = (d: Float32Array, r: number) => Uint8Array.from(d, (v) => (v <= r ? 1 : 0));

/** Rounded shape: closing (concave corners and joins, radius rc), then opening (convex corners, radius ro); signed distance (+ inside). */
function shapeField(mask: Uint8Array, W: number, H: number, rc: number, ro: number): Float32Array {
  let m = mask;
  if (rc > 0) m = not(below(edt(not(below(edt(m, W, H), rc)), W, H), rc)); // dilate, erode
  if (ro > 0) m = below(edt(not(below(edt(not(m), W, H), ro)), W, H), ro); // erode, dilate
  const dout = edt(m, W, H);
  const din = edt(not(m), W, H);
  return Float32Array.from(dout, (o, i) => (m[i] ? din[i] - 0.5 : 0.5 - o));
}

/** A polyline's center line with round corners (radius clamped to half of each leg) into a mask canvas. */
function strokeRounded(g: CanvasRenderingContext2D, pts: Pt[], radius: number) {
  const p = pts.filter((q, i) => i === 0 || q.x !== pts[i - 1].x || q.y !== pts[i - 1].y);
  if (p.length < 2) return;
  g.beginPath();
  g.moveTo(p[0].x, p[0].y);
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1];
    const b = p[i];
    const c = p[i + 1];
    const r = Math.min(radius, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const straight = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) === 0;
    if (straight || r < 1) g.lineTo(b.x, b.y);
    else g.arcTo(b.x, b.y, c.x, c.y, r);
  }
  g.lineTo(p[p.length - 1].x, p[p.length - 1].y);
  g.stroke();
}

export interface RoadSpec {
  lines: Pt[][]; // center lines (px)
  rects?: { x: number; y: number; w: number; h: number }[]; // extra dirt (yards, lane ends)
  cut?: { x: number; y: number; w: number; h: number }[]; // no dirt here (a castle over the road's end)
  halfWidth: number;
  corner: number; // corner radius of the center line
  keepArt?: boolean; // keep the background's own dirt pixels inside the road (the GPT art's texture)
}

function maskOf(W: number, H: number, draw: (g: CanvasRenderingContext2D) => void): Uint8Array {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = g.strokeStyle = '#fff';
  draw(g);
  const d = g.getImageData(0, 0, W, H).data;
  const m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return m;
}

const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
function blend(d: Uint8ClampedArray, k: number, c: number[], t: number) {
  d[k] = lerp(d[k], c[0], t);
  d[k + 1] = lerp(d[k + 1], c[1], t);
  d[k + 2] = lerp(d[k + 2], c[2], t);
}

/** Grass tufts along an edge (sd: signed distance of the shape), overlapping it by a few px; and pebbles inside. */
function tufts(d: Uint8ClampedArray, sd: Float32Array, W: number, H: number, seed: number, cols: number[][], density: number) {
  for (let gy = 0; gy < H; gy += 5) {
    for (let gx = 0; gx < W; gx += 5) {
      if (hash(gx, gy, seed) > density) continue;
      const x0 = gx + Math.floor(hash(gx, gy, seed + 1) * 5);
      const y0 = gy + Math.floor(hash(gx, gy, seed + 2) * 5);
      if (x0 >= W || y0 >= H) continue;
      const s = sd[y0 * W + x0];
      if (s < -1 || s > 3) continue; // tuft roots on the edge, reaching into the road
      // a tuft: 3-5 blades, 2-5 px tall, dark at the root, light at the tips
      const n = 3 + Math.floor(hash(gx, gy, seed + 3) * 3);
      for (let b = 0; b < n; b++) {
        const bx = x0 + b - (n >> 1);
        const h = 2 + Math.floor(hash(bx, y0, seed + 4) * 4);
        const lean = hash(bx, y0, seed + 5) < 0.5 ? -1 : 1;
        for (let t = 0; t < h; t++) {
          const x = bx + (t > h / 2 ? lean : 0);
          const y = y0 - t;
          if (x < 0 || y < 0 || x >= W || y >= H) continue;
          const k = (y * W + x) * 4;
          const c = cols[Math.min(cols.length - 1, Math.floor(((t + 1) / h) * (cols.length - 1) + hash(x, y, seed + 6) * 1.2))];
          d[k] = c[0];
          d[k + 1] = c[1];
          d[k + 2] = c[2];
        }
      }
    }
  }
}

/** Dirt roads into ctx (W x H) from the center lines. */
export function paintRoads(ctx: CanvasRenderingContext2D, W: number, H: number, spec: RoadSpec, seed = 1) {
  const mask = maskOf(W, H, (g) => {
    g.lineWidth = 2 * spec.halfWidth;
    g.lineJoin = 'round';
    g.lineCap = 'butt';
    for (const l of spec.lines) strokeRounded(g, l, spec.corner);
    for (const r of spec.rects ?? []) g.fillRect(r.x, r.y, r.w, r.h);
    for (const r of spec.cut ?? []) g.clearRect(r.x, r.y, r.w, r.h);
  });
  const sd = shapeField(mask, W, H, spec.halfWidth * 0.8, spec.halfWidth * 0.6);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const s = sd[i] + (vnoise(x, y, 9, seed) - 0.5) * 5 + (hash(x >> 1, y >> 1, seed + 1) - 0.5) * 1.5; // wobbling edge
      if (s < -3) continue;
      const k = i * 4;
      if (s < 0) {
        blend(d, k, [150, 132, 44], 0.35 * (1 + s / 3)); // the grass right outside: a little olive, worn
        continue;
      }
      const sandy = d[k] > 200 && d[k + 1] > 140 && d[k + 2] < 120 && d[k] - d[k + 2] > 100;
      if (spec.keepArt && sandy && s > 5) continue; // the art's own road texture
      const n = 0.5 * vnoise(x, y, 26, seed + 2) + 0.3 * hash(x >> 1, y >> 1, seed + 3) + 0.2 * vnoise(x, y, 7, seed + 4);
      let c = DIRT[Math.max(0, Math.min(DIRT.length - 1, Math.floor((n - 0.12) * 1.3 * DIRT.length)))];
      if (s < 2.5) c = DIRT[s < 1.2 ? 0 : 1]; // a slightly darker worn rim
      d[k] = c[0];
      d[k + 1] = c[1];
      d[k + 2] = c[2];
      // pebbles: a dark pixel with a light one above it
      if (s > 6 && hash(x >> 1, y >> 1, seed + 7) < 0.006) {
        d[k] = 168;
        d[k + 1] = 126;
        d[k + 2] = 66;
        if (y > 0) blend(d, k - W * 4, [246, 212, 146], 0.45);
      }
    }
  }
  tufts(d, sd, W, H, seed + 11, GRASS, 0.16);
  ctx.putImageData(img, 0, 0);
}

/**
 * Stone strips (cells stay where they are): paving copied from `paving` (an ImageData of the same canvas, its plaza
 * stone) inside a rounded, wobbling outline, a soft dark edge, moss tufts round the outside.
 */
export function paintStone(ctx: CanvasRenderingContext2D, W: number, H: number, rects: { x: number; y: number; w: number; h: number }[], paving: (x: number, y: number) => [number, number, number], seed = 5) {
  const mask = maskOf(W, H, (g) => rects.forEach((r) => g.fillRect(r.x, r.y, r.w, r.h)));
  const sd = shapeField(mask, W, H, 0, 10);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const s = sd[i] + (vnoise(x, y, 8, seed) - 0.5) * 4;
      if (s < -2.5) continue;
      const k = i * 4;
      if (s < 0) {
        blend(d, k, [40, 70, 24], 0.45); // moss shade round the outside
        continue;
      }
      const c = paving(x, y);
      d[k] = c[0];
      d[k + 1] = c[1];
      d[k + 2] = c[2];
      if (s < 3) blend(d, k, [48, 44, 40], s < 1.5 ? 0.5 : 0.25); // soft worn edge
      else if (vnoise(x, y, 11, seed + 1) > 0.78) blend(d, k, MOSS[1], 0.3); // moss patches in the joints
    }
  }
  tufts(d, sd, W, H, seed + 21, MOSS, 0.22);
  ctx.putImageData(img, 0, 0);
}

