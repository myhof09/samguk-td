// Balance harness: headless 4-player games (two seats per team), current rules and numbers, no rendering.
// One process runs a seed range and prints raw counts as JSON (scripts/balance-par.ts runs many in parallel and
// prints the report).
//   npx tsx scripts/balance.ts --games 100 --seed0 0 [--bot smart|naive] [--only sword]

import { CATEGORIES, type Category } from '../config/balance';
import { botCommand, createSim, getDef, SMART, smartBotCommand, step, type Command, type Seat, type SimState, type TeamId } from '../src/sim';

export interface Raw {
  games: number;
  clears: number;
  lostAt: Record<number, number>;
  lossBy: Record<string, number>; // 'boss10' .. 'boss60', 'normal'
  leakBoss: number; // castle damage from bosses (sum over games)
  leakNormal: number; // from everything else
  leakNormalLate: number; // normal enemies, rounds 41+
  gamesNormalLeakLate: number; // games with any normal leak in rounds 41+
  leakBySide: [number, number];
  bossLeaks: number; // boss leak events
  draws: number; // draws by all players (sum over games)
  ancientDrawGames: number; // games with 1+ ancient drawn (both teams)
  legend4DrawGames: number; // games with 4+ legends drawn
  ancientAnyGames: number; // 1+ ancient from draws or merges
  legend4AnyGames: number; // 4+ legends from draws or merges
  first: Record<'rare' | 'legend' | 'ancient', { sum: number; n: number }>; // per team (draw or merge)
  teams: number; // team-games (2 per game)
  ancientsAtEnd: number; // ancient units owned at the end (sum over team-games)
  coinsAt: Record<number, { sum: number; n: number; over10: number }>; // unspent coins at the start of rounds
  income: Record<number, { sum: number; n: number }>; // kill + bonus coins per team in a round
  gen: Record<string, { games: number; share: number }>; // generals on the field: share of team damage
  maxTeamDmg: number;
  refunds: number; // refund commands that went through (sum over games)
  refundCoins: number;
  reached: Record<number, number>; // games that reached a round
}

const NAMES = ['rare', 'legend', 'ancient'] as const;

export function emptyRaw(): Raw {
  return {
    games: 0,
    clears: 0,
    lostAt: {},
    lossBy: {},
    leakBoss: 0,
    leakNormal: 0,
    leakNormalLate: 0,
    gamesNormalLeakLate: 0,
    leakBySide: [0, 0],
    bossLeaks: 0,
    draws: 0,
    ancientDrawGames: 0,
    legend4DrawGames: 0,
    ancientAnyGames: 0,
    legend4AnyGames: 0,
    first: { rare: { sum: 0, n: 0 }, legend: { sum: 0, n: 0 }, ancient: { sum: 0, n: 0 } },
    teams: 0,
    ancientsAtEnd: 0,
    coinsAt: {},
    income: {},
    gen: {},
    maxTeamDmg: 0,
    refunds: 0,
    refundCoins: 0,
    reached: {},
  };
}

/** immortal: the castle never falls (progression / economy over full 60-round games). */
export function playGame(seed: number, raw: Raw, bot: 'smart' | 'naive', only?: Category, immortal = false) {
  const s: SimState = createSim(seed);
  const seats: [TeamId, Seat][] = [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
  ];
  const first: Record<number, number>[] = [{}, {}];
  let drawnAnc = 0;
  let drawnLeg = 0;
  let anyAnc = 0;
  let anyLeg = 0;
  let lastLeak = '';
  let normalLate = false;
  while (s.phase !== 'won' && s.phase !== 'lost') {
    const cmds: Command[] = [];
    // each seat acts every 5 ticks (offset so the two seats of a team alternate)
    for (const [i, [team, seat]] of seats.entries()) {
      if ((s.tick + i * 2) % 5 !== 0) continue;
      const c = bot === 'smart' ? smartBotCommand(s, team, seat, only) : botCommand(s, team, seat, only);
      if (c) cmds.push(c);
    }
    const before = [s.teams[0].coins, s.teams[1].coins]; // unspent coins before a round's allowance
    const evs = step(s, cmds);
    if (immortal) {
      s.castleHp = 100_000;
      if ((s.phase as string) === 'lost') s.phase = 'running';
    }
    for (const e of evs) {
      if (e.e === 'leak') {
        raw.leakBySide[e.side] += e.damage;
        if (e.tier === 'boss') {
          raw.leakBoss += e.damage;
          raw.bossLeaks++;
          lastLeak = `boss${Math.floor(s.round / 10) * 10}`;
        } else {
          raw.leakNormal += e.damage;
          if (s.round > 40) {
            raw.leakNormalLate += e.damage;
            normalLate = true;
          }
          lastLeak = 'normal';
        }
      } else if (e.e === 'refund') {
        raw.refunds++;
        raw.refundCoins += e.coins;
      } else if (e.e === 'kill' || e.e === 'bonus') {
        const r = (raw.income[s.round] ??= { sum: 0, n: 0 });
        r.sum += e.coins;
      } else if (e.e === 'draw' || e.e === 'merge') {
        const tier = getDef(e.e === 'draw' ? e.def : e.to).tier;
        if (e.e === 'draw') {
          raw.draws++;
          if (tier === 5) drawnAnc++;
          if (tier === 4) drawnLeg++;
        }
        if (tier === 5) anyAnc++;
        if (tier === 4) anyLeg++;
        for (const t of [3, 4, 5]) if (tier >= t && !first[e.team][t]) first[e.team][t] = Math.max(1, s.round);
      } else if (e.e === 'round') {
        for (const t of [0, 1] as const) {
          const c = (raw.coinsAt[e.round] ??= { sum: 0, n: 0, over10: 0 });
          c.sum += before[t];
          c.n++;
          if (before[t] > 10) c.over10++;
          const inc = (raw.income[e.round] ??= { sum: 0, n: 0 });
          inc.n++;
        }
      }
    }
  }
  raw.games++;
  for (let r = 1; r <= s.round; r++) raw.reached[r] = (raw.reached[r] ?? 0) + 1;
  if (s.phase === 'won') raw.clears++;
  else {
    raw.lostAt[s.round] = (raw.lostAt[s.round] ?? 0) + 1;
    raw.lossBy[lastLeak || 'normal'] = (raw.lossBy[lastLeak || 'normal'] ?? 0) + 1;
  }
  if (normalLate) raw.gamesNormalLeakLate++;
  if (drawnAnc >= 1) raw.ancientDrawGames++;
  if (drawnLeg >= 4) raw.legend4DrawGames++;
  if (anyAnc >= 1) raw.ancientAnyGames++;
  if (anyLeg >= 4) raw.legend4AnyGames++;
  for (const t of [0, 1] as const) {
    raw.teams++;
    for (const [k, name] of [[3, 'rare'], [4, 'legend'], [5, 'ancient']] as const) {
      if (first[t][k]) {
        raw.first[name].sum += first[t][k];
        raw.first[name].n++;
      }
    }
    raw.ancientsAtEnd += s.units.filter((u) => u.team === t && getDef(u.def).tier === 5).length;
    raw.maxTeamDmg = Math.max(raw.maxTeamDmg, s.dmg.total[t]);
    const total = s.dmg.total[t] || 1;
    for (const [def, d] of Object.entries(s.dmg.byDef[t])) {
      if (!def.startsWith('g:')) continue;
      const v = (raw.gen[def] ??= { games: 0, share: 0 });
      v.games++;
      v.share += d / total;
    }
  }
}

export function mergeRaw(a: Raw, b: Raw): Raw {
  const add = (x: Record<string, number>, y: Record<string, number>) => {
    for (const [k, v] of Object.entries(y)) x[k] = (x[k] ?? 0) + v;
  };
  for (const k of ['games', 'clears', 'leakBoss', 'leakNormal', 'leakNormalLate', 'gamesNormalLeakLate', 'bossLeaks', 'draws', 'ancientDrawGames', 'legend4DrawGames', 'ancientAnyGames', 'legend4AnyGames', 'teams', 'ancientsAtEnd', 'refunds', 'refundCoins'] as const)
    a[k] += b[k];
  add(a.lostAt, b.lostAt);
  add(a.lossBy, b.lossBy);
  add(a.reached, b.reached);
  a.leakBySide = [a.leakBySide[0] + b.leakBySide[0], a.leakBySide[1] + b.leakBySide[1]];
  for (const n of NAMES) {
    a.first[n].sum += b.first[n].sum;
    a.first[n].n += b.first[n].n;
  }
  for (const [r, v] of Object.entries(b.coinsAt)) {
    const x = (a.coinsAt[Number(r)] ??= { sum: 0, n: 0, over10: 0 });
    x.sum += v.sum;
    x.n += v.n;
    x.over10 += v.over10;
  }
  for (const [r, v] of Object.entries(b.income)) {
    const x = (a.income[Number(r)] ??= { sum: 0, n: 0 });
    x.sum += v.sum;
    x.n += v.n;
  }
  for (const [g, v] of Object.entries(b.gen)) {
    const x = (a.gen[g] ??= { games: 0, share: 0 });
    x.games += v.games;
    x.share += v.share;
  }
  a.maxTeamDmg = Math.max(a.maxTeamDmg, b.maxTeamDmg);
  return a;
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/balance.ts');
if (isMain) {
  const a = process.argv.slice(2);
  const arg = (k: string, d: string) => (a.indexOf(`--${k}`) >= 0 ? a[a.indexOf(`--${k}`) + 1] : d);
  const games = Number(arg('games', '20'));
  const seed0 = Number(arg('seed0', '0'));
  const bot = arg('bot', 'smart') as 'smart' | 'naive';
  const only = arg('only', '') as Category | '';
  const immortal = a.includes('--immortal');
  for (const kv of arg('smart', '').split(',').filter(Boolean)) {
    const [k, v] = kv.split('=');
    (SMART as Record<string, number>)[k] = Number(v);
  }
  if (only && !CATEGORIES.includes(only)) throw new Error(`--only: ${only}`);
  const raw = emptyRaw();
  for (let g = 0; g < games; g++) playGame(100_003 + (seed0 + g) * 7919, raw, bot, only || undefined, immortal);
  process.stdout.write(JSON.stringify(raw));
}
