// 신화 TEAM value (2026-11-21; replaces mythic-report's own-damage ratio). One baseline: the total damage of a real field.
// Per seed and round r: a modelled player's field at round r - 1 (field(): the gold a game yields by then, the real
// draw and merge odds; every ancient padlocked so nothing merges mid-test). Then the same
// field with one cell changed, rounds r-1 .. r+1 played with the enemies' HP x m (m per seed: the plain field clears
// about `target` of it - pressure where differences show, no saturation):
//   E    the cell left empty           Ai   ancient i in it (all 12)          M    mythic X in it
//   C4   4 copies of ancient X (the cell + the 3 weakest others)   MR   mythic X + those 3 cells refilled with what
//        this game's field holds (3 units drawn from its own non-ancient generals: a realistic refill by that round)
//   value x     (M - E) / mean_i(Ai - E)        - the mythic against one AVERAGE ancient, team damage (buffs, debuffs,
//                                                 realm, roadblocks all count)
//   merge gain  MR / C4 - 1                     - merging the 4 copies, the 3 freed cells refilled realistically
//   castle      leaks with M vs with the average ancient (mean of the Ai)
//   boss        the round boss's kill time at REAL HP (m = 1), M vs the Ai's mean ("-" = not killed)
// 관우's stacking (오관참육장): fresh (level 0) and after 20 rounds on the field (level 3 = max) - both reported.
//   npx tsx scripts/mythic-team.ts [--r 50,80,110] [--seeds 10] [--only guanyu,gwanggaeto] [--target 0.5]
import { BALANCE, GENERALS } from '../config/balance';
import { MYTH, MYTH_IDS, MYTH_ONLY } from '../config/mythic';
import { canStandOn, cellNextToRoad, createSim, geoOf, getDef, rollDrawDef, rollMergeDef, step, TPS, upgradeCost, type Command, type Enemy, type SimState, type Unit } from '../src/sim';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const mean = (x: number[]) => x.reduce((p, c) => p + c, 0) / Math.max(1, x.length);
const NAME = Object.fromEntries([...GENERALS.ancient, ...MYTH_ONLY].map((g) => [g.id, g.name])); // (세종대왕: mythic only - not one of the average ancients, no merge)
const ANC_IDS = GENERALS.ancient.map((g) => g.id);
const clone = <T>(x: T): T => structuredClone(x);

const FIELDS = new Map<string, SimState>();
// the gold a game yields by round r when everything is killed (measured: 21 ancients, everything killed), interpolated
const GOLD: [number, number][] = [[10, 193], [20, 317], [30, 499], [50, 1079], [80, 2427], [110, 3779]];
const goldAt = (r: number) => {
  for (let i = 1; i < GOLD.length; i++) if (r <= GOLD[i][0]) return GOLD[i - 1][1] + ((GOLD[i][1] - GOLD[i - 1][1]) * (r - GOLD[i - 1][0])) / (GOLD[i][0] - GOLD[i - 1][0]);
  return GOLD[GOLD.length - 1][1];
};
/** A modelled player's field at round r: 75% of the gold on draws (the real draw odds), merged greedily 3 of a grade
 *  at a time while there are more units than cells (the lowest grade first; the real merge odds; at most 3 copies of an
 *  ancient: no mythic) - a full field; 25% on upgrades
 *  (always the cheapest next level). Melee next to the road. */
function field(seed: number, r: number): SimState {
  const k = `${seed}:${r}`;
  if (!FIELDS.has(k)) {
    const s = createSim(seed, 'solo');
    s.round = r - 2;
    s.nextWave = [];
    const rng = { rng: (seed * 2654435761) >>> 0 || 1 };
    const gold = goldAt(r - 1);
    const draws = Math.floor((gold * 0.75) / BALANCE.draw.cost);
    const units: string[] = [];
    for (let i = 0; i < draws; i++) units.push(rollDrawDef(rng));
    const cells = geoOf(s).cellCount;
    for (let guard = 0; guard < 10000; guard++) {
      if (units.length <= cells) break; // (a full field is kept: merges make room, the lowest grade first)
      const byT = [0, 1, 2, 3, 4].map((t) => units.filter((d) => getDef(d).tier === t));
      const t = byT.findIndex((g) => g.length >= 3);
      if (t < 0) break;
      const three = byT[t].slice(0, 3);
      for (const d of three) units.splice(units.indexOf(d), 1);
      let out = rollMergeDef(rng, getDef(three[0]));
      for (let j = 0; getDef(out).tier === 5 && units.filter((d) => d === out).length >= 3 && j < 20; j++) out = rollMergeDef(rng, getDef(three[0]));
      units.push(out);
    }
    const geo = geoOf(s);
    const keep = units.sort((x, y) => getDef(y).tier - getDef(x).tier).slice(0, geo.cellCount);
    const road = [...Array(geo.cellCount).keys()].filter((c) => cellNextToRoad(geo, c));
    const rest = [...Array(geo.cellCount).keys()].filter((c) => !cellNextToRoad(geo, c));
    const melee = (d: string) => BALANCE.units.byCategory[getDef(d).category].melee;
    for (const d of [...keep.filter(melee), ...keep.filter((d) => !melee(d))]) {
      const free = melee(d) ? (road.length ? road : rest) : rest.length ? rest : road;
      const cell = free.shift();
      if (cell === undefined) continue;
      s.units.push({ id: s.nextId++, team: 0, def: d, cell, slot: -1, cooldown: 0, born: s.round, keep: getDef(d).tier === 5 ? true : undefined });
    }
    let budget = gold * 0.25;
    for (let guard = 0; guard < 500; guard++) {
      const g = [0, 1, 2].filter((x) => s.teams[0].upgrades[x] < BALANCE.upgrades.maxLevel).sort((x, y) => upgradeCost(s, 0, x) - upgradeCost(s, 0, y))[0];
      if (g === undefined || upgradeCost(s, 0, g) > budget) break;
      budget -= upgradeCost(s, 0, g);
      s.teams[0].upgrades[g]++;
    }
    FIELDS.set(k, s);
  }
  return clone(FIELDS.get(k)!);
}

/** Free a cell the general can stand on (the weakest unit on one of them goes) and return it. */
function freeCell(s: SimState, defKey: string, avoid: number[] = []): number {
  const geo = geoOf(s);
  const def = getDef(defKey);
  const fits = [...Array(geo.cellCount).keys()].filter((c) => canStandOn(def, c, geo) && !avoid.includes(c));
  const empty = fits.find((c) => !s.units.some((u) => u.team === 0 && u.cell === c));
  if (empty !== undefined) return empty;
  const w = s.units.filter((u) => u.team === 0 && fits.includes(u.cell) && getDef(u.def).tier < 5).sort((x, y) => getDef(x.def).tier - getDef(y.def).tier || x.id - y.id)[0];
  s.units = s.units.filter((u) => u !== w);
  return w.cell;
}

type Cfg = { kind: 'E' } | { kind: 'A'; id: string } | { kind: 'M'; id: string; lvl?: number } | { kind: 'C4'; id: string } | { kind: 'MR'; id: string; lvl?: number };

function build(seed: number, r: number, cfg: Cfg): SimState {
  const s = field(seed, r);
  const add = (id: string, myth: boolean, lvl = 0, avoid: number[] = []): number => {
    const key = getDef(`g:${NAME[id]}`).key;
    const cell = freeCell(s, key, avoid);
    const u: Unit = { id: s.nextId++, team: 0, def: key, cell, slot: -1, cooldown: 0, born: s.round, keep: true };
    if (myth) ((u.myth = 1), (u.keep = undefined));
    if (myth && id === 'guanyu') u.mLvl = lvl;
    s.units.push(u);
    return cell;
  };
  if (cfg.kind === 'E') {
    const key = getDef(`g:${NAME.guanyu}`).key; // (the cell a melee ancient would take, emptied)
    const c = freeCell(s, key);
    s.units = s.units.filter((u) => u.cell !== c);
  } else if (cfg.kind === 'A') add(cfg.id, false);
  else if (cfg.kind === 'M') add(cfg.id, true, cfg.lvl);
  else {
    const c0 = add(cfg.id, cfg.kind === 'MR', cfg.kind === 'MR' ? cfg.lvl : 0);
    const used = [c0];
    // the 3 more cells: the copies (C4), or what this field holds (MR: 3 of its own non-ancient generals, by the seed)
    const pool = s.units.filter((u) => u.team === 0 && u.cell >= 0 && getDef(u.def).tier < 5).map((u) => u.def);
    for (let i = 0; i < 3; i++) {
      if (cfg.kind === 'C4') used.push(add(cfg.id, false, 0, used));
      else {
        const def = pool[(seed * 7 + i * 13) % pool.length];
        const cell = freeCell(s, def, used);
        s.units.push({ id: s.nextId++, team: 0, def, cell, slot: -1, cooldown: 0, born: s.round });
        used.push(cell);
      }
    }
  }
  return s;
}

interface Run { dmg: number; leak: number; hp: number; boss: number | null }
function play(s: SimState, r: number, m: number): Run {
  const seen = new Set<number>();
  let dmg0 = -1, leak = 0, hp = 0, bossId = -1, bossAt = 0, boss: number | null = null;
  const max = s.tick + (BALANCE.rounds.prepSeconds + 6 * BALANCE.rounds.seconds) * TPS;
  while (s.tick < max && s.round <= Math.min(r + 1, 110) && s.phase !== 'won') {
    const cmds: Command[] = [];
    const ev = step(s, cmds);
    if (dmg0 < 0 && s.round >= r - 1) dmg0 = s.dmg.total[0];
    for (const e of s.enemies as Enemy[]) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      e.hp = Math.round(e.hp * m);
      e.maxHp = Math.round(e.maxHp * m);
      hp += e.maxHp;
      if (e.tier === 'boss' && s.round === r && bossId < 0) ((bossId = e.id), (bossAt = s.tick));
    }
    if (bossId >= 0 && boss === null && !s.enemies.some((e) => e.id === bossId)) boss = ev.some((e) => e.e === 'leak' && e.tier === 'boss') ? -1 : (s.tick - bossAt) / TPS;
    for (const e of ev) if (e.e === 'leak') leak += e.damage;
    s.castleHp = 1e9;
    if ((s.phase as string) === 'lost') s.phase = 'running';
  }
  return { dmg: s.dmg.total[0] - Math.max(0, dmg0), leak, hp, boss };
}

if (a.includes('--fields')) {
  for (const r of [50, 80, 110]) for (const seed of [1, 2, 3]) {
    const f = field(seed, r);
    const t = [0, 0, 0, 0, 0, 0];
    for (const u of f.units) t[getDef(u.def).tier]++;
    console.log(`r${r} seed ${seed}: tiers n/s/e/r/l/a ${t.join('/')} upgrades ${f.teams[0].upgrades.join(',')}`);
  }
  process.exit(0);
}
const rounds = arg('--r', '50,80,110').split(',').map(Number);
const seeds = Number(arg('--seeds', '10'));
const only = (arg('--only', '') || MYTH_IDS.join(',')).split(',');
const target = Number(arg('--target', '0.5'));
const out: Record<string, string[]> = {};
for (const r of rounds) {
  const rows: Record<string, { v: number[]; g: number[]; l: number[]; b: number[]; num: number[]; den: number[] }> = {};
  const bossA: number[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    // m: the plain field (its weakest melee cell taken by an average-ish ancient, 관우) clears `target`
    let lo = 0.3, hi = 60, m = 4;
    for (let i = 0; i < 8; i++) {
      m = Math.sqrt(lo * hi);
      const k = play(build(seed, r, { kind: 'A', id: 'guanyu' }), r, m);
      if (k.dmg / Math.max(1, k.hp) > target) lo = m;
      else hi = m;
    }
    const E = play(build(seed, r, { kind: 'E' }), r, m);
    const A = ANC_IDS.map((id) => play(build(seed, r, { kind: 'A', id }), r, m));
    const aVal = mean(A.map((q) => q.dmg)) - E.dmg;
    const aLeak = mean(A.map((q) => q.leak));
    const bA = ANC_IDS.slice(0, 4).map((id) => play(build(seed, r, { kind: 'A', id }), r, 1).boss); // (4 of them: time)
    const bAm = bA.every((x) => x !== null && x >= 0) ? mean(bA as number[]) : null;
    if (bAm !== null) bossA.push(bAm);
    const variants: [string, string, number | undefined][] = only.flatMap((id) => (id === 'guanyu' ? [[id, 'guanyu (fresh)', 0], [id, 'guanyu (20 rounds)', MYTH.guanyu.levels]] : [[id, id, undefined]]) as [string, string, number | undefined][]);
    for (const [id, label, lvl] of variants) {
      const M = play(build(seed, r, { kind: 'M', id, lvl }), r, m);
      const C4 = play(build(seed, r, { kind: 'C4', id }), r, m);
      const MR = play(build(seed, r, { kind: 'MR', id, lvl }), r, m);
      const bM = play(build(seed, r, { kind: 'M', id, lvl }), r, 1).boss;
      const row = (rows[label] ??= { v: [], g: [], l: [], b: [], num: [], den: [] });
      row.v.push((M.dmg - E.dmg) / Math.max(1, aVal));
      row.num.push(M.dmg - E.dmg);
      row.den.push(aVal);
      row.g.push(MR.dmg / Math.max(1, C4.dmg) - 1);
      row.l.push(aLeak > 0 ? M.leak / aLeak - 1 : 0);
      if (bM !== null && bM >= 0 && bAm !== null) row.b.push(bM / bAm - 1);
    }
    process.stderr.write(`r${r} seed ${seed} done (m ${m.toFixed(2)})\n`);
  }
  for (const [label, v] of Object.entries(rows)) {
    const sp = (x: number[], f = (n: number) => n.toFixed(2)) => `${f(mean(x))} (${f(Math.min(...x))}–${f(Math.max(...x))})`;
    // value: the ratio of the seeds' means (one seed whose average ancient adds little would blow a per-seed ratio up);
    // the spread over the seeds whose average ancient adds at least a quarter of the mean
    const dm = mean(v.den);
    const ok = v.v.filter((_, i) => v.den[i] >= dm / 4);
    const val = mean(v.num) / Math.max(1, dm);
    (out[label] ??= []).push(`r${r}: value ${val.toFixed(2)} (${Math.min(...ok).toFixed(2)}–${Math.max(...ok).toFixed(2)}, ${ok.length} seeds) | merge ${sp(v.g, (n) => (n * 100).toFixed(0) + '%')} | castle ${(mean(v.l) * 100).toFixed(0)}% | boss ${v.b.length ? (mean(v.b) * 100).toFixed(0) + '%' : '-'} (n ${v.b.length})`);
  }
  console.log(`round ${r}: boss with an average ancient ${bossA.length ? mean(bossA).toFixed(1) + 's' : 'not killed'} (${bossA.length}/${seeds} seeds)`);
}
for (const [label, lines] of Object.entries(out)) console.log(`${label}\n  ${lines.join('\n  ')}`);
