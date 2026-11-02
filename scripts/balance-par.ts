// Runs scripts/balance.ts in parallel processes and prints the balance report (targets of the balance pass).
//   npx tsx scripts/balance-par.ts --games 1000 [--bot smart|naive] [--only sword] [--procs 10] [--out file.json]

import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { BOSS_NAME } from '../config/bosses';
import { getDef, TPS } from '../src/sim';
import { BANDS, emptyRaw, mergeRaw, type Raw } from './balance';
import { fmtDmg } from '../src/game/fmt';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.indexOf(`--${k}`) >= 0 ? a[a.indexOf(`--${k}`) + 1] : d);
const games = Number(arg('games', '1000'));
const procs = Number(arg('procs', '10'));
const bot = arg('bot', 'smart');
const only = arg('only', '');
const out = arg('out', '');
const t0 = Date.now();

function run(seed0: number, n: number): Promise<Raw> {
  return new Promise((res, rej) => {
    const args = ['tsx', 'scripts/balance.ts', '--games', String(n), '--seed0', String(seed0), '--bot', bot, ...(only ? ['--only', only] : []), ...(a.includes('--immortal') ? ['--immortal'] : []), ...(arg('smart', '') ? ['--smart', arg('smart', '')] : []), ...(arg('convert', '') ? ['--convert', arg('convert', '')] : []), ...(arg('give', '') ? ['--give', arg('give', '')] : [])];
    const p = spawn('npx', args, { shell: process.platform === 'win32' });
    let o = '';
    let e = '';
    p.stdout.on('data', (d) => (o += d));
    p.stderr.on('data', (d) => (e += d));
    p.on('close', (code) => (code === 0 ? res(JSON.parse(o) as Raw) : rej(new Error(e))));
  });
}

const per = Math.ceil(games / procs);
const raws = await Promise.all([...Array(procs)].map((_, i) => run(i * per, Math.min(per, games - i * per))));
const r = raws.reduce(mergeRaw, emptyRaw());
const pct = (x: number, y: number) => +((x / Math.max(1, y)) * 100).toFixed(1);
const losses = r.games - r.clears;
const genRows = Object.entries(r.gen)
  .filter(([, v]) => v.games >= r.teams * 0.03)
  .map(([k, v]) => ({ name: getDef(k).name, tier: getDef(k).tier, games: v.games, share: +((v.share / v.games) * 100).toFixed(2) }));
const byTier: Record<number, typeof genRows> = {};
for (const g of genRows) (byTier[g.tier] ??= []).push(g);
const report = {
  bot,
  only: only || 'mixed',
  games: r.games,
  seconds: Math.round((Date.now() - t0) / 1000),
  clearRate: pct(r.clears, r.games),
  avgRound: +(Object.values(r.reached).reduce((x, y) => x + y, 0) / r.games).toFixed(1), // rounds reached (60 = cleared or lost in 60)
  survival: Object.fromEntries([10, 20, 30, 40, 50, 60].map((x) => [x, pct(r.reached[x] ?? 0, r.games)])),
  // alive after each round (reached the next one, or cleared after 60) and the share of survivors lost in it
  curve: Object.fromEntries(
    [...Array(60)].map((_, i) => {
      const round = i + 1;
      const alive = round < 60 ? (r.reached[round + 1] ?? 0) : r.clears;
      return [round, pct(alive, r.games)];
    }),
  ),
  hazard: (() => {
    const h = (round: number) => {
      const start = r.reached[round] ?? 0;
      const after = round < 60 ? (r.reached[round + 1] ?? 0) : r.clears;
      return start ? (start - after) / start : 0;
    };
    const band = (a: number, b: number) => {
      const xs = [...Array(b - a + 1)].map((_, i) => a + i).filter((x) => (x - 1) % 10 !== 0); // boss arrivals apart
      return +((xs.reduce((x, y) => x + h(y), 0) / xs.length) * 100).toFixed(1);
    };
    return {
      'R1-5': band(1, 5),
      'R6-10': band(6, 10),
      'R11-20': band(11, 20),
      'R21-30': band(21, 30),
      'R31-40': band(31, 40),
      'R41-50': band(41, 50),
      'R51-60': band(51, 60),
      bossArrival: Object.fromEntries([11, 21, 31, 41, 51, 60].map((x) => [x, +(h(x) * 100).toFixed(1)])),
    };
  })(),
  lossBy: Object.fromEntries(Object.entries(r.lossBy).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k.startsWith('boss') ? `${k} ${BOSS_NAME[Number(k.slice(4))] ?? ''}` : k, pct(v, losses)])),
  lostAtTop: Object.entries(r.lostAt).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `${k}R ${pct(v, losses)}%`),
  // per round: castle HP at its start (avg over games that reached it), castle damage in it (avg), losses in it (% of games)
  mergesBy20PerGame: +((r.mergesBy20 ?? 0) / r.games).toFixed(1),
  fieldAttackAt20: Math.round((r.powerAt20 ?? 0) / Math.max(1, r.teamsAt20 ?? 0)),
  // bosses killed / (killed + leaked), per boss round (both sides)
  bossKillRate: Object.fromEntries([10, 20, 30, 40, 50, 60].map((x) => {
    const k = r.bossKillAt?.[x] ?? 0, l = r.bossLeakAt?.[x] ?? 0;
    return [x, k + l ? `${pct(k, k + l)}% of ${k + l}` : '-'];
  })),
  rounds: Object.fromEntries([...Array(60)].map((_, i) => i + 1).filter((x) => r.reached[x]).map((x) => [x, `castle ${((r.castleAt?.[x] ?? 0) / r.reached[x]).toFixed(0)} leak ${((r.leakAt?.[x] ?? 0) / r.reached[x]).toFixed(1)} lost ${pct(r.lostAt[x] ?? 0, r.games)}`])),
  castle: {
    bossShare: pct(r.leakBoss, r.leakBoss + r.leakNormal),
    perBossLeak: r.bossLeaks ? +(r.leakBoss / r.bossLeaks).toFixed(1) : 0,
    normalPerGame: +(r.leakNormal / r.games).toFixed(1),
    normalLatePerGame: +(r.leakNormalLate / r.games).toFixed(1),
    gamesWithNormalLeakAfter40: pct(r.gamesNormalLeakLate, r.reached[41] ?? 0),
  },
  drawsPerGame: +(r.draws / r.games).toFixed(1),
  ancientDrawnGames: pct(r.ancientDrawGames, r.games),
  legend4DrawnGames: pct(r.legend4DrawGames, r.games),
  ancientAnyGames: pct(r.ancientAnyGames, r.games),
  legend4AnyGames: pct(r.legend4AnyGames, r.games),
  firstRound: Object.fromEntries(Object.entries(r.first).map(([k, v]) => [k, `${(v.sum / Math.max(1, v.n)).toFixed(1)} (${pct(v.n, r.teams)}% of teams)`])),
  ancientsPerTeamAtEnd: +(r.ancientsAtEnd / r.teams).toFixed(2),
  coinsAtRoundStart: Object.fromEntries([10, 20, 30, 40, 50, 59].map((x) => [x, r.coinsAt[x] ? `avg ${(r.coinsAt[x].sum / r.coinsAt[x].n).toFixed(1)}, >10: ${pct(r.coinsAt[x].over10, r.coinsAt[x].n)}%` : '-'])),
  incomePerTeam: Object.fromEntries([1, 10, 11, 20, 21, 30, 40, 50, 59].map((x) => [x, r.income[x] ? +(r.income[x].sum / Math.max(1, r.income[x].n)).toFixed(1) : 0])),
  maxTeamDamage: r.maxTeamDmg,
  byMainCategory: Object.fromEntries(Object.entries(r.byMainCat).sort().map(([k, v]) => [k, `${(v.sum / v.n).toFixed(1)} (${v.n})`])),
  // rounds reached by games where a general stood on the team's field vs the team-games where it did not
  generalOnField: Object.fromEntries(
    Object.entries(r.genOn)
      .filter(([, v]) => v.n >= 10)
      .map(([k, v]) => {
        const allSum = Object.values(r.reached).reduce((x, y) => x + y, 0) * 2; // team-games x rounds
        const off = (allSum - v.sum) / Math.max(1, r.teams - v.n);
        return [getDef(k).name, `${(v.sum / v.n - off).toFixed(1)} (on ${v.n})`];
      }),
  ),
  // 필드 DPS by round band: a general's damage / the seconds its copies stood on the field (each copy counts; placed late
  // does not look weaker); generals with under 10 field-minutes in a band are left out
  fieldDps: Object.fromEntries(
    BANDS.map(([a, b]) => {
      const rows = Object.entries(r.fdps?.[`${a}-${b}`] ?? {})
        .map(([k, [d, tk]]) => ({ k, sec: tk / TPS, dps: d / Math.max(1, tk / TPS) }))
        .filter((x) => x.sec >= 600)
        .sort((x, y) => y.dps - x.dps);
      return [`${a}-${b}`, rows.map((x, i) => `${i + 1}. ${getDef(x.k).name} (${getDef(x.k).tier}) ${fmtDmg(x.dps)}/s · ${Math.round(x.sec / 60)}m`)];
    }),
  ),
  refundsPerGame: `${(r.refunds / r.games).toFixed(2)} (${(r.refundCoins / r.games).toFixed(1)} coins)`,
  generals: Object.fromEntries(
    Object.entries(byTier).map(([t, list]) => {
      const avg = list.reduce((x, g) => x + g.share, 0) / list.length;
      return [t, { avg: +avg.toFixed(2), list: list.sort((x, y) => y.share - x.share).map((g) => `${g.name} ${g.share} (${((g.share / avg - 1) * 100).toFixed(0)}%)`) }];
    }),
  ),
};
console.log(JSON.stringify(report, null, 1));
if (out) writeFileSync(out, JSON.stringify({ report, raw: r }, null, 1));
