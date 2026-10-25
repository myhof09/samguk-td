import { BALANCE } from '../../config/balance';

// Tile coordinates. Zone A's road loop is the ring x in [0, W+1], y in [0, H+1];
// zone B's ring is shifted right by W+2+gap. The castle sits in the gap column.
// Positions are tile-center coordinates (x + 0.5).

export interface Pt {
  x: number;
  y: number;
}

export interface Path {
  points: Pt[];
  cum: number[]; // cumulative length at each point
  length: number;
}

export interface MapGeo {
  gridW: number;
  gridH: number;
  width: number; // tiles
  height: number;
  zoneOffsetX: [number, number];
  castle: Pt;
  connectorY: number;
  paths: [Path, Path]; // index = spawn side (0 = A end, 1 = B end)
  cellCount: number; // per zone
}

function makePath(points: Pt[]): Path {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    cum.push(cum[i - 1] + Math.abs(dx) + Math.abs(dy)); // segments are axis-aligned
  }
  return { points, cum, length: cum[cum.length - 1] };
}

export function buildMap(gridW = BALANCE.map.gridW, gridH = BALANCE.map.gridH, gap = BALANCE.map.zoneGap): MapGeo {
  const ringW = gridW + 2;
  const bx = ringW + gap;
  const midY = Math.floor((gridH + 1) / 2) + 0.5;
  const top = 0.5;
  const bottom = gridH + 1 + 0.5;
  const aL = 0.5;
  const aR = gridW + 1 + 0.5;
  const bL = bx + 0.5;
  const bR = bx + gridW + 1 + 0.5;
  const gapX = ringW + (gap - 1) / 2 + 0.5;
  const castle = { x: gapX, y: bottom - 1 };
  const p = (x: number, y: number): Pt => ({ x, y });

  // A end: full clockwise lap of A from its outer middle, continue over the top to
  // A's inner gate, cross to B, full clockwise lap of B, back to the gap, castle.
  const pathA = makePath([
    p(aL, midY), p(aL, top), p(aR, top), p(aR, bottom), p(aL, bottom), p(aL, midY),
    p(aL, top), p(aR, top), p(aR, midY),
    p(bL, midY), p(bL, top), p(bR, top), p(bR, bottom), p(bL, bottom), p(bL, midY),
    p(gapX, midY), castle,
  ]);
  // B end: mirror image.
  const pathB = makePath([
    p(bR, midY), p(bR, bottom), p(bL, bottom), p(bL, top), p(bR, top), p(bR, midY),
    p(bR, bottom), p(bL, bottom), p(bL, midY),
    p(aR, midY), p(aR, bottom), p(aL, bottom), p(aL, top), p(aR, top), p(aR, midY),
    p(gapX, midY), castle,
  ]);

  return {
    gridW,
    gridH,
    width: bx + ringW,
    height: gridH + 2,
    zoneOffsetX: [0, bx],
    castle,
    connectorY: midY,
    paths: [pathA, pathB],
    cellCount: gridW * gridH,
  };
}

export function pointAt(path: Path, dist: number): Pt {
  const { points, cum } = path;
  if (dist <= 0) return points[0];
  for (let i = 1; i < points.length; i++) {
    if (dist <= cum[i]) {
      const seg = cum[i] - cum[i - 1];
      const t = seg === 0 ? 0 : (dist - cum[i - 1]) / seg;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t,
      };
    }
  }
  return points[points.length - 1];
}

/** Cell index -> zone-local grid coordinates (1-based, inside the ring). */
export function cellLocal(geo: MapGeo, cell: number): { gx: number; gy: number } {
  return { gx: (cell % geo.gridW) + 1, gy: Math.floor(cell / geo.gridW) + 1 };
}

/** Tile-center position of a cell in a zone. */
export function cellPos(geo: MapGeo, zone: number, cell: number): Pt {
  const { gx, gy } = cellLocal(geo, cell);
  return { x: geo.zoneOffsetX[zone] + gx + 0.5, y: gy + 0.5 };
}

/** True when the cell touches the road loop (allowed for melee units). */
export function cellNextToRoad(geo: MapGeo, cell: number): boolean {
  const { gx, gy } = cellLocal(geo, cell);
  return gx === 1 || gx === geo.gridW || gy === 1 || gy === geo.gridH;
}

/** Cell index at tile coordinates, or -1. */
export function cellAt(geo: MapGeo, zone: number, tx: number, ty: number): number {
  const gx = Math.floor(tx) - geo.zoneOffsetX[zone];
  const gy = Math.floor(ty);
  if (gx < 1 || gx > geo.gridW || gy < 1 || gy > geo.gridH) return -1;
  return (gy - 1) * geo.gridW + (gx - 1);
}
