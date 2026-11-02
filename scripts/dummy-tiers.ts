// Generals alone vs a dummy wave, per tier (balance check for new generals: within +-15% of the tier average).
// Each general alone on one cell (every cell of the left zone he may stand on in turn: melee only next to the road), a steady stream of enemies (all categories
// in turn) walks the road; damage = HP removed by him.
//   npx tsx scripts/dummy-tiers.ts [tier=rare,legend] [seconds=40] [hp=20000]   (run it at 20000 and 200000: kills
//   cap a strong general at low HP, area damage piles up at high HP; the check uses the average of both)
//   --assist: 기여 피해량 too (scripts/assistlib.ts): two fixed allies (희귀 archer generals with no buff / debuff of
//   their own: 하후연, 태사자; auras reach generals only) on the nearest cells so
//   buffs and debuffs have someone to help; per general his direct damage, his contribution and the sum

import { CATEGORIES, GENERALS } from '../config/balance';
import { KITS } from '../config/kits';
import { canStandOn, cellPos, createSim, GEO, getDef, pointAt, step, TPS, type Enemy } from '../src/sim';
import { assistStart, assistTake } from './assistlib';

const argv = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const ASSIST_RUN = process.argv.includes('--assist');
const tiers = (argv[0] ?? 'rare,legend').split(',') as ('rare' | 'legend' | 'ancient')[];
const seconds = Number(argv[1] ?? 40);
const hp = Number(argv[2] ?? 20000);
if (ASSIST_RUN) assistStart();
const ALLIES = ['g:하후연', 'g:태사자'];
/** --assist: the two cells nearest to `cell` (allies stand there). */
const near = (cell: number) => {
  const p = cellPos(GEO, 0, cell);
  return [...Array(GEO.cellCount).keys()].filter((c) => c !== cell).sort((a, b) => {
    const pa = cellPos(GEO, 0, a), pb = cellPos(GEO, 0, b);
    return Math.hypot(pa.x - p.x, pa.y - p.y) - Math.hypot(pb.x - p.x, pb.y - p.y) || a - b;
  }).slice(0, 2);
};
const NEWGEN = new Set(KITS.map((k) => k.id)); // 2026-11-01: 조선 / 일본: judged against the average of the OLD generals of the tier
const NEW = new Set(['jiangwei', 'sunquan', 'jiaxu', 'pangde', 'caoren', 'xunyu', 'pangtong', 'madai', 'yanyan', 'fazheng', 'zhoutai', 'huanggai', 'lingtong', 'sunshangxiang', 'huaxiong', 'gaoshun', 'zhangxiu', 'wenchou', 'mateng', 'zhangren', 'huangzu', 'chengong']);

function run(name: string, cell: number): { direct: number; assist: number } {
  const s = createSim(3);
  s.phase = 'running';
  s.round = 15;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  s.units.push({ id: s.nextId++, team: 0, def: `g:${name}`, cell, slot: -1, cooldown: 0, born: s.round });
  if (ASSIST_RUN) near(cell).forEach((c, i) => s.units.push({ id: s.nextId++, team: 0, def: ALLIES[i], cell: c, slot: -1, cooldown: 0, born: s.round }));
  let k = 0;
  for (let t = 0; t < seconds * TPS; t++) {
    if (t % 12 === 0) {
      const p = pointAt(GEO.paths[0], 0);
      const e: Enemy = { id: s.nextId++, side: 0, tier: 'normal', category: CATEGORIES[k++ % CATEGORIES.length], faction: 0, hp, maxHp: hp, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, share: 0 };
      s.enemies.push(e);
    }
    step(s, []);
    s.castleHp = 1e9;
    s.phase = 'running';
  }
  if (!ASSIST_RUN) return { direct: s.dmg.total[0], assist: 0 };
  const a = new Map(assistTake().assist);
  return { direct: s.dmg.byDef[0][`g:${name}`] ?? 0, assist: a.get(`g:${name}`) ?? 0 };
}

for (const tier of tiers) {
  const rows = GENERALS[tier].map((g) => {
    let direct = 0;
    let assist = 0;
    let n = 0;
    for (let c = 0; c < GEO.cellCount; c++) {
      if (!canStandOn(getDef(`g:${g.name}`), c)) continue;
      const r = run(g.name, c);
      direct += r.direct;
      assist += r.assist;
      n++;
    }
    return { id: g.id, name: g.name, dmg: (direct + assist) / n, direct: direct / n, assist: assist / n };
  });
  const olds = rows.filter((r) => !NEWGEN.has(r.id));
  const avg = olds.reduce((a, r) => a + r.dmg, 0) / olds.length;
  const avgD = olds.reduce((a, r) => a + r.direct, 0) / olds.length;
  console.log(`== ${tier}: average ${Math.round(avg)} (old generals; + = 조선 / 일본)${ASSIST_RUN ? ' · 직접+기여 (direct-only average ' + Math.round(avgD) + ')' : ''}`);
  for (const r of rows.sort((a, b) => b.dmg - a.dmg))
    console.log(`${NEWGEN.has(r.id) ? '+' : NEW.has(r.id) ? '*' : ' '} ${r.name.padEnd(4)} ${r.id.padEnd(14)} ${((r.dmg / avg - 1) * 100).toFixed(0).padStart(4)}%` +
      (ASSIST_RUN ? `   직접 ${((r.direct / avgD - 1) * 100).toFixed(0).padStart(4)}%  기여 ${Math.round(r.assist).toString().padStart(9)} (${((r.assist / Math.max(1, r.dmg)) * 100).toFixed(0)}%)` : ''));
}
