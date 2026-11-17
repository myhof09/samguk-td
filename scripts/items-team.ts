// 일기토 items at the team level: real 1인 bot fields (.duel-fields.json, scripts/duel-bal.ts) near rounds 50 / 80 / 110,
// one item on one field general (each field, a fixed pick) vs none: the whole field's damage per second against a
// steady dummy wave (enemies too tough to die, an elite every 6th, a boss every 60th), averaged over the items by the
// grade odds (= what one duel's prize adds to a team). Target: at most ~5%.
//   npx tsx scripts/items-team.ts
import { readFileSync } from 'node:fs';
import { CATEGORIES } from '../config/balance';
import { DUEL_ITEM, ITEMS } from '../config/items';
import { fieldGenerals, geoOf, pointAt, step, TPS, type Enemy, type SimState } from '../src/sim';
import { keyed, rand } from '../src/sim/rng';

const FIELDS = (JSON.parse(readFileSync('.duel-fields.json', 'utf8')) as { list: SimState[] }).list;
const SECONDS = 25;

function teamDmg(field: SimState, holder: number | undefined, item: string | undefined): number {
  const s = JSON.parse(JSON.stringify(field)) as SimState;
  delete s.duelSeed;
  delete s.duelAt;
  s.enemies = [];
  s.wave = [];
  s.nextWave = [];
  s.carry = [];
  s.delayed = [];
  if (holder !== undefined && item) s.units.find((u) => u.id === holder)!.item = item;
  const P = geoOf(s).paths[0];
  const before = s.dmg.total[0];
  let k = 0;
  for (let t = 0; t < SECONDS * TPS; t++) {
    if (t % 12 === 0) {
      const p = pointAt(P, 0);
      const tier = k % 60 === 59 ? 'boss' : k % 6 === 5 ? 'elite' : 'normal';
      const e: Enemy = { id: s.nextId++, side: 0, tier, category: CATEGORIES[k++ % CATEGORIES.length], faction: 0, hp: 1e13, maxHp: 1e13, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, share: 0 };
      s.enemies.push(e);
    }
    s.roundTick = 100;
    s.advanceAt = -1;
    s.castleHp = 1e9;
    step(s, []);
  }
  return s.dmg.total[0] - before;
}

for (const R of [50, 80, 110]) {
  const near = FIELDS.filter((f) => Math.abs(f.round - (R === 110 ? 107 : R === 80 ? 77 : 53)) <= 0).slice(0, 4);
  let expect = 0;
  const per: string[] = [];
  for (let g = 0; g < 4; g++) {
    const items = ITEMS.filter((i) => i.grade === g);
    let gain = 0;
    let n = 0;
    for (const [fi, f] of near.entries()) {
      const gens = fieldGenerals(f);
      if (!gens.length) continue;
      const holder = gens[Math.floor(rand(keyed(fi, R)) * gens.length)].id;
      const base = teamDmg(f, undefined, undefined);
      for (const it of items) {
        gain += teamDmg(f, holder, it.id) / Math.max(1, base) - 1;
        n++;
      }
    }
    const mean = gain / Math.max(1, n);
    per.push(`${['일반', '희귀', '전설', '고대'][g]} ${(mean * 100).toFixed(1)}%`);
    expect += (DUEL_ITEM.odds[g] / 100) * mean;
  }
  console.log(`round ~${R} (${near.length} fields, field generals ~${Math.round(near.reduce((a, f) => a + fieldGenerals(f).length, 0) / Math.max(1, near.length))}): one prize adds ${(expect * 100).toFixed(1)}% team damage  [${per.join(' · ')}]`);
}
