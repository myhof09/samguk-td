// Generals alone vs a dummy wave, per tier (balance check for new generals: within +-15% of the tier average).
// Each general alone on one cell (every cell of the left zone he may stand on in turn: melee only next to the road), a steady stream of enemies (all categories
// in turn) walks the road; damage = HP removed by him.
//   npx tsx scripts/dummy-tiers.ts [tier=rare,legend] [seconds=40] [hp=20000]   (run it at 20000 and 200000: kills
//   cap a strong general at low HP, area damage piles up at high HP; the check uses the average of both)

import { CATEGORIES, GENERALS } from '../config/balance';
import { KITS } from '../config/kits';
import { canStandOn, createSim, GEO, getDef, pointAt, step, TPS, type Enemy } from '../src/sim';

const tiers = (process.argv[2] ?? 'rare,legend').split(',') as ('rare' | 'legend' | 'ancient')[];
const seconds = Number(process.argv[3] ?? 40);
const hp = Number(process.argv[4] ?? 20000);
const NEWGEN = new Set(KITS.map((k) => k.id)); // 2026-11-01: 조선 / 일본: judged against the average of the OLD generals of the tier
const NEW = new Set(['jiangwei', 'sunquan', 'jiaxu', 'pangde', 'caoren', 'xunyu', 'pangtong', 'madai', 'yanyan', 'fazheng', 'zhoutai', 'huanggai', 'lingtong', 'sunshangxiang', 'huaxiong', 'gaoshun', 'zhangxiu', 'wenchou', 'mateng', 'zhangren', 'huangzu', 'chengong']);

function run(name: string, cell: number): number {
  const s = createSim(3);
  s.phase = 'running';
  s.round = 15;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  s.units.push({ id: s.nextId++, team: 0, def: `g:${name}`, cell, slot: -1, cooldown: 0, born: s.round });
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
  return s.dmg.total[0];
}

for (const tier of tiers) {
  const rows = GENERALS[tier].map((g) => {
    let sum = 0;
    let n = 0;
    for (let c = 0; c < GEO.cellCount; c++) {
      if (!canStandOn(getDef(`g:${g.name}`), c)) continue;
      sum += run(g.name, c);
      n++;
    }
    return { id: g.id, name: g.name, dmg: sum / n };
  });
  const olds = rows.filter((r) => !NEWGEN.has(r.id));
  const avg = olds.reduce((a, r) => a + r.dmg, 0) / olds.length;
  console.log(`== ${tier}: average ${Math.round(avg)} (old generals; + = 조선 / 일본)`);
  for (const r of rows.sort((a, b) => b.dmg - a.dmg)) console.log(`${NEWGEN.has(r.id) ? '+' : NEW.has(r.id) ? '*' : ' '} ${r.name.padEnd(4)} ${r.id.padEnd(14)} ${((r.dmg / avg - 1) * 100).toFixed(0).padStart(4)}%`);
}
