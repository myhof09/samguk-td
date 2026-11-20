// 일기토 balance (config/duel.ts): real 1인 bot games (smart bot, castle kept standing) give the fields of every round
// bracket (21-30 .. 101-109); duels are fought from those fields with the real sim.
//   npx tsx scripts/duel-bal.ts dps [games]          -> each bracket's mean general duel DPS (DUEL.avgDps) and avgHp
//   npx tsx scripts/duel-bal.ts win [games] [trials] -> win rate / win time per bracket x size x kind, for random,
//                                                      good and bad picks (targets 65 / 88 / 30 %, ~12 s)
// The fields are cached in .duel-fields.json (delete it after a sim change that moves the bot's play).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { BALANCE, type Category } from '../config/balance';
import { championsOf, DUEL, duelBracket, type DuelKind } from '../config/duel';
import { clockOf, counterMultiplier, createSim, DUEL_CELLS, fieldGenerals, forceDuel, isFrontCell, smartBotCommand, step, unitDef, type Command, type SimState } from '../src/sim';
import { keyed, pickWeighted, rand } from '../src/sim/rng';
import { DUEL_ITEM, itemsOfGrade } from '../config/items';

const mode = process.argv[2] ?? 'win';
const GAMES = Number(process.argv[3] ?? 6);
const TRIALS = Number(process.argv[4] ?? 6);
const CACHE = '.duel-fields.json';
const TPS = BALANCE.ticksPerSecond;
const ROUNDS = [23, 27, 33, 37, 43, 47, 53, 57, 63, 67, 73, 77, 83, 87, 93, 97, 103, 107];
const KINDS: DuelKind[] = ['swarm', 'champ', 'mix'];
const ONLY = process.env.CELLS ? process.env.CELLS.split(',') : null;

/** Field snapshots (the whole sim) at the start of ROUNDS, from GAMES bot games. */
function fields(): SimState[] {
  if (existsSync(CACHE)) {
    const c = JSON.parse(readFileSync(CACHE, 'utf8')) as { games: number; list: SimState[] };
    if (c.games >= GAMES) return c.list;
  }
  const list: SimState[] = [];
  for (let g = 0; g < GAMES; g++) {
    const s = createSim(900_001 + g * 7919, 'solo');
    delete s.duelSeed; // (no duels while the fields grow)
    let next = 0;
    while (s.round < 110 && s.phase !== 'won' && next < ROUNDS.length) {
      const cmds: Command[] = [];
      if (s.tick % 5 === 0) {
        const c = smartBotCommand(s, 0, 1);
        if (c) cmds.push(c);
      }
      step(s, cmds);
      if (s.phase === 'lost') ((s.phase = 'running'), (s.castleHp = BALANCE.castle.hp));
      if (s.round === ROUNDS[next] && s.roundTick === TPS * 5) {
        list.push(JSON.parse(JSON.stringify(s)));
        next++;
      }
    }
    console.error(`game ${g + 1}/${GAMES}: ${list.length} fields`);
  }
  writeFileSync(CACHE, JSON.stringify({ games: GAMES, list }));
  return list;
}

type Policy = 'random' | 'good' | 'bad';
const clone = (s: SimState): SimState => JSON.parse(JSON.stringify(s));

/** One duel from a field: picks by the policy, placement (good: melee front / ranged back; bad: the other way). */
function duel(field: SimState, n: number, kind: DuelKind, policy: Policy, seed: number, dps?: Map<string, number>): { won: boolean; sec: number; n: number } | null {
  const s = clone(field);
  // items as a real game would have them by this round: a won duel's prize, ~0.62 x 1% per normal round from 21
  const IR = keyed(seed, 'items');
  const before = Math.max(0, s.round - DUEL.from - Math.floor((s.round - DUEL.from) / 10));
  if (rand(IR) < Math.min(0.9, 0.0062 * before)) {
    const gs = fieldGenerals(s);
    const list = itemsOfGrade(pickWeighted(IR, DUEL_ITEM.odds));
    if (gs.length) gs[Math.floor(rand(IR) * gs.length)].item = list[Math.floor(rand(IR) * list.length)].id;
  }
  const champs = championsOf(s.faction);
  const d = forceDuel(s, n, kind, champs[seed % champs.length].id, seed);
  if (d.n < n) return null;
  // a category's counter against the whole enemy side (weighted by HP: several champions can differ)
  const hpAll = d.sub.enemies.reduce((a, e) => a + e.hp, 0) || 1;
  const vsFoes = (c: Category) => d.sub.enemies.reduce((a, e) => a + counterMultiplier(c, e.category) * e.hp, 0) / hpAll;
  const R = keyed(seed, 'picks');
  const gens = fieldGenerals(s);
  const score = (u: (typeof gens)[number]) => {
    const def = unitDef(u);
    const aoe = kind === 'swarm' && (def.category === 'strategist' || def.category === 'spear') ? 1.3 : 1;
    return (dps?.get(def.key) ?? 1) * vsFoes(def.category) * aoe;
  };
  // random: any N; good: the best by duel DPS x counter (x AoE against a swarm); bad: the worst counters (a random order
  // among equals), placed at random
  const shuffled = gens.map((u) => [rand(R), u] as const).sort((a, b) => a[0] - b[0]).map(([, u]) => u);
  const cm = (u: (typeof gens)[number]) => vsFoes(unitDef(u).category);
  const picks =
    policy === 'random' ? shuffled.slice(0, n) : policy === 'good' ? [...gens].sort((a, b) => score(b) - score(a) || a.id - b.id).slice(0, n) : [...shuffled].sort((a, b) => cm(a) - cm(b)).slice(0, n);
  const cells = DUEL_CELLS.map((_, i) => i);
  const front = cells.filter((i) => isFrontCell(i));
  const back = cells.filter((i) => !isFrontCell(i));
  const used = new Set<number>();
  const take = (list: number[]) => {
    const c = list.find((i) => !used.has(i)) ?? cells.find((i) => !used.has(i))!;
    used.add(c);
    return c;
  };
  const cmds: Command[] = [];
  for (const u of picks) {
    const melee = DUEL.melee[unitDef(u).category as Category];
    let cell: number;
    if (policy !== 'good') {
      const free = cells.filter((i) => !used.has(i));
      cell = free[Math.floor(rand(R) * free.length)];
      used.add(cell);
    } else cell = take(melee === (policy === 'good') ? front : back);
    cmds.push({ t: 'duelPlace', seat: 1, unit: u.id, cell });
  }
  cmds.push({ t: 'duelStart', seat: 1 });
  step(s, cmds);
  let fightFrom = -1;
  while (s.duel) {
    if (s.duel.phase === 'fight' && fightFrom < 0) fightFrom = clockOf(s);
    if (s.duel.phase === 'exit') break;
    step(s, []);
  }
  const won = !!s.duel?.won;
  return { won, sec: (clockOf(s) - fightFrom) / TPS, n: d.n };
}

/** Each field general's duel DPS: alone against a target that never hits back (10 s). */
function generalDps(field: SimState): Map<string, number> {
  const out = new Map<string, number>();
  for (const u of fieldGenerals(field)) {
    const s = clone(field);
    const save = { ...DUEL.k.atk };
    (DUEL.k.atk as Record<DuelKind, number>).champ = 0;
    const d = forceDuel(s, 1, 'champ', championsOf(s.faction)[0].id, 1);
    Object.assign(DUEL.k.atk, save);
    for (const e of d.sub.enemies) ((e.hp = 1e15), (e.maxHp = 1e15));
    for (const f of d.foes) ((f.dps = 0), (f.hit = 0));
    step(s, [{ t: 'duelPlace', seat: 1, unit: u.id, cell: DUEL_CELLS.findIndex((_, i) => isFrontCell(i)) }, { t: 'duelStart', seat: 1 }]);
    let n = 0;
    while (s.duel && s.duel.phase !== 'fight') step(s, []);
    while (s.duel && s.duel.phase === 'fight' && n++ < 10 * TPS) step(s, []);
    const dealt = s.duel ? s.duel.sub.dmg.total[0] : 0;
    out.set(unitDef(u).key, dealt / 10);
  }
  return out;
}

const list = fields();
console.error(`${list.length} fields`);
const byB = new Map<number, SimState[]>();
for (const f of list) byB.set(duelBracket(f.round), [...(byB.get(duelBracket(f.round)) ?? []), f]);

if (mode === 'dps') {
  const avg: number[] = [];
  const hp: number[] = [];
  for (let b = 0; b < 9; b++) {
    const all: number[] = [];
    for (const f of byB.get(b) ?? []) {
      all.push(...generalDps(f).values());
      for (const u of fieldGenerals(f)) hp.push(DUEL.hp[unitDef(u).tier]);
    }
    all.sort((a, b2) => a - b2);
    avg.push(Math.round(all.reduce((a, v) => a + v, 0) / Math.max(1, all.length)));
    console.log(`bracket ${21 + b * 10}: ${all.length} generals, mean ${avg[b]}, median ${Math.round(all[all.length >> 1] ?? 0)}`);
  }
  console.log(`avgDps: [${avg.join(', ')}]`);
  console.log(`avgHp: ${Math.round(hp.reduce((a, v) => a + v, 0) / hp.length)}`);
} else if (mode === 'tune') {
  // random picks only: per kind and size, the enemy damage toward 65% wins and the HP toward 12 s wins
  const dpsCache = new Map<SimState, Map<string, number>>();
  const hpN = DUEL.hpN as Record<DuelKind, number[]>;
  const atkN = DUEL.atkN as Record<DuelKind, number[]>;
  const bK = DUEL.bK as number[];
  const cK = DUEL.counterK as Record<DuelKind, number[]>;
  for (let it = 0; it < Number(process.argv[5] ?? 4); it++) {
    const t0 = Date.now();
    const out: string[] = [];
    const bw: [number, number][] = [];
    for (const kind of KINDS)
      for (let n = 1; n <= 5; n++) {
        if (ONLY && !ONLY.includes(`${kind}:${n}`)) continue; // (CELLS=mix:1,...: only these cells)
        let w = 0, c = 0, t = 0;
        const perB: Record<number, [number, number]> = {};
        for (let b = 0; b < 9; b++)
          for (const f of byB.get(b) ?? []) {
            for (let k = 0; k < TRIALS; k++) {
              const r = duel(f, n, kind, 'random', 7 + k + n * 31 + b * 977 + it * 13, dpsCache.get(f));
              if (!r) continue;
              c++;
              (perB[b] ??= [0, 0])[1]++;
              if (r.won) ((w++), (t += r.sec), perB[b][0]++);
            }
          }
        for (const [b, o] of Object.entries(perB)) ((bw[+b] ??= [0, 0]), (bw[+b][0] += o[0]), (bw[+b][1] += o[1]));
        // bad matchups (the worst counters): their win rate moves the counters' strength toward 30%
        let bw2 = 0, bc = 0;
        for (let b = 0; b < 9; b++)
          for (const f of byB.get(b) ?? [])
            for (let k = 0; k < Math.max(2, TRIALS >> 1); k++) {
              const r = duel(f, n, kind, 'bad', 101 + k + n * 31 + b * 977 + it * 13, dpsCache.get(f));
              if (!r) continue;
              bc++;
              if (r.won) bw2++;
            }
        const bad = bw2 / Math.max(1, bc);
        const wr = w / Math.max(1, c);
        const sec = w ? t / w : 20;
        out.push(`${kind} ${n}v${n}: ${Math.round(wr * 100)}% ${sec.toFixed(1)}s bad ${Math.round(bad * 100)}% (${c}) hp ${hpN[kind][n - 1].toFixed(2)} atk ${atkN[kind][n - 1].toFixed(2)} ck ${cK[kind][n - 1].toFixed(2)}`);
        cK[kind][n - 1] = +Math.min(3, Math.max(0.3, cK[kind][n - 1] * Math.exp(1.8 * (bad - 0.3)))).toFixed(3);
        hpN[kind][n - 1] = +(hpN[kind][n - 1] * Math.min(1.4, Math.max(0.7, 12 / sec)) ** 0.8).toFixed(3);
        atkN[kind][n - 1] = +(atkN[kind][n - 1] * Math.exp(1.6 * (wr - 0.66))).toFixed(3);
      }
    const bline = bw.map((o, b) => `${21 + b * 10}: ${Math.round((100 * o[0]) / o[1])}%`).join(' ');
    if (!ONLY) bw.forEach((o, b) => (bK[b] = +(bK[b] * Math.exp(1.2 * (o[0] / o[1] - 0.66))).toFixed(3)));
    console.log(`iteration ${it + 1} (${((Date.now() - t0) / 1000).toFixed(0)} s)  brackets ${bline}`);
    console.log(`bK: ${JSON.stringify(bK)}`);
    for (const line of out) console.log(line);
    console.log(`hpN: ${JSON.stringify(hpN)}`);
    console.log(`atkN: ${JSON.stringify(atkN)}`);
    console.log(`counterK: ${JSON.stringify(cK)}`);
  }
} else {
  const dpsCache = new Map<SimState, Map<string, number>>();
  const rows: string[] = [];
  const tot: Record<string, { w: number; n: number; t: number; tw: number }> = {};
  const add = (k: string, r: { won: boolean; sec: number }) => {
    const o = (tot[k] ??= { w: 0, n: 0, t: 0, tw: 0 });
    o.n++;
    if (r.won) ((o.w++), (o.t += r.sec), o.tw++);
  };
  const t0 = Date.now();
  for (let b = 0; b < 9; b++)
    for (const f of byB.get(b) ?? []) {
      const dps = dpsCache.get(f) ?? generalDps(f);
      dpsCache.set(f, dps);
      for (let n = 1; n <= 5; n++)
        for (const kind of KINDS)
          for (const policy of ['random', 'good', 'bad'] as Policy[])
            for (let t = 0; t < (policy === 'random' ? TRIALS : 2); t++) {
              const r = duel(f, n, kind, policy, 1 + t + n * 31 + b * 977, dps);
              if (!r) continue;
              add(`${policy}|${kind}|${n}`, r);
              add(`${policy}|${kind}|b${b}`, r);
              add(`${policy}|all`, r);
            }
    }
  const pct = (k: string) => (tot[k] ? `${Math.round((100 * tot[k].w) / tot[k].n)}%` : '-');
  const sec = (k: string) => (tot[k]?.tw ? (tot[k].t / tot[k].tw).toFixed(1) : '-');
  for (const kind of KINDS) {
    rows.push(`${kind.padEnd(6)} size  ${[1, 2, 3, 4, 5].map((n) => `${n}v${n}: ${pct(`random|${kind}|${n}`)}/${pct(`good|${kind}|${n}`)}/${pct(`bad|${kind}|${n}`)} ${sec(`random|${kind}|${n}`)}s`).join('  ')}`);
    rows.push(`${kind.padEnd(6)} brkt  ${Array.from({ length: 9 }, (_, b) => `${21 + b * 10}: ${pct(`random|${kind}|b${b}`)}`).join(' ')}`);
  }
  rows.push(`all: random ${pct('random|all')} (${sec('random|all')}s) good ${pct('good|all')} bad ${pct('bad|all')}   [${((Date.now() - t0) / 1000).toFixed(0)} s]`);
  console.log(rows.join('\n'));
}
