// 증강 개인 general fairness, the fast way: every archer general in the same fixed scenario (the same seed and waves -
// keyed rolls -, the same augment picks: always the first card), the castle kept standing. Two measures:
//   dps   total damage over rounds 1-20 with the enemies x50 HP (few die: the traits' damage counts, hardly any kill cap)
//   boss  ticks to kill round 10's boss (normal HP)
// Prints each general's difference from the mean (target: within ±5%).
//   npx tsx scripts/aug-fair.ts [--seeds 3] [--from 100]   (--from: the first seed - run two processes for more seeds)
import { AUG_GENERALS } from '../config/augment';
import { createSim, step, type SimState } from '../src/sim';

const a = process.argv.slice(2);
const SEEDS = Number(a.includes('--seeds') ? a[a.indexOf('--seeds') + 1] : '3');
const FROM = Number(a.includes('--from') ? a[a.indexOf('--from') + 1] : '100');

function game(seed: number, gen: string, tank: boolean): { dmg: number; boss: number } {
  const s: SimState = createSim(seed, 'solo', false, true, true); // (daily keyed rolls: the waves never move)
  step(s, [{ t: 'augGen', seat: 1, gen }]);
  const seen = new Set<number>();
  let boss = -1;
  let bossAt = -1;
  while (s.round <= 20) {
    step(s, s.ag!.off && s.tick - s.ag!.off.at === 20 ? [{ t: 'augPick', seat: 1, i: 0 }] : []);
    for (const e of s.enemies)
      if (!seen.has(e.id)) {
        seen.add(e.id);
        if (tank) ((e.hp *= 50), (e.maxHp *= 50));
        if (!tank && e.tier === 'boss' && s.round === 10 && boss < 0) ((boss = e.id), (bossAt = s.tick));
      }
    if (!tank && boss > 0 && bossAt >= 0 && !s.enemies.some((e) => e.id === boss && e.hp > 0)) {
      return { dmg: s.dmg.total[0], boss: s.tick - bossAt };
    }
    s.castleHp = 100;
    if ((s.phase as string) === 'lost') s.phase = 'running';
    if (!tank && s.round > 11 && boss > 0) return { dmg: 0, boss: 9999 };
  }
  return { dmg: s.dmg.total[0], boss: 0 };
}

const rows = AUG_GENERALS.map((g) => {
  let dmg = 0;
  let boss = 0;
  for (let i = 0; i < SEEDS; i++) {
    dmg += game(FROM + i, g.name, true).dmg;
    boss += game(FROM + i, g.name, false).boss;
  }
  return { name: g.name, dmg: dmg / SEEDS, boss: boss / SEEDS };
});
const md = rows.reduce((p, r) => p + r.dmg, 0) / rows.length;
const mb = rows.reduce((p, r) => p + r.boss, 0) / rows.length;
rows.sort((x, y) => y.dmg - x.dmg);
for (const r of rows) console.log(`${r.name}: damage ${(((r.dmg / md) - 1) * 100).toFixed(1)}%  boss time ${(((r.boss / mb) - 1) * 100).toFixed(1)}%`);
