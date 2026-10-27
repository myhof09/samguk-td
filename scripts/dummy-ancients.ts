// Ancient generals alone vs a dummy wave: each ancient on its own on one cell (every cell of the left zone in turn),
// a steady stream of tough enemies (all categories in turn) walks the road for 60 s; damage = HP removed by him.
// Prints each ancient's damage vs the ancient average (balance check for a new ancient: within +-15%).
//   npx tsx scripts/dummy-ancients.ts [seconds=60] [hp=4000]

import { CATEGORIES, GENERALS } from '../config/balance';
import { createSim, GEO, pointAt, step, TPS, type Enemy } from '../src/sim';

const seconds = Number(process.argv[2] ?? 60);
const hp = Number(process.argv[3] ?? 4000);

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

const rows = GENERALS.ancient.map((g) => {
  let sum = 0;
  for (let c = 0; c < GEO.cellCount; c++) sum += run(g.name, c);
  return { name: g.name, dmg: sum / GEO.cellCount };
});
const avgOthers = rows.filter((r) => r.name !== '이순신').reduce((a, r) => a + r.dmg, 0) / (rows.length - 1);
const avg = rows.reduce((a, r) => a + r.dmg, 0) / rows.length;
for (const r of rows) console.log(`${r.name.padEnd(4)} ${Math.round(r.dmg).toString().padStart(8)}  vs avg ${((r.dmg / avg - 1) * 100).toFixed(0)}%  vs others' avg ${((r.dmg / avgOthers - 1) * 100).toFixed(0)}%`);
