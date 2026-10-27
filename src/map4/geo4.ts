// 4-player co-op map (prototype, ?map4 only; no sim uses it yet). Tile coordinates, positions are tile centers.
//
//   [ zone 1 ]  . r .  [ zone 2 ]     each zone: a 7 x 5 board inside a ring road (the loop), like the 2-player map
//   [  7 x 5 ]--+-+-+--[  7 x 5 ]     zone 1 / 2 exits (the inner side's middle) run inward and merge at the top center
//   [        ]  . | .  [        ]     '|' = the one shared road down the middle
//               . | .
//   [ zone 3 ]  . | .  [ zone 4 ]
//   [        ]--+-+-+--[        ]     zone 3 / 4 exits join the same road lower down
//   [        ]  . | .  [        ]
//               . | .
//               주성 (castle)
//
// Enemies enter a zone at the outer side's middle (from the map edge), walk exactly 1.5 laps of the loop (entrance ->
// exit is half a lap), leave through the exit on the opposite (inner) side, then take the shared road to the castle.
// Shared cells ('.') = every free tile next to a shared road (the exit roads and the central road); any player may
// build there. The boards are their owners' only.

export interface P {
  x: number;
  y: number;
}

export interface Zone4 {
  id: 1 | 2 | 3 | 4;
  ox: number; // ring's top-left tile
  oy: number;
  outerLeft: boolean; // the entrance (map edge) is on the left (zones 1, 3) or the right (2, 4)
  path: P[]; // spawn (map edge) -> 1.5 laps -> exit -> shared road -> castle (axis-aligned polyline)
  loopLen: number; // one lap
  inZone: number; // entrance -> exit inside the zone (1.5 laps)
  approach: number; // map edge -> entrance
  shared: number; // exit -> castle on the shared roads
  total: number;
}

export interface Map4 {
  gridW: number;
  gridH: number;
  ringW: number;
  ringH: number;
  width: number;
  height: number;
  roadX: number; // tile column of the central road
  castle: P;
  zones: Zone4[];
  roadTiles: Set<string>; // shared road tiles "x,y" (exit roads + central road)
  sharedCells: P[]; // tile centers of the shared buildable cells
}

const key = (x: number, y: number) => `${x},${y}`;

function length(pts: P[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
  return n;
}

export function buildMap4(gridW = 7, gridH = 5, gapX = 5, gapY = 3, approach = 2, below = 3): Map4 {
  const ringW = gridW + 2;
  const ringH = gridH + 2;
  const left = approach; // a lane from the map edge to each outer side
  const roadCol = left + ringW + Math.floor(gapX / 2);
  const rightX = left + ringW + gapX;
  const bottomY = ringH + gapY;
  const width = rightX + ringW + approach;
  const height = bottomY + ringH + below;
  const roadX = roadCol + 0.5;
  const castle = { x: roadX, y: height - 0.5 };
  const midRow = Math.floor((gridH + 1) / 2); // the ring row of the side's middle

  const zones: Zone4[] = [];
  for (const id of [1, 2, 3, 4] as const) {
    const ox = id === 1 || id === 3 ? left : rightX;
    const oy = id <= 2 ? 0 : bottomY;
    const outerLeft = id === 1 || id === 3;
    const L = ox + 0.5; // ring center lines
    const R = ox + ringW - 0.5;
    const T = oy + 0.5;
    const B = oy + ringH - 0.5;
    const M = oy + midRow + 0.5;
    const edge = outerLeft ? 0 : width;
    const entrance = { x: outerLeft ? L : R, y: M };
    const exit = { x: outerLeft ? R : L, y: M };
    // 1.5 laps from the outer middle, the top first: outer -> top -> inner -> bottom -> outer, -> top -> inner middle
    const lap = outerLeft
      ? [{ x: L, y: T }, { x: R, y: T }, { x: R, y: B }, { x: L, y: B }, { x: L, y: M }]
      : [{ x: R, y: T }, { x: L, y: T }, { x: L, y: B }, { x: R, y: B }, { x: R, y: M }];
    const inZonePts = [entrance, ...lap, lap[0], lap[1], exit];
    const sharedPts = [exit, { x: roadX, y: M }, castle];
    const path = [{ x: edge, y: M }, ...inZonePts.slice(), ...sharedPts.slice(1)];
    const loopLen = 2 * (ringW - 1) + 2 * (ringH - 1);
    zones.push({
      id,
      ox,
      oy,
      outerLeft,
      path,
      loopLen,
      inZone: length(inZonePts),
      approach: Math.abs(entrance.x - edge),
      shared: length(sharedPts),
      total: length(path),
    });
  }

  // shared road tiles: each exit road (exit -> central road) and the central road (top merge -> castle)
  const roadTiles = new Set<string>();
  const topMerge = midRow;
  for (const z of zones) {
    const y = z.oy + midRow;
    const from = z.outerLeft ? z.ox + ringW : roadCol + 1;
    const to = z.outerLeft ? roadCol - 1 : z.ox - 1;
    for (let x = from; x <= to; x++) roadTiles.add(key(x, y));
  }
  for (let y = topMerge; y <= height - 1; y++) roadTiles.add(key(roadCol, y));

  // shared cells: free tiles touching a shared road tile (8 neighbours), outside the rings, not under the castle
  const inRing = (x: number, y: number) => zones.some((z) => x >= z.ox && x < z.ox + ringW && y >= z.oy && y < z.oy + ringH);
  const castleFoot = (x: number, y: number) => y >= height - 2 && Math.abs(x - roadCol) <= 1;
  const seen = new Set<string>();
  const sharedCells: P[] = [];
  for (const t of roadTiles) {
    const [rx, ry] = t.split(',').map(Number);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = rx + dx;
        const y = ry + dy;
        const k = key(x, y);
        if (x < left || x >= width - approach || y < 0 || y >= height || roadTiles.has(k) || seen.has(k) || inRing(x, y) || castleFoot(x, y)) continue;
        seen.add(k);
        sharedCells.push({ x: x + 0.5, y: y + 0.5 });
      }
  }
  sharedCells.sort((a, b) => a.y - b.y || a.x - b.x);
  return { gridW, gridH, ringW, ringH, width, height, roadX, castle, zones, roadTiles, sharedCells };
}

export const MAP4 = buildMap4();
