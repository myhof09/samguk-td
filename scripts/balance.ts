// Balance harness: headless 4-player games (two seats per team), current rules and numbers, no rendering.
// One process runs a seed range and prints raw counts as JSON (scripts/balance-par.ts runs many in parallel and
// prints the report).
//   npx tsx scripts/balance.ts --games 100 --seed0 0 [--bot smart|naive] [--only sword]

import { CATEGORIES, type Category } from '../config/balance';
import { botCommand, createSim, unitAttack, getDef, GENERALS_BY_TIER, SMART, smartBotCommand, soldierKey, step, type Command, type Seat, type SimState, type TeamId } from '../src/sim';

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
  byMainCat: Record<string, { sum: number; n: number }>; // teams by main damage category: rounds reached
  genOn: Record<string, { sum: number; n: number }>; // generals ever placed on a team's field: that game's rounds reached
  refunds: number; // refund commands that went through (sum over games)
  refundCoins: number;
  reached: Record<number, number>; // games that reached a round
  leakAt: Record<number, number>; // castle damage taken in a round (sum over games)
  castleAt: Record<number, number>; // castle HP at the start of a round (sum over games that reached it)
  bossKillAt: Record<number, number>; // bosses killed, by boss round
  bossLeakAt: Record<number, number>; // bosses that reached the castle, by boss round
  mergesBy20: number; // merges (each set of 3) by both teams in rounds 1-20 (sum over games)
  powerAt20: number; // field attack (tier base x upgrades) per team at the start of round 20 (sum over teams there)
  teamsAt20: number;
  fdps: Record<string, Record<string, [number, number]>>; // 필드 DPS by round band ('1-30' / '31-60' / '61-100'): general -> [damage, field ticks]
}

export const BANDS = [[1, 30], [31, 60], [61, 100]] as const;
const bandOf = (round: number) => BANDS.find(([a, b]) => round >= a && round <= b) ?? BANDS[0];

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
    byMainCat: {},
    genOn: {},
    refunds: 0,
    refundCoins: 0,
    reached: {},
    leakAt: {},
    castleAt: {},
    bossKillAt: {},
    bossLeakAt: {},
    fdps: {},
    mergesBy20: 0,
    powerAt20: 0,
    teamsAt20: 0,
  };
}

/** immortal: the castle never falls (progression / economy over full 60-round games). */
export interface Extra {
  convert?: Category; // test-only: every unit of both teams becomes this category ("pick a category first")
  give?: { def: string; round: number }; // test-only: each team gets this general in its barracks at that round
}

export function playGame(seed: number, raw: Raw, bot: 'smart' | 'naive', only?: Category, immortal = false, extra: Extra = {}) {
  const s: SimState = createSim(seed);
  const seats: [TeamId, Seat][] = [
    [0, 1],
    [1, 2],
  ];
  const first: Record<number, number>[] = [{}, {}];
  let drawnAnc = 0;
  let drawnLeg = 0;
  let anyAnc = 0;
  let anyLeg = 0;
  let lastLeak = '';
  let normalLate = false;
  const placed: Set<string>[] = [new Set(), new Set()]; // generals that stood on the field
  // 필드 DPS: each band's damage and field ticks per general (the counters at the band's start subtracted)
  let mark = structuredClone({ dmg: s.dmg.byDef, field: s.dmg.field ?? [] });
  const flush = (round: number) => {
    const [a, b] = bandOf(round);
    const band = (raw.fdps[`${a}-${b}`] ??= {});
    for (const t of [0, 1] as const)
      for (const def of new Set([...Object.keys(s.dmg.byDef[t]), ...Object.keys(s.dmg.field?.[t] ?? {})])) {
        if (!def.startsWith('g:')) continue;
        const v = (band[def] ??= [0, 0]);
        v[0] += (s.dmg.byDef[t][def] ?? 0) - (mark.dmg[t]?.[def] ?? 0);
        v[1] += (s.dmg.field?.[t]?.[def] ?? 0) - (mark.field[t]?.[def] ?? 0);
      }
    mark = structuredClone({ dmg: s.dmg.byDef, field: s.dmg.field ?? [] });
  };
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
    if (extra.convert) {
      for (const u of s.units) {
        const d = getDef(u.def);
        if (d.category === extra.convert) continue;
        if (d.tier < 3) u.def = soldierKey(extra.convert, d.tier);
        else {
          const pool = GENERALS_BY_TIER[d.tier].filter((g) => g.category === extra.convert);
          if (pool.length) u.def = pool[u.id % pool.length].key;
        }
      }
    }
    if (extra.give && s.round === extra.give.round && s.roundTick === 1) {
      for (const t of [0, 1] as const) {
        const used = new Set(s.units.filter((u) => u.team === t && u.slot >= 0).map((u) => u.slot));
        const slot = [...Array(9).keys()].find((i) => !used.has(i));
        if (slot !== undefined) s.units.push({ id: s.nextId++, team: t, def: extra.give.def, cell: -1, slot, cooldown: 0, born: s.round, keep: true }); // locked: a player keeps a general they want
      }
    }
    if (s.tick % 20 === 0) for (const u of s.units) if (u.cell >= 0 && u.def.startsWith('g:')) placed[u.team].add(u.def);
    if (immortal) {
      s.castleHp = 100_000;
      if ((s.phase as string) === 'lost') s.phase = 'running';
    }
    for (const e of evs) {
      if (e.e === 'leak') {
        raw.leakBySide[e.side] += e.damage;
        raw.leakAt[s.round] = (raw.leakAt[s.round] ?? 0) + e.damage;
        if (e.tier === 'boss') {
          { const b = Math.floor(s.round / 10) * 10; raw.bossLeakAt[b] = (raw.bossLeakAt[b] ?? 0) + 1; }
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
        if (e.e === 'kill' && e.tier === 'boss') { const b = Math.floor(s.round / 10) * 10; raw.bossKillAt[b] = (raw.bossKillAt[b] ?? 0) + 1; }
        const r = (raw.income[s.round] ??= { sum: 0, n: 0 });
        r.sum += e.coins;
      } else if (e.e === 'draw' || e.e === 'merge') {
        const tier = getDef(e.e === 'draw' ? e.def : e.to).tier;
        if (e.e === 'draw') {
          raw.draws++;
          if (tier === 5) drawnAnc++;
          if (tier === 4) drawnLeg++;
        }
        if (e.e === 'merge' && s.round <= 20) raw.mergesBy20++;
        if (tier === 5) anyAnc++;
        if (tier === 4) anyLeg++;
        for (const t of [3, 4, 5]) if (tier >= t && !first[e.team][t]) first[e.team][t] = Math.max(1, s.round);
      } else if (e.e === 'round') {
        if (e.round === 31 || e.round === 61) flush(e.round - 1);
        if (e.round === 20)
          for (const t of [0, 1] as const) {
            raw.teamsAt20++;
            for (const u of s.units) if (u.team === t && u.cell >= 0) raw.powerAt20 += unitAttack(s, u, getDef(u.def));
          }
        raw.castleAt[e.round] = (raw.castleAt[e.round] ?? 0) + s.castleHp;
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
  flush(s.round);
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
    const cat: Record<string, number> = {};
    for (const [def, d] of Object.entries(s.dmg.byDef[t])) cat[getDef(def).category] = (cat[getDef(def).category] ?? 0) + d;
    const main = Object.entries(cat).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (main) {
      const m = (raw.byMainCat[main] ??= { sum: 0, n: 0 });
      m.sum += s.round;
      m.n++;
    }
    for (const g of placed[t]) {
      const v = (raw.genOn[g] ??= { sum: 0, n: 0 });
      v.sum += s.round;
      v.n++;
    }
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
  for (const k of ['mergesBy20', 'powerAt20', 'teamsAt20', 'games', 'clears', 'leakBoss', 'leakNormal', 'leakNormalLate', 'gamesNormalLeakLate', 'bossLeaks', 'draws', 'ancientDrawGames', 'legend4DrawGames', 'ancientAnyGames', 'legend4AnyGames', 'teams', 'ancientsAtEnd', 'refunds', 'refundCoins'] as const)
    a[k] += b[k];
  add(a.lostAt, b.lostAt);
  add(a.lossBy, b.lossBy);
  add(a.reached, b.reached);
  add(a.leakAt, b.leakAt);
  add(a.castleAt, b.castleAt);
  add(a.bossKillAt, b.bossKillAt);
  add(a.bossLeakAt, b.bossLeakAt);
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
  for (const [band, gens] of Object.entries(b.fdps ?? {}))
    for (const [g, [d, tk]] of Object.entries(gens)) {
      const x = ((a.fdps[band] ??= {})[g] ??= [0, 0]);
      x[0] += d;
      x[1] += tk;
    }
  for (const key of ['byMainCat', 'genOn'] as const)
    for (const [k, v] of Object.entries(b[key])) {
      const x = (a[key][k] ??= { sum: 0, n: 0 });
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
  const convert = arg('convert', '') as Category | '';
  const give = arg('give', '');
  for (const kv of arg('smart', '').split(',').filter(Boolean)) {
    const [k, v] = kv.split('=');
    (SMART as Record<string, number>)[k] = Number(v);
  }
  if (only && !CATEGORIES.includes(only)) throw new Error(`--only: ${only}`);
  const raw = emptyRaw();
  for (let g = 0; g < games; g++) playGame(100_003 + (seed0 + g) * 7919, raw, bot, only || undefined, immortal, { convert: convert || undefined, give: give ? { def: give.split('@')[0], round: Number(give.split('@')[1]) } : undefined });
  process.stdout.write(JSON.stringify(raw));
}
