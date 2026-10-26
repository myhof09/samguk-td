// Balance diagnosis (no changes): headless bot games with the current rules (dense waves, real skills), both
// teams played by the bot. Prints clear rate, losing rounds, castle damage by path / enemy tier, coins per team
// per round, first rare / legend / ancient round, and generals by damage share. Writes a JSON summary.
//   npx tsx scripts/balance-diag.ts [games=300] [out.json]  (2-player naive diagnosis of 2026-10-27; the balance pass uses balance.ts)

import { writeFileSync } from 'node:fs';
import { BALANCE } from '../config/balance';
import { BOSS_NAME } from '../config/bosses';
import { botCommand, createSim, getDef, isBossRound, step, type Command, type SimState } from '../src/sim';

const games = Number(process.argv[2] ?? 300);
const out = process.argv[3];

const lostAt: Record<number, number> = {};
const lossCause: Record<string, number> = {}; // last leak before the fall: path + tier
const leakBy: Record<string, number> = {}; // castle damage by path and tier
let leakTotal = 0;
const coinsByRound: number[][] = [[], []]; // kill + bonus coins per round (sum over games), per team
const gamesReachingRound: number[] = [];
const firstTier: Record<string, number[]> = { rare: [], legend: [], ancient: [] };
const genShare: Record<string, { games: number; share: number; dmg: number }> = {};
let clears = 0;
const t0 = Date.now();

for (let g = 0; g < games; g++) {
  const s: SimState = createSim(1000 + g * 7919);
  const first: Record<number, number>[] = [{}, {}];
  let lastLeak = '';
  while (s.phase !== 'won' && s.phase !== 'lost') {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) for (const t of [0, 1] as const) {
      const c = botCommand(s, t);
      if (c) cmds.push(c);
    }
    for (const e of step(s, cmds)) {
      if (e.e === 'leak') {
        const k = `${e.side ? 'B' : 'A'} 길 · ${e.tier === 'boss' ? '보스' : '일반 적'}`;
        leakBy[k] = (leakBy[k] ?? 0) + e.damage;
        leakTotal += e.damage;
        const br = Math.floor(s.round / 10) * 10; // a boss can still walk in the round after its own
        lastLeak = `${e.side ? 'B' : 'A'} 길 ${e.tier === 'boss' ? `보스 ${BOSS_NAME[br] ?? ''} (${br}R 보스, ${s.round}R에 도착)` : e.tier}`;
      } else if (e.e === 'kill' || e.e === 'bonus') {
        (coinsByRound[e.team][s.round] ??= 0);
        coinsByRound[e.team][s.round] += e.coins;
      } else if (e.e === 'draw' || e.e === 'merge') {
        const tier = getDef(e.e === 'draw' ? e.def : e.to).tier;
        for (const t of [3, 4, 5]) if (tier >= t && !first[e.team][t]) first[e.team][t] = Math.max(1, s.round);
      }
    }
  }
  for (let r = 1; r <= s.round; r++) gamesReachingRound[r] = (gamesReachingRound[r] ?? 0) + 1;
  if (s.phase === 'won') clears++;
  else {
    lostAt[s.round] = (lostAt[s.round] ?? 0) + 1;
    lossCause[lastLeak] = (lossCause[lastLeak] ?? 0) + 1;
  }
  for (const t of [0, 1] as const) {
    for (const [k, name] of [[3, 'rare'], [4, 'legend'], [5, 'ancient']] as const) if (first[t][k]) firstTier[name].push(first[t][k]);
    const total = s.dmg.total[t] || 1;
    for (const [def, d] of Object.entries(s.dmg.byDef[t])) {
      if (!def.startsWith('g:')) continue;
      const v = (genShare[def] ??= { games: 0, share: 0, dmg: 0 });
      v.games++;
      v.share += d / total;
      v.dmg += d;
    }
  }
  if ((g + 1) % 25 === 0) console.log(`${g + 1}/${games} games, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const pct = (a: number, b: number) => `${((a / Math.max(1, b)) * 100).toFixed(1)}%`;
const gens = Object.entries(genShare)
  .filter(([, v]) => v.games >= Math.max(5, games * 0.05))
  .map(([k, v]) => ({ name: getDef(k).name, tier: getDef(k).tier, games: v.games, share: v.share / v.games, perGame: v.dmg / v.games }))
  .sort((a, b) => b.share - a.share);
const res = {
  games,
  seconds: Math.round((Date.now() - t0) / 1000),
  clearRate: pct(clears, games),
  lostAt: Object.entries(lostAt).sort((a, b) => b[1] - a[1]),
  lossCause: Object.entries(lossCause).sort((a, b) => b[1] - a[1]),
  survival: [10, 20, 30, 40, 50, 60].map((r) => [r, pct(gamesReachingRound[r] ?? 0, games)]),
  bossFalls: [10, 20, 30, 40, 50, 60].map((r) => [r, BOSS_NAME[r], lostAt[r] ?? 0]),
  castleDamage: Object.entries(leakBy)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => [k, Math.round(v / games), pct(v, leakTotal)]),
  coinsPerRound: [1, 5, 10, 11, 20, 21, 30, 31, 40, 41, 50, 51, 59, 60].map((r) => [
    r,
    Math.round((coinsByRound[0][r] ?? 0) / Math.max(1, gamesReachingRound[r] ?? 0)),
    Math.round((coinsByRound[1][r] ?? 0) / Math.max(1, gamesReachingRound[r] ?? 0)),
    BALANCE.rounds.allowanceBase + BALANCE.rounds.allowancePerRound * (r - 1),
    isBossRound(r) ? 'boss' : '',
  ]),
  firstRound: Object.fromEntries(Object.entries(firstTier).map(([k, v]) => [k, { avg: +avg(v).toFixed(1), teams: pct(v.length, games * 2) }])),
  strongest: gens.slice(0, 8).map((g) => [g.name, g.tier, `${(g.share * 100).toFixed(1)}%`, Math.round(g.perGame), g.games]),
  weakest: gens.slice(-8).reverse().map((g) => [g.name, g.tier, `${(g.share * 100).toFixed(1)}%`, Math.round(g.perGame), g.games]),
};
console.log(JSON.stringify(res, null, 1));
if (out) writeFileSync(out, JSON.stringify(res, null, 1));
