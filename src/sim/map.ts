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
/** 4-player map: the shared roads are the corridor area; zone i's loop is areaOfZone(i) (0, 1, 5, 6: clear of the
 *  2-player bridge and corridor numbers, so a unit's area needs only its team). */
export const AREA_SHARED4 = AREA_CORRIDOR;
export const areaOfZone = (zone: number): Area => (zone < 2 ? zone : zone + 3);
/** 일기토 (1인): the arena (src/sim/duel.ts); its generals stand on cells DUEL_BASE + i, at duelPos[i]. */
export const AREA_DUEL = 9;
export type Area = number;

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
  zoneOffsetX: number[];
  corridorX: number; // tile column of the corridor
  corridorTop: number; // first corridor row (below the bridge row)
  corridorBottom: number; // last corridor row (castle is below it)
  castle: Pt;
  paths: Path[]; // index = spawn side (0 = A end, 1 = B end; 4-player map: the zone)
  cellCount: number; // per zone
  centerCells: Pt[]; // tile centers of the shared center cells (index = cell - CENTER_BASE)
  // 4-player map only (absent on the 2-player map): zone rows, the shared cells' area, the number of zones
  zoneOffsetY?: number[];
  sharedArea?: Area;
  zones?: number;
  // 2인 경쟁 only: each player's own castle (castle = the left one), path i ends at castles[i]
  castles?: Pt[];
  // 축성 only: the hex field (cells = its hexes; paths[0] is just the straight line flag -> castle)
  hex?: HexGrid;
  // 일기토 only: where each duel general stands now (cell DUEL_BASE + i), set before the generals act
  duelPos?: Pt[];
}

/**
 * 축성: pointy-top hexes in rows (odd rows shifted half a hex right, one hex shorter, so the field is bounded straight
 * on both sides). Cell index = reading order. The flag (enemy spawn) is above the top row's middle hex, the castle under
 * the bottom row's middle hex; those two hexes stay open. The barracks: a 3 x 3 block left of the field.
 */
export interface HexGrid {
  cols: number;
  rows: number;
  cells: Pt[]; // hex centres (tiles)
  rc: [number, number][]; // per cell: column, row
  nb: number[][]; // per cell: its neighbours (fixed order: E, W, SE, SW, NE, NW)
  spawnCell: number; // the top row's middle hex (enemies enter here)
  castleCell: number; // the bottom row's middle hex (enemies leave here for the castle)
  flag: Pt;
  slots: Pt[]; // barracks slot top-left corners (tiles)
}

/** 축성: row spacing of the hexes (tiles; pointy-top hexes one tile wide). */
export const HEX_DY = 0.866;
/** 축성: a hex's corner radius (tiles). */
export const HEX_R = 0.577;

export function buildMapHex(cols = BALANCE.hex.cols, rows = BALANCE.hex.rows): MapGeo {
  const x0 = 3.5; // the barracks block and a gap on the left
  const y0 = 1.2; // the flag above
  const cells: Pt[] = [];
  const rc: [number, number][] = [];
  const at = new Map<string, number>();
  for (let r = 0; r < rows; r++) {
    const odd = r % 2;
    for (let c = 0; c < cols - odd; c++) {
      at.set(`${c},${r}`, cells.length);
      cells.push({ x: x0 + 0.5 + c + odd * 0.5, y: y0 + r * HEX_DY });
      rc.push([c, r]);
    }
  }
  const nb = rc.map(([c, r]) => {
    const odd = r % 2;
    // odd rows sit half a hex right: their lower / upper neighbours are columns c and c + 1; even rows c - 1 and c
    const dl = odd ? 0 : -1;
    const list: [number, number][] = [[c + 1, r], [c - 1, r], [c + dl + 1, r + 1], [c + dl, r + 1], [c + dl + 1, r - 1], [c + dl, r - 1]];
    return list.map(([x, y]) => at.get(`${x},${y}`)).filter((i): i is number => i !== undefined);
  });
  if (cells.length > CENTER_BASE) throw new Error('hex field: too many cells (ids from CENTER_BASE up are shared cells)');
  const mid = Math.floor(cols / 2);
  const spawnCell = at.get(`${mid},0`)!;
  const castleCell = at.get(`${mid},${rows - 1}`)!;
  const flag = { x: cells[spawnCell].x, y: y0 - 0.9 };
  const castle = { x: cells[castleCell].x, y: cells[castleCell].y + 1.45 };
  const slots: Pt[] = [];
  for (let i = 0; i < BALANCE.team.barracksSlots; i++) slots.push({ x: (i % 3) * 1.05, y: y0 + 4 + Math.floor(i / 3) * 1.05 });
  const path = makePath(flag, [[cells[spawnCell], AREA_A], [cells[castleCell], AREA_A], [castle, AREA_A]]);
  return {
    gridW: cols,
    gridH: rows,
    width: x0 + cols,
    height: castle.y + 1.5, // (the castle picture reaches ~1.4 tiles under its gate)
    zoneOffsetX: [x0],
    corridorX: Math.floor(castle.x),
    corridorTop: 0,
    corridorBottom: 0,
    castle,
    paths: [path],
    cellCount: cells.length,
    centerCells: [],
    hex: { cols, rows, cells, rc, nb, spawnCell, castleCell, flag, slots },
  };
}

/** 축성: the hex (tx, ty) is in (the nearest centre: hexes tile the plane), or -1 off the field. */
export function hexAt(h: HexGrid, tx: number, ty: number): number {
  let best = -1;
  let bd = HEX_R * HEX_R;
  for (let i = 0; i < h.cells.length; i++) {
    const d = (h.cells[i].x - tx) * (h.cells[i].x - tx) + (h.cells[i].y - ty) * (h.cells[i].y - ty);
    if (d < bd) ((bd = d), (best = i));
  }
  return best;
}

/** Cell ids >= CENTER_BASE are shared center cells; below are per-team zone cells. */
export const CENTER_BASE = 100;
/** 일기토: a duel general's cell (DUEL_BASE + its index); never a field cell. */
export const DUEL_BASE = 1000;
export const isCenterCell = (cell: number) => cell >= CENTER_BASE && cell < DUEL_BASE;

export function makePath(start: Pt, legs: [Pt, Area][]): Path {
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

/**
 * 2인 경쟁: the 2-player layout (the same boards, barracks rows and canvas), but two separate halves. Each player's
 * enemies come in from the map edge on their side, walk about two laps of that player's loop, then the outer road
 * down to that player's OWN castle (left: bottom-left, right: bottom-right). No bridge, corridor or center cells;
 * every segment is the zone's own area.
 *
 *   >-[ loop A ]   ~river~   [ loop B ]-<
 *   | [ barracks ]          [ barracks ] |
 *   +->castle A                castle B<-+
 */
export function buildMapVs(gridW = BALANCE.map.gridW, gridH = BALANCE.map.gridH, gap = BALANCE.map.zoneGap): MapGeo {
  const base = buildMap(gridW, gridH, gap);
  const ringW = gridW + 2;
  const bx = ringW + gap;
  const midY = Math.floor((gridH + 1) / 2) + 0.5;
  const top = 0.5;
  const bottom = gridH + 1 + 0.5;
  const castleY = base.height; // under the barracks row (the 2-player castle row is height - 0.5)
  const p = (x: number, y: number): Pt => ({ x, y });
  // one zone's path; mirror = the right half (x reflected around the zone's ring)
  const zonePath = (ox: number, mirror: boolean, area: Area) => {
    const X = (x: number) => (mirror ? ox + ringW - x : ox + x); // x in ring-local tiles (0.5 .. ringW - 0.5)
    const L = 0.5;
    const R = ringW - 0.5;
    return makePath(p(X(-1.5), midY), [
      [p(X(L), midY), area],
      // lap 1 (clockwise on the left, mirrored on the right) and most of lap 2
      [p(X(L), top), area], [p(X(R), top), area], [p(X(R), bottom), area], [p(X(L), bottom), area], [p(X(L), midY), area],
      [p(X(L), top), area], [p(X(R), top), area], [p(X(R), bottom), area], [p(X(L), bottom), area],
      // out to the side road, down past the barracks, in to the castle
      [p(X(-0.5), bottom), area], [p(X(-0.5), castleY), area], [p(X(1.5), castleY), area],
    ]);
  };
  const pathA = zonePath(0, false, AREA_A);
  const pathB = zonePath(bx, true, AREA_B);
  return {
    ...base,
    paths: [pathA, pathB],
    centerCells: [],
    castle: pathA.points[pathA.points.length - 1],
    castles: [pathA.points[pathA.points.length - 1], pathB.points[pathB.points.length - 1]],
  };
}

/**
 * 1인 (the sim's side of it): the 2인 경쟁 layout's left half - my board, my one road (in from the map edge, about two
 * laps, the outer road down to my castle at the bottom left). The game draws the whole 2인 경쟁 map (GEOVS: same
 * coordinates, same cells); the other half is just empty.
 */
export function buildMapSolo(gridW = BALANCE.map.gridW, gridH = BALANCE.map.gridH, gap = BALANCE.map.zoneGap): MapGeo {
  const vs = buildMapVs(gridW, gridH, gap);
  return { ...vs, zoneOffsetX: [vs.zoneOffsetX[0]], paths: [vs.paths[0]], castles: undefined, castle: vs.paths[0].points[vs.paths[0].points.length - 1] };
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
  if (cell >= DUEL_BASE && geo.duelPos) return geo.duelPos[cell - DUEL_BASE];
  if (isCenterCell(cell)) return geo.centerCells[cell - CENTER_BASE];
  if (geo.hex) return geo.hex.cells[cell];
  const { gx, gy } = cellLocal(geo, cell);
  return { x: geo.zoneOffsetX[zone] + gx + 0.5, y: (geo.zoneOffsetY?.[zone] ?? 0) + gy + 0.5 };
}

/** True when the cell touches a road (allowed for melee units). Center cells all touch the corridor. */
export function cellNextToRoad(geo: MapGeo, cell: number): boolean {
  if (isCenterCell(cell) || geo.hex) return true; // (축성: every hex is on the enemies' way)
  const { gx, gy } = cellLocal(geo, cell);
  return gx === 1 || gx === geo.gridW || gy === 1 || gy === geo.gridH;
}

/** Zone cell index at tile coordinates, or -1. */
export function cellAt(geo: MapGeo, zone: number, tx: number, ty: number): number {
  if (geo.hex) return hexAt(geo.hex, tx, ty);
  const gx = Math.floor(tx) - geo.zoneOffsetX[zone];
  const gy = Math.floor(ty) - (geo.zoneOffsetY?.[zone] ?? 0);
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

/**
 * The 4-player co-op map (src/map4/geo4.ts) as a MapGeo: zone i's board at (ox + 1, oy + 1), its path = map edge ->
 * 1.5 laps of its loop (area i) -> joined road, central loop and castle road (AREA_SHARED4); the shared cells along
 * the shared roads are the "center" cells (CENTER_BASE + i), open to every player.
 */
export function buildMap4Geo(m: Map4Layout): MapGeo {
  const paths = m.zones.map((z, i) => {
    // the zone's area up to its exit (path index exitIdx), then the shared roads (joined road, central loop, castle road)
    const legs: [Pt, Area][] = z.path.slice(1).map((p, k) => [{ x: p.x, y: p.y }, k + 1 <= z.exitIdx ? areaOfZone(i) : AREA_SHARED4]);
    return makePath({ x: z.path[0].x, y: z.path[0].y }, legs);
  });
  return {
    gridW: m.gridW,
    gridH: m.gridH,
    width: m.width,
    height: m.height,
    zoneOffsetX: m.zones.map((z) => z.ox),
    zoneOffsetY: m.zones.map((z) => z.oy),
    corridorX: Math.floor(m.roadX),
    corridorTop: 0,
    corridorBottom: m.height - 1,
    castle: m.castle,
    paths,
    cellCount: m.gridW * m.gridH,
    centerCells: m.sharedCells,
    sharedArea: AREA_SHARED4,
    zones: m.zones.length,
  };
}

/** What buildMap4Geo needs of src/map4/geo4.ts (kept structural: the sim does not import the renderer). */
export interface Map4Layout {
  gridW: number;
  gridH: number;
  width: number;
  height: number;
  roadX: number;
  castle: Pt;
  zones: { ox: number; oy: number; path: Pt[]; exitIdx: number }[];
  sharedCells: Pt[];
}
