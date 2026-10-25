// Expected number of draws until the first rare / legend / ancient general, Monte Carlo.
//   npm run draws -- [--trials 20000]
// One team draws over and over (no coin or space limits) and always merges as soon as it can,
// lowest tier first. Two rule sets are compared:
//   old: only 3 IDENTICAL units merge (same soldier type or the same named general)
//   new: 3 soldiers of the same category and tier, or 3 generals of the same tier
// (the new rules also allow mixed-tier soldier merges; a careful player avoids them, so the
// greedy player here only merges same-tier triples, like auto-merge)

import { FIRST_GENERAL_TIER, TIERS } from '../config/balance';
import { createSim, getDef, rollDrawDef, rollMergeDef } from '../src/sim';

const a = process.argv.slice(2);
const trials = a.indexOf('--trials') >= 0 ? Number(a[a.indexOf('--trials') + 1]) : 20000;
const MAX_DRAWS = 20000;

function run(rule: 'old' | 'new', seed: number): number[] {
  const s = createSim(seed);
  const first = [-1, -1, -1, -1, -1, -1];
  const units: string[] = [];
  const got = (def: string, draws: number) => {
    const t = getDef(def).tier;
    if (t >= FIRST_GENERAL_TIER && first[t] < 0) first[t] = draws;
  };
  const key = (def: string) => {
    if (rule === 'old') return def;
    const d = getDef(def);
    return d.tier < FIRST_GENERAL_TIER ? `${d.category}:${d.tier}` : `g:${d.tier}`;
  };
  for (let draws = 1; draws <= MAX_DRAWS && (first[3] < 0 || first[4] < 0 || first[5] < 0); draws++) {
    const def = rollDrawDef(s);
    units.push(def);
    got(def, draws);
    // merge until nothing is left to merge (lowest tier first, ancients never)
    for (;;) {
      const groups = new Map<string, number[]>();
      units.forEach((u, i) => {
        if (getDef(u).tier >= 5) return;
        const k = key(u);
        groups.set(k, [...(groups.get(k) ?? []), i]);
      });
      const ready = [...groups.values()].filter((g) => g.length >= 3).sort((x, y) => getDef(units[x[0]]).tier - getDef(units[y[0]]).tier);
      if (!ready.length) break;
      const [i0, i1, i2] = ready[0];
      const out = rollMergeDef(s, getDef(units[i0]));
      for (const i of [i2, i1, i0]) units.splice(i, 1);
      units.push(out);
      got(out, draws);
    }
  }
  return first;
}

for (const rule of ['old', 'new'] as const) {
  const sums = [0, 0, 0, 0, 0, 0];
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < trials; i++) {
    const f = run(rule, 1 + i);
    for (let t = FIRST_GENERAL_TIER; t < TIERS.length; t++) if (f[t] > 0) (sums[t] += f[t]), counts[t]++;
  }
  const line = [3, 4, 5].map((t) => `${TIERS[t]} ${(sums[t] / Math.max(1, counts[t])).toFixed(1)} draws (${counts[t]}/${trials})`).join(' · ');
  console.log(`${rule} rules: expected draws to the first ${line}`);
}
