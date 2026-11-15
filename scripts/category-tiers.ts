// 전설 / 고대 generals by enemy category, 기여 피해량 included (scripts/assistlib.ts, src/sim ASSIST: analysis only).
// The same conditions for everyone: the general + two fixed allies (하후연, 태사자: 희귀 archers with no buff / debuff of
// their own) on the nearest cells, the same CELLS, and for each enemy category 5 real waves of rounds 31-35 (the
// game's own counts, HP and spawn timing; every enemy of the wave made that category; the castle never falls).
// Per general and category: his direct damage + his contribution (what his buffs / debuffs added to the allies'
// hits), and how far that is from the tier average.
//   npx tsx scripts/category-tiers.ts [tiers=legend,ancient] [first round=31] [waves=5] [cells=6] [--best]
// --best: each general on his own best cell instead of the shared CELLS: every cell he may stand on is tried with one
// wave (round `first`) of each category, the one with the most direct + contribution is used for the measurement.
import { CATEGORIES, GENERALS, type Category } from '../config/balance';
import { buildWave, canStandOn, cellPos, createSim, GEO, getDef, isBossRound, step, type SimState } from '../src/sim';
import { assistStart, assistTake } from './assistlib';

const BEST = process.argv.includes('--best');
const argv = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const tiers = (argv[0] ?? 'legend,ancient').split(',') as ('rare' | 'legend' | 'ancient')[];
const FIRST = Number(argv[1] ?? 31);
const WAVES = Number(argv[2] ?? 5);
const NCELLS = Number(argv[3] ?? 6);
const ALLIES = ['g:하후연', 'g:태사자'];
const KO: Record<Category, string> = { sword: '검', spear: '창', cavalry: '기병', bow: '궁', strategist: '책략' };

// the same cells for every general: spread over the cells a melee general may use (so every general can stand there)
const melee = getDef(`g:${GENERALS.legend.find((g) => g.category === 'spear')!.name}`);
const okCells = [...Array(GEO.cellCount).keys()].filter((c) => canStandOn(melee, c));
const CELLS = Array.from({ length: NCELLS }, (_, i) => okCells[Math.floor(((i + 0.5) * okCells.length) / NCELLS)]);
const near = (cell: number) => {
  const p = cellPos(GEO, 0, cell);
  return [...Array(GEO.cellCount).keys()].filter((c) => c !== cell).sort((a, b) => {
    const pa = cellPos(GEO, 0, a), pb = cellPos(GEO, 0, b);
    return Math.hypot(pa.x - p.x, pa.y - p.y) - Math.hypot(pb.x - p.x, pb.y - p.y) || a - b;
  }).slice(0, 2);
};

const force = (s: SimState, cat: Category) => {
  for (const w of [s.wave, s.nextWave]) for (const x of w) x.category = cat;
};

/** One general on one cell vs WAVES waves of one category: his direct damage and contribution. */
function run(name: string, cell: number, cat: Category, waveCount = WAVES): { direct: number; assist: number } {
  const s = createSim(11);
  const key = `g:${name}`;
  s.units.push({ id: s.nextId++, team: 0, def: key, cell, slot: -1, cooldown: 0, born: FIRST });
  near(cell).forEach((c, i) => s.units.push({ id: s.nextId++, team: 0, def: ALLIES[i], cell: c, slot: -1, cooldown: 0, born: FIRST }));
  // start right before round FIRST with its wave (and the ones after) of this category
  let r = FIRST;
  while (isBossRound(r)) r++;
  s.round = r - 1;
  s.phase = 'running';
  s.nextCategory = cat;
  s.nextWave = buildWave(s, r, cat);
  s.roundTick = 1e6; // (the round is over: the next one starts on the first step)
  s.wave = [];
  s.enemies = [];
  assistTake();
  let waves = 0;
  let last = s.round;
  for (let t = 0; t < (waveCount + 1) * 60 * 20 && waves <= waveCount; t++) {
    force(s, cat);
    step(s, []);
    s.castleHp = 1e9;
    if (s.phase !== 'running') s.phase = 'running';
    if (s.round !== last) {
      last = s.round;
      if (isBossRound(s.round)) s.wave = []; // (skip a boss round's lone boss)
      waves++;
    }
  }
  const a = new Map(assistTake().assist);
  return { direct: s.dmg.byDef[0][key] ?? 0, assist: a.get(key) ?? 0 };
}

assistStart();
const pct = (v: number) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(0)}%`;
for (const tier of tiers) {
  const t0 = performance.now();
  const rows = GENERALS[tier].map((g) => {
    const by: Record<string, { direct: number; assist: number }> = {};
    // --best: his best cell (one wave of each category per candidate cell)
    let cells = CELLS;
    if (BEST) {
      let best = -1, bestV = -1;
      for (let c = 0; c < GEO.cellCount; c++) {
        if (!canStandOn(getDef(`g:${g.name}`), c)) continue;
        const v = CATEGORIES.reduce((t, cat) => { const x = run(g.name, c, cat, 1); return t + x.direct + x.assist; }, 0);
        if (v > bestV) (bestV = v), (best = c);
      }
      cells = [best];
    }
    for (const cat of CATEGORIES) {
      let d = 0, a = 0;
      for (const c of cells) {
        const x = run(g.name, c, cat);
        d += x.direct;
        a += x.assist;
      }
      by[cat] = { direct: d / cells.length, assist: a / cells.length };
    }
    const direct = CATEGORIES.reduce((t, c) => t + by[c].direct, 0) / CATEGORIES.length;
    const assist = CATEGORIES.reduce((t, c) => t + by[c].assist, 0) / CATEGORIES.length;
    return { id: g.id, name: g.name, by, direct, assist, total: direct + assist };
  });
  const avg = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r), 0) / rows.length;
  const avgTotal = avg((r) => r.total), avgDirect = avg((r) => r.direct);
  const avgCat = Object.fromEntries(CATEGORIES.map((c) => [c, avg((r) => r.by[c].direct + r.by[c].assist)]));
  console.log(`\n== ${tier} (${rows.length}명, 라운드 ${FIRST}~ ${WAVES}웨이브 x 병종, ${BEST ? '장수마다 최적의 칸' : `칸 ${CELLS.length}개`}, ${((performance.now() - t0) / 1000).toFixed(0)}s)`);
  console.log(`| 장수 | 합계 vs 평균 | 직접 vs 평균 | 기여 비율 | ${CATEGORIES.map((c) => `vs ${KO[c]}`).join(' | ')} |`);
  console.log(`|---|---|---|---|${CATEGORIES.map(() => '---').join('|')}|`);
  for (const r of rows.sort((a, b) => b.total - a.total))
    console.log(`| ${r.name} | ${pct(r.total / avgTotal - 1)} | ${pct(r.direct / avgDirect - 1)} | ${((r.assist / r.total) * 100).toFixed(0)}% | ${CATEGORIES.map((c) => pct((r.by[c].direct + r.by[c].assist) / avgCat[c] - 1)).join(' | ')} |`);
}
