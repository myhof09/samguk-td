import { BALANCE } from '../../config/balance';

// Tile coordinates; positions are tile centers (x + 0.5).
//
//   [ loop A ]  c | c  [ loop B ]      zone A ring: x 0..W+1, y 0..H+1
//   [ 7 x 5  ]  c | c  [ 7 x 5  ]      zone B ring: shifted right by W+2+gap
//   [ cells  ]  c | c  [ cells  ]      top row of the gap = bridge between the loops
//   barracks    c | c   barracks       '|' = center corridor going down to the castle
//                 castle               'c' = center cells (shared, max N units per team)
//
// A-end enemies: one lap of A, bridge, one lap of B, then the corridor down to the castle.
// B-end enemies: one lap of B, bridge, one lap of A, then the corridor. Every path segment is
// tagged with the area it belongs to; units only shoot enemies in their own area.

export interface Pt {
  x: number;
  y: number;
}

export const AREA_A = 0;
export const AREA_B = 1;
export const AREA_BRIDGE = 2;
export const AREA_CORRIDOR = 3;
export type Area = 0 | 1 | 2 | 3;

export interface Path {
  points: Pt[];
  cum: number[]; // cumulative length at each point
  areas: Area[]; // area of segment i (points[i] -> points[i+1])
  length: number;
}

export interface MapGeo {
  gridW: number;
  gridH: number;
  width: number; // tiles
  height: number;
  zoneOffsetX: [number, number];
  corridorX: number; // tile column of the corridor
  corridorTop: number; // first corridor row (below the bridge row)
  corridorBottom: number; // last corridor row (castle is below it)
  castle: Pt;
  paths: [Path, Path]; // index = spawn side (0 = A end, 1 = B end)
  cellCount: number; // per zone
  centerCells: Pt[]; // tile centers of the shared center cells (index = cell - CENTER_BASE)
}

/** Cell ids >= CENTER_BASE are shared center cells; below are per-team zone cells. */
export const CENTER_BASE = 100;
export const isCenterCell = (cell: number) => cell >= CENTER_BASE;

function makePath(start: Pt, legs: [Pt, Area][]): Path {
  const points = [start];
  const cum = [0];
  const areas: Area[] = [];
  for (const [p, area] of legs) {
    const q = points[points.length - 1];
    points.push(p);
    cum.push(cum[cum.length - 1] + Math.abs(p.x - q.x) + Math.abs(p.y - q.y)); // axis-aligned
    areas.push(area);
  }
  return { points, cum, areas, length: cum[cum.length - 1] };
}

export function buildMap(gridW = BALANCE.map.gridW, gridH = BALANCE.map.gridH, gap = BALANCE.map.zoneGap): MapGeo {
  const ringW = gridW + 2;
  const ringH = gridH + 2;
  const bx = ringW + gap;
  const cx = ringW + Math.floor(gap / 2);
  const height = ringH + BALANCE.map.corridorExtraRows;
  const midY = Math.floor((gridH + 1) / 2) + 0.5;
  const top = 0.5;
  const bottom = gridH + 1 + 0.5;
  const aL = 0.5;
  const aR = gridW + 1 + 0.5;
  const bL = bx + 0.5;
  const bR = bx + gridW + 1 + 0.5;
  const cX = cx + 0.5;
  const castle = { x: cX, y: height - 0.5 };
  const p = (x: number, y: number): Pt => ({ x, y });
  const A = AREA_A;
  const B = AREA_B;
  const BR = AREA_BRIDGE;
  const C = AREA_CORRIDOR;

  // A end: full clockwise lap of A from its outer middle (and on along the top to the
  // bridge), across the bridge, full clockwise lap of B, back to the corridor top, down.
  const pathA = makePath(p(aL, midY), [
    [p(aL, top), A], [p(aR, top), A], [p(aR, bottom), A], [p(aL, bottom), A], [p(aL, midY), A],
    [p(aL, top), A], [p(aR, top), A],
    [p(bL, top), BR],
    [p(bR, top), B], [p(bR, bottom), B], [p(bL, bottom), B], [p(bL, top), B],
    [p(cX, top), BR],
    [castle, C],
  ]);
  // B end: mirror image.
  const pathB = makePath(p(bR, midY), [
    [p(bR, top), B], [p(bL, top), B], [p(bL, bottom), B], [p(bR, bottom), B], [p(bR, midY), B],
    [p(bR, top), B], [p(bL, top), B],
    [p(aR, top), BR],
    [p(aL, top), A], [p(aL, bottom), A], [p(aR, bottom), A], [p(aR, top), A],
    [p(cX, top), BR],
    [castle, C],
  ]);

  const corridorTop = 1;
  const corridorBottom = height - 2;
  const centerCells: Pt[] = [];
  for (const side of [-1, 1]) {
    for (let y = corridorTop; y <= corridorBottom; y++) centerCells.push(p(cx + side + 0.5, y + 0.5));
  }

  return {
    gridW,
    gridH,
    width: bx + ringW,
    height,
    zoneOffsetX: [0, bx],
    corridorX: cx,
    corridorTop,
    corridorBottom,
    castle,
    paths: [pathA, pathB],
    cellCount: gridW * gridH,
    centerCells,
  };
}

/** Position and area at a distance along a path. */
export function pointAt(path: Path, dist: number): Pt & { area: Area } {
  const { points, cum } = path;
  if (dist <= 0) return { ...points[0], area: path.areas[0] };
  for (let i = 1; i < points.length; i++) {
    if (dist <= cum[i]) {
      const seg = cum[i] - cum[i - 1];
      const t = seg === 0 ? 0 : (dist - cum[i - 1]) / seg;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t,
        area: path.areas[i - 1],
      };
    }
  }
  return { ...points[points.length - 1], area: path.areas[path.areas.length - 1] };
}

/** Zone cell index -> zone-local grid coordinates (1-based, inside the ring). */
export function cellLocal(geo: MapGeo, cell: number): { gx: number; gy: number } {
  return { gx: (cell % geo.gridW) + 1, gy: Math.floor(cell / geo.gridW) + 1 };
}

/** Tile-center position of a cell (zone cell of `zone`, or a shared center cell). */
export function cellPos(geo: MapGeo, zone: number, cell: number): Pt {
  if (isCenterCell(cell)) return geo.centerCells[cell - CENTER_BASE];
  const { gx, gy } = cellLocal(geo, cell);
  return { x: geo.zoneOffsetX[zone] + gx + 0.5, y: gy + 0.5 };
}

/** True when the cell touches a road (allowed for melee units). Center cells all touch the corridor. */
export function cellNextToRoad(geo: MapGeo, cell: number): boolean {
  if (isCenterCell(cell)) return true;
  const { gx, gy } = cellLocal(geo, cell);
  return gx === 1 || gx === geo.gridW || gy === 1 || gy === geo.gridH;
}

/** Zone cell index at tile coordinates, or -1. */
export function cellAt(geo: MapGeo, zone: number, tx: number, ty: number): number {
  const gx = Math.floor(tx) - geo.zoneOffsetX[zone];
  const gy = Math.floor(ty);
  if (gx < 1 || gx > geo.gridW || gy < 1 || gy > geo.gridH) return -1;
  return (gy - 1) * geo.gridW + (gx - 1);
}

/** Center cell id at tile coordinates, or -1. */
export function centerCellAt(geo: MapGeo, tx: number, ty: number): number {
  const x = Math.floor(tx) + 0.5;
  const y = Math.floor(ty) + 0.5;
  const i = geo.centerCells.findIndex((c) => c.x === x && c.y === y);
  return i < 0 ? -1 : CENTER_BASE + i;
}

export function isValidCell(geo: MapGeo, cell: number): boolean {
  return Number.isInteger(cell) && ((cell >= 0 && cell < geo.cellCount) || (isCenterCell(cell) && cell - CENTER_BASE < geo.centerCells.length));
}
