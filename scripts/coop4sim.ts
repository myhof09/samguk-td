// 4-player map with smart bots (one per zone), no rendering: clear rate, rounds reached, where games are lost.
//   npx tsx scripts/coop4sim.ts --games 100 [--procs 10] [--smart synergyAware=1]
// (a worker: --worker --seed0 N --games n prints raw JSON)

import { spawn } from 'node:child_process';
import { BALANCE } from '../config/balance';
import { BOSS_NAME } from '../config/bosses';
import { createSim, isBossRound, SMART, smartBotCommand, step, type Command, type Seat, type TeamId } from '../src/sim';

interface Raw {
  games: number;
  clears: number;
  rounds: number;
  reached: Record<number, number>;
  lostAt: Record<number, number>;
  lossBy: Record<string, number>;
  bossKill: Record<number, number>; // games that got past a boss round
  events: Record<string, number>; // games where an event switched on (any team)
  deposits: number; // coins put in the 공동 창고 (sum)
  ms: number;
}

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.indexOf(`--${k}`) >= 0 ? a[a.indexOf(`--${k}`) + 1] : d);
for (const kv of arg('smart', '').split(',').filter(Boolean)) {
  const [k, v] = kv.split('=');
  (SMART as Record<string, number>)[k] = Number(v);
}

function play(n: number, seed0: number): Raw {
  const raw: Raw = { games: 0, clears: 0, rounds: 0, reached: {}, lostAt: {}, lossBy: {}, bossKill: {}, events: {}, deposits: 0, ms: 0 };
  const t0 = Date.now();
  for (let g = 0; g < n; g++) {
    const s = createSim(400_009 + (seed0 + g) * 7919, 4);
    const seen = new Set<string>();
    while (s.phase !== 'lost' && s.phase !== 'won') {
      const cmds: Command[] = [];
      if (s.tick % 5 === 0)
        for (const team of [0, 1, 2, 3] as TeamId[]) {
          const c = smartBotCommand(s, team, (team + 1) as Seat);
          if (c) cmds.push(c);
        }
      for (const e of step(s, cmds)) if (e.e === 'oath' || e.e === 'guard' || e.e === 'tiger' || e.e === 'five') seen.add(e.e);
    }
    raw.games++;
    if (s.phase === 'won' || s.cleared) raw.clears++;
    raw.rounds += s.round;
    for (let r = 1; r <= s.round; r++) raw.reached[r] = (raw.reached[r] ?? 0) + 1;
    if (s.phase === 'lost') {
      raw.lostAt[s.round] = (raw.lostAt[s.round] ?? 0) + 1;
      const why = isBossRound(s.round) ? `boss${s.round} ${BOSS_NAME[s.round] ?? ''}` : 'normal';
      raw.lossBy[why] = (raw.lossBy[why] ?? 0) + 1;
    }
    for (let r = 10; r < s.round; r += 10) raw.bossKill[r] = (raw.bossKill[r] ?? 0) + 1; // got past that boss round
    for (const k of seen) raw.events[k] = (raw.events[k] ?? 0) + 1;
    raw.deposits += s.storage ? s.storage.put.reduce((x, y) => x + y, 0) : 0;
  }
  raw.ms = Date.now() - t0;
  return raw;
}

function merge(xs: Raw[]): Raw {
  const out = play(0, 0);
  const add = (t: Record<string | number, number>, f: Record<string | number, number>) => {
    for (const [k, v] of Object.entries(f)) t[k] = (t[k] ?? 0) + v;
  };
  for (const r of xs) {
    out.games += r.games;
    out.clears += r.clears;
    out.rounds += r.rounds;
    out.deposits += r.deposits;
    out.ms = Math.max(out.ms, r.ms);
    for (const k of ['reached', 'lostAt', 'lossBy', 'bossKill', 'events'] as const) add(out[k], r[k]);
  }
  return out;
}

if (a.includes('--worker')) {
  process.stdout.write(JSON.stringify(play(Number(arg('games', '10')), Number(arg('seed0', '0')))));
} else {
  const games = Number(arg('games', '100'));
  const procs = Math.min(games, Number(arg('procs', '10')));
  const per = Math.ceil(games / procs);
  const runs = Array.from({ length: procs }, (_, i) => {
    const n = Math.min(per, games - i * per);
    if (n <= 0) return Promise.resolve(null);
    return new Promise<Raw>((res, rej) => {
      const p = spawn('npx', ['tsx', 'scripts/coop4sim.ts', '--worker', '--games', String(n), '--seed0', String(i * per), ...(arg('smart', '') ? ['--smart', arg('smart', '')] : [])], { shell: process.platform === 'win32' });
      let o = '';
      p.stdout.on('data', (d) => (o += d));
      p.on('close', (c) => (c === 0 ? res(JSON.parse(o)) : rej(new Error(`worker ${i} exit ${c}`))));
    });
  });
  const r = merge((await Promise.all(runs)).filter((x): x is Raw => !!x));
  const pct = (v: number) => `${((100 * v) / r.games).toFixed(1)}%`;
  const surv: Record<number, string> = {};
  for (const k of [10, 20, 30, 40, 50, 60, 70]) surv[k] = pct(r.reached[k] ?? 0);
  console.log(
    JSON.stringify(
      {
        map: '4-player',
        roundSeconds: BALANCE.coop4.roundSeconds,
        games: r.games,
        seconds: Math.round(r.ms / 1000),
        clearRate: pct(r.clears),
        avgRound: +(r.rounds / r.games).toFixed(1),
        best: Math.max(...Object.keys(r.reached).map(Number)),
        survival: surv,
        lostAtTop: Object.entries(r.lostAt).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => `${k}R ${pct(v)}`),
        lossBy: Object.fromEntries(Object.entries(r.lossBy).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, pct(v)])),
        passedBossRound: Object.fromEntries([10, 20, 30, 40, 50, 60].map((b) => [b, `${r.bossKill[b] ?? 0} of ${r.reached[b] ?? 0}`])),
        eventGames: Object.fromEntries(Object.entries(r.events).map(([k, v]) => [k, pct(v)])),
        storageDepositsPerGame: +(r.deposits / r.games).toFixed(1),
      },
      null,
      1,
    ),
  );
}
