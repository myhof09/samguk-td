// Tunes config/kits.ts `base` (the multiplier of a 조선 / 일본 general's own hits): each one alone against the dummy wave of
// scripts/dummy-tiers.ts, its damage averaged over HP 20000 and 200000, compared with the average of the tier's OLD generals
// (the same two HPs). Damage is linear in `base`, so each pass sets base *= 1 / ratio; a few passes (kills cap a strong
// general at low HP).    npx tsx scripts/kits-calibrate.ts [passes=3] [seconds=40] [id,id]
import { CATEGORIES, GENERALS } from '../config/balance';
import { KIT, KITS } from '../config/kits';
import { canStandOn, createSim, GEO, getDef, pointAt, step, TPS, type Enemy } from '../src/sim';

const passes = Number(process.argv[2] ?? 3);
const seconds = Number(process.argv[3] ?? 40);
const HPS = [20000, 200000];
const NEWGEN = new Set(KITS.map((k) => k.id));
const ONLY = process.argv[4]?.split(',');
const TIERS = ['rare', 'legend', 'ancient'] as const;
const tierList = ONLY ? TIERS.filter((t) => GENERALS[t].some((g) => ONLY.includes(g.id))) : TIERS;

function run(name: string, cell: number, hp: number): number {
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
    step(s);
    s.castleHp = 1e9;
    s.phase = 'running';
  }
  return s.dmg.total[0];
}
function dmgOf(name: string, hp: number): number {
  let sum = 0;
  let n = 0;
  for (let c = 0; c < GEO.cellCount; c++) {
    if (!canStandOn(getDef(`g:${name}`), c)) continue;
    sum += run(name, c, hp);
    n++;
  }
  return sum / n;
}

const tierOf = (id: string) => TIERS.find((t) => GENERALS[t].some((g) => g.id === id))!;
const avgOld: Record<string, number[]> = {};
for (const t of tierList) {
  const olds = GENERALS[t].filter((g) => !NEWGEN.has(g.id));
  avgOld[t] = HPS.map((hp) => olds.reduce((a, g) => a + dmgOf(g.name, hp), 0) / olds.length);
  console.log(t, 'old average', avgOld[t].map(Math.round));
}
for (let pass = 1; pass <= passes; pass++) {
  const rows: string[] = [];
  for (const k of KITS.filter((x) => !ONLY || ONLY.includes(x.id))) {
    const g = Object.values(GENERALS).flat().find((x) => x.id === k.id)!;
    const t = tierOf(k.id);
    const r = HPS.map((hp, i) => dmgOf(g.name, hp) / avgOld[t][i]);
    const ratio = (r[0] + r[1]) / 2;
    if (pass < passes) KIT.get(k.id)!.base = Math.round((k.base / ratio) * 100) / 100;
    rows.push(`${k.id} ${t} base ${k.base} ratio ${r.map((x) => x.toFixed(2)).join(' / ')} avg ${ratio.toFixed(2)}`);
  }
  console.log(`-- pass ${pass}${pass === passes ? ' (final check, base unchanged)' : ''}\n${rows.join('\n')}`);
}
console.log('BASES ' + JSON.stringify(Object.fromEntries(KITS.map((k) => [k.id, k.base]))));
