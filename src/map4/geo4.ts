// 4-player co-op map. Tile coordinates, positions are tile centers.
//
//        [ zone 1 ]--+--[ zone 2 ]        each zone: a 7 x 5 board inside a ring road (its loop) in a corner
//        [  7 x 5 ]  |  [  7 x 5 ]        zone 1 / 2 exits (inner side's middle) run to the middle and join,
//        [        ]  |  [        ]        then go DOWN into the central loop
//         barracks  +-+-+  barracks
//                   | o |                 central loop (o = shared cells inside and around it)
//   주성 ===========+   |                 exit on the loop's LEFT side -> a short road -> the castle (left middle)
//                   +-+-+
//        [ zone 3 ]  |  [ zone 4 ]        zone 3 / 4 exits run to the middle, join, then go UP into the same loop
//        [        ]--+--[        ]
//
// Enemies enter a zone at the outer side's middle (from the map edge), walk exactly 1.5 laps of its loop (entrance ->
// exit is half a lap), take the joined road into the central loop (top: clockwise, bottom: counter-clockwise), walk
// 1.5 laps of it, keep going the last quarter lap to the loop's left exit (1.75 laps in all: the left side is a
// quarter lap past the point opposite the entrance) and take the short road to the castle. Bosses walk the same.
// Shared cells ('o') = every free tile next to a shared road (the exit roads, the joined roads, the central loop and
// the castle road): any player may build there, first come first served. The boards are their owners' only.

export interface P {
  x: number;
  y: number;
}

export interface Zone4 {
  id: 1 | 2 | 3 | 4;
  ox: number; // ring's top-left tile
  oy: number;
  outerLeft: boolean; // the entrance (map edge) is on the left (zones 1, 3) or the right (2, 4)
  top: boolean; // zones 1, 2 (their road goes down into the central loop) or 3, 4 (up)
  path: P[]; // spawn (map edge) -> 1.5 laps -> exit -> joined road -> central loop -> castle road (axis-aligned)
  exitIdx: number; // path index of the zone exit (points up to it are the zone's own loop)
  loopLen: number; // one lap of the zone loop
  inZone: number; // entrance -> exit inside the zone (1.5 laps)
  approach: number; // map edge -> entrance
  toCenter: number; // zone exit -> central loop entrance
  center: number; // central loop entrance -> its left exit
  toCastle: number; // central loop exit -> castle
  total: number;
}

export interface Map4 {
  gridW: number;
  gridH: number;
  ringW: number;
  ringH: number;
  width: number;
  height: number;
  roadX: number; // tile-center column of the joined roads (the map's middle)
  loop: { x0: number; y0: number; x1: number; y1: number; lap: number }; // central loop ring tiles (inclusive)
  castle: P;
  plaza: P[]; // tiles under and around the castle (stone, no cells)
  zones: Zone4[];
  roadTiles: Set<string>; // shared road tiles "x,y"
  sharedCells: P[]; // tile centers of the shared buildable cells
}

const key = (x: number, y: number) => `${x},${y}`;

function length(pts: P[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y);
  return n;
}

/** Road tiles along an axis-aligned polyline of tile centers. */
function tilesOf(pts: P[], into: Set<string>) {
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0;
      into.add(key(Math.floor(a.x + (b.x - a.x) * t), Math.floor(a.y + (b.y - a.y) * t)));
    }
  }
}

export function buildMap4(gridW = 7, gridH = 5, gapX = 7, gapY = 7, approach = 2, below = 2, loopSize = 5): Map4 {
  const ringW = gridW + 2;
  const ringH = gridH + 2;
  const left = approach; // a lane from the map edge to each outer side
  const rightX = left + ringW + gapX;
  const bottomY = ringH + gapY;
  const width = rightX + ringW + approach;
  const height = bottomY + ringH + below;
  const midRow = Math.floor((gridH + 1) / 2); // the ring row of the side's middle
  const col = left + ringW + Math.floor(gapX / 2); // the joined roads' column (map middle)
  const roadX = col + 0.5;
  // central loop: loopSize x loopSize ring of tiles, centered on the middle column, vertically between the zone rows
  const half = Math.floor(loopSize / 2);
  const midY = Math.floor((ringH + bottomY - 1) / 2); // middle row between the top zones' last row and the bottom zones' first
  const loop = { x0: col - half, x1: col + half, y0: midY - half, y1: midY + half, lap: 4 * (loopSize - 1) };
  const LX = loop.x0 + 0.5;
  const RX = loop.x1 + 0.5;
  const TY = loop.y0 + 0.5;
  const BY = loop.y1 + 0.5;
  const MY = midY + 0.5;
  // the castle: left middle between zone 1 and zone 3, a short road from the loop's left side
  const castle = { x: left + Math.floor(ringW / 2) + 1.5, y: MY };

  const zones: Zone4[] = [];
  for (const id of [1, 2, 3, 4] as const) {
    const outerLeft = id === 1 || id === 3;
    const top = id <= 2;
    const ox = outerLeft ? left : rightX;
    const oy = top ? 0 : bottomY;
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
    // to the middle column, then down (top zones) / up (bottom zones) to the loop's top / bottom middle
    const enter = { x: roadX, y: top ? TY : BY };
    const toCenterPts = [exit, { x: roadX, y: M }, enter];
    // the loop: top entrants clockwise (right first), bottom entrants counter-clockwise (right first); 1.5 laps end at
    // the opposite middle, then on to the left side's middle (the exit)
    const ring = top
      ? [{ x: RX, y: TY }, { x: RX, y: BY }, { x: LX, y: BY }, { x: LX, y: TY }, enter]
      : [{ x: RX, y: BY }, { x: RX, y: TY }, { x: LX, y: TY }, { x: LX, y: BY }, enter];
    const centerPts = [enter, ...ring, ring[0], ring[1], ring[2], { x: LX, y: MY }];
    const castlePts = [{ x: LX, y: MY }, castle];
    const path = [{ x: edge, y: M }, ...inZonePts, ...toCenterPts.slice(1), ...centerPts.slice(1), ...castlePts.slice(1)];
    const loopLen = 2 * (ringW - 1) + 2 * (ringH - 1);
    zones.push({
      id,
      ox,
      oy,
      outerLeft,
      top,
      path,
      exitIdx: 1 + inZonePts.length - 1,
      loopLen,
      inZone: length(inZonePts),
      approach: Math.abs(entrance.x - edge),
      toCenter: length(toCenterPts),
      center: length(centerPts),
      toCastle: length(castlePts),
      total: length(path),
    });
  }

  // shared road tiles: every zone's route from its exit on (exit road, joined road, central loop, castle road)
  const roadTiles = new Set<string>();
  for (const z of zones) tilesOf(z.path.slice(z.exitIdx), roadTiles);
  const inRing = (x: number, y: number) => zones.some((z) => x >= z.ox && x < z.ox + ringW && y >= z.oy && y < z.oy + ringH);
  for (const z of zones) for (let x = z.ox; x < z.ox + ringW; x++) for (let y = z.oy; y < z.oy + ringH; y++) roadTiles.delete(key(x, y));
  // the castle plaza: stone under and around the castle, no cells
  const plaza: P[] = [];
  const cx = Math.floor(castle.x);
  const cy = Math.floor(castle.y);
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 2; x <= cx + 2; x++) plaza.push({ x, y });
  const onPlaza = (x: number, y: number) => plaza.some((p) => p.x === x && p.y === y);

  // shared cells: free tiles touching a shared road tile (8 neighbours), outside the rings, not on the plaza and not
  // under a barracks deck (the row right under each zone ring)
  const deck = (x: number, y: number) => zones.some((z) => y === z.oy + ringH && x >= z.ox && x < z.ox + ringW);
  const seen = new Set<string>();
  const sharedCells: P[] = [];
  for (const t of roadTiles) {
    const [rx, ry] = t.split(',').map(Number);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = rx + dx;
        const y = ry + dy;
        const k = key(x, y);
        if (x < left || x >= width - approach || y < 0 || y >= height || roadTiles.has(k) || seen.has(k) || inRing(x, y) || onPlaza(x, y) || deck(x, y)) continue;
        seen.add(k);
        sharedCells.push({ x: x + 0.5, y: y + 0.5 });
      }
  }
  // the whole inside of the central loop is shared too (its middle touches no road)
  for (let y = loop.y0 + 1; y < loop.y1; y++)
    for (let x = loop.x0 + 1; x < loop.x1; x++)
      if (!seen.has(key(x, y)) && !roadTiles.has(key(x, y))) {
        seen.add(key(x, y));
        sharedCells.push({ x: x + 0.5, y: y + 0.5 });
      }
  sharedCells.sort((a, b) => a.y - b.y || a.x - b.x);
  return { gridW, gridH, ringW, ringH, width, height, roadX, loop, castle, plaza, zones, roadTiles, sharedCells };
}

export const MAP4 = buildMap4();
