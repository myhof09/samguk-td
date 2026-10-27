// Per-general value: on the same seeds, a baseline run and one run per general where each team gets that general
// in its barracks at a fixed round (rare R6, legend R10, ancient R15), locked so merges keep it. Value = gain in average round reached;
// also the general's share of its team's damage. Prints a table per tier (vs the tier average).
//   npx tsx scripts/balance-generals.ts [games=100] [out.json]

import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { GENERALS } from '../config/balance';

const games = process.argv[2] ?? '100';
const out = process.argv[3];
const run = (extra: string[]) => {
  const r = spawnSync('npx', ['tsx', 'scripts/balance-par.ts', '--games', games, '--bot', 'smart', ...extra], { shell: process.platform === 'win32', encoding: 'utf8', maxBuffer: 64 << 20 });
  return JSON.parse(r.stdout) as { avgRound: number; generals: Record<string, { list: string[] }> };
};
const base = run([]).avgRound;
const rows: { name: string; tier: string; gain: number; share: number }[] = [];
for (const [tier, list] of Object.entries(GENERALS)) {
  const round = tier === 'rare' ? 6 : tier === 'legend' ? 10 : 15;
  for (const g of list) {
    const r = run(['--give', `g:${g.name}@${round}`]);
    const t = tier === 'rare' ? '3' : tier === 'legend' ? '4' : '5';
    const line = (r.generals[t]?.list ?? []).find((x) => x.startsWith(`${g.name} `));
    rows.push({ name: g.name, tier, gain: +(r.avgRound - base).toFixed(2), share: line ? Number(line.split(' ')[1]) : 0 });
    console.error(`${g.name} ${(r.avgRound - base).toFixed(2)}`);
  }
}
const report: Record<string, unknown> = { baseAvgRound: base };
for (const tier of ['rare', 'legend', 'ancient']) {
  const list = rows.filter((r) => r.tier === tier);
  const avgGain = list.reduce((a, r) => a + r.gain, 0) / list.length;
  const avgShare = list.reduce((a, r) => a + r.share, 0) / list.length;
  report[tier] = {
    avgGain: +avgGain.toFixed(2),
    avgShare: +avgShare.toFixed(2),
    list: list.sort((a, b) => b.gain - a.gain).map((r) => `${r.name} gain ${r.gain} (${avgGain ? ((r.gain / avgGain - 1) * 100).toFixed(0) : '-'}%) share ${r.share} (${avgShare ? ((r.share / avgShare - 1) * 100).toFixed(0) : '-'}%)`),
  };
}
console.log(JSON.stringify(report, null, 1));
if (out) writeFileSync(out, JSON.stringify({ report, rows }, null, 1));
