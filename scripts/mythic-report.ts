// 신화 balance report (2026-11-21; read-only: changes no number). The real sim on the 1인 map with the real waves, the
// same field as scripts/mythic-bal.ts (melee next to the road, upgrades maxed, castle kept standing, the enemies' HP x m
// so that a 4-ancient field clears about `target` of it - the pressure where differences show; m per round).
// Per mythic X and round r (50 / 80 / 110, all boss rounds):
//   value x     (field with mythic X - all legends) / (mean over the 12 ancients of (field with that ancient - all
//               legends)): the mythic against one AVERAGE ancient (target ~3.5)
//   merge gain  team damage of mythic X + 3 refilled legends vs the 4 copies of X they came from (the faction / combo
//               counts the 3 copies gave are lost in it)
//   castle      castle damage (leaks) over the 3 rounds with the mythic vs the same field with a legend there
//   boss        the round boss's kill time with the mythic vs without (a legend there); "x" = it got through
//   npx tsx scripts/mythic-report.ts [--r 50,80,110] [--seeds 2] [--only 관우] [--target 0.6]
//   npx tsx scripts/mythic-report.ts econ [--games 200]   (제갈량 천기누설: extra grade value per game)
import { BALANCE, GENERALS } from '../config/balance';
import { MYTH } from '../config/mythic';
import { cellNextToRoad, createSim, geoOf, getDef, step, TPS, type Command, type Enemy, type Unit } from '../src/sim';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const ANC = GENERALS.ancient.map((g) => g.name);
const LEG = GENERALS.legend.map((g) => g.name);
const idOf = (n: string) => getDef(`g:${n}`).skill!;
const melee = (n: string) => BALANCE.units.byCategory[getDef(`g:${n}`).category].melee;
const mean = (x: number[]) => x.reduce((p, c) => p + c, 0) / Math.max(1, x.length);

type Cfg = 'L' | 'O' | 'A' | 'B'; // all legends / 1 ancient X / 4 copies of X / mythic X (+ 3 legends refilled)
interface Run { dmg: number; own: number; leak: number; hp: number; boss: number | null }

function setup(seed: number, x: string, cfg: Cfg, r: number) {
  const s = createSim(seed, 'solo');
  s.round = r - 3;
  s.nextWave = [];
  s.teams[0].upgrades = [BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel];
  const geo = geoOf(s);
  const road = [...Array(geo.cellCount).keys()].filter((c) => cellNextToRoad(geo, c));
  const rest = [...Array(geo.cellCount).keys()].filter((c) => !cellNextToRoad(geo, c));
  const head: { name: string; myth?: boolean }[] = cfg === 'L' ? [] : cfg === 'A' ? [0, 1, 2, 3].map(() => ({ name: x })) : [{ name: x, myth: cfg === 'B' }];
  const names = [...head];
  for (let i = 0; names.length < geo.cellCount; i++) names.push({ name: LEG[(i * 7) % LEG.length] });
  const place = (n: { name: string; myth?: boolean }) => {
    const free = melee(n.name) ? road : rest.length ? rest : road;
    const cell = free.shift()!;
    const u: Unit = { id: s.nextId++, team: 0, def: `g:${n.name}`, cell, slot: -1, cooldown: 0, born: s.round };
    if (cfg === 'A' && getDef(u.def).tier === 5) u.keep = true; // (padlocked: the 4 must not merge by themselves)
    if (n.myth) {
      u.myth = 1;
      const id = idOf(n.name);
      if (id === 'guanyu') u.mLvl = r <= 50 ? 0 : MYTH.guanyu.levels;
      if (id === 'gwanggaeto') u.mL = Math.max(0, r - 46);
    }
    s.units.push(u);
  };
  for (const n of names.filter((n) => melee(n.name))) place(n);
  for (const n of names.filter((n) => !melee(n.name))) place(n);
  return s;
}

function play(seed: number, x: string, cfg: Cfg, r: number, m: number): Run {
  const s = setup(seed, x, cfg, r);
  const from = Math.min(r - 1, 108), to = Math.min(r + 1, 110);
  const seen = new Set<number>();
  let dmg0 = 0, own0 = 0, leak = 0, hp = 0, started = false;
  const key = `g:${x}`;
  let bossId = -1, bossAt = 0, boss: number | null = null;
  const max = (BALANCE.rounds.prepSeconds + 8 * BALANCE.rounds.seconds) * TPS;
  while (s.tick < max && s.round <= to && s.phase !== 'won') {
    const cmds: Command[] = [];
    const ev = step(s, cmds);
    for (const e of s.enemies as Enemy[]) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      e.hp = Math.round(e.hp * m);
      e.maxHp = Math.round(e.maxHp * m);
      if (started) hp += e.maxHp;
      if (e.tier === 'boss' && s.round === r && bossId < 0) ((bossId = e.id), (bossAt = s.tick));
    }
    if (bossId >= 0 && boss === null && !s.enemies.some((e) => e.id === bossId)) {
      const leaked = ev.some((e) => e.e === 'leak' && e.tier === 'boss');
      boss = leaked ? -1 : (s.tick - bossAt) / TPS;
    }
    if (!started && s.round >= from) ((started = true), (dmg0 = s.dmg.total[0]), (own0 = s.dmg.byDef[0][key] ?? 0));
    if (started) for (const e of ev) if (e.e === 'leak') leak += e.damage;
    s.castleHp = 1e9;
    if ((s.phase as string) === 'lost') s.phase = 'running';
  }
  return { dmg: s.dmg.total[0] - dmg0, own: (s.dmg.byDef[0][key] ?? 0) - own0, leak, hp, boss };
}

function report() {
  const rounds = arg('--r', '50,80,110').split(',').map(Number);
  const seeds = Number(arg('--seeds', '2'));
  const only = a.includes('--only') ? [arg('--only', '')] : ANC;
  const target = Number(arg('--target', '0.6'));
  const rows: Record<string, { val: number[]; team: number[]; gain: number[]; leak: number[]; boss: string[] }> = {};
  for (const r of rounds) {
    let lo = 0.2, hi = 50, m = 3;
    for (let i = 0; i < 9; i++) {
      m = Math.sqrt(lo * hi);
      const k = play(1, ANC[1], 'A', r, m);
      if (k.dmg / Math.max(1, k.hp) > target) lo = m;
      else hi = m;
    }
    const runs = (x: string, cfg: Cfg, mm = m) => Array.from({ length: seeds }, (_, i) => play(10 + i, x, cfg, r, mm));
    const d = (v: Run[]) => mean(v.map((q) => q.dmg));
    const own = (v: Run[]) => mean(v.map((q) => q.own));
    const L = runs(ANC[0], 'L');
    const cells = geoOf(createSim(1, 'solo')).cellCount;
    const ancOwn = mean(ANC.map((x) => own(runs(x, 'O')))); // one average ancient's own damage at this pressure
    // the boss at its real HP (m = 1): kill time without the mythic
    const bossT = (v: Run[]) => (v.some((q) => q.boss === null || q.boss < 0) ? null : mean(v.map((q) => q.boss!)));
    const bL = bossT(runs(ANC[0], 'L', 1));
    console.log(`round ${r}: HP x${m.toFixed(2)}; avg ancient own ${(ancOwn / 1e6).toFixed(1)}M; boss (real HP) without ${bL === null ? 'x' : bL.toFixed(1) + 's'}`);
    for (const x of only) {
      const A = runs(x, 'A'), B = runs(x, 'B');
      const row = (rows[x] ??= { val: [], team: [], gain: [], leak: [], boss: [] });
      row.val.push(own(B) / Math.max(1, ancOwn));
      row.team.push((d(B) - d(L) + d(L) / cells) / Math.max(1, ancOwn)); // (with its effect on the others; one legend's share back)
      row.gain.push(d(B) / Math.max(1, d(A)) - 1);
      const lB = mean(B.map((q) => q.leak)), lL = mean(L.map((q) => q.leak));
      row.leak.push(lL > 0 ? lB / lL - 1 : 0);
      const bB = bossT(runs(x, 'B', 1));
      row.boss.push(bB === null ? (bL === null ? 'x/x' : 'x') : bL === null ? `${bB.toFixed(0)}s(-)` : `${((bB / bL - 1) * 100).toFixed(0)}%`);
      console.log(`  ${x}: own ${row.val.at(-1)!.toFixed(2)}x team ${row.team.at(-1)!.toFixed(2)}x | merge ${(row.gain.at(-1)! * 100).toFixed(0)}% | castle ${(row.leak.at(-1)! * 100).toFixed(0)}% (${lB.toFixed(0)} vs ${lL.toFixed(0)}) | boss ${bB === null ? 'x' : bB.toFixed(1) + 's'} ${row.boss.at(-1)}`);
    }
  }
  console.log('\nmythic | value x own (50/80/110) | team x | merge gain % | castle dmg change | boss time change');
  for (const [x, v] of Object.entries(rows))
    console.log(`${x} | ${v.val.map((q) => q.toFixed(2)).join(' / ')} | ${v.team.map((q) => q.toFixed(2)).join(' / ')} | ${v.gain.map((q) => (q * 100).toFixed(0)).join(' / ')} | ${v.leak.map((q) => (q * 100).toFixed(0)).join(' / ')} | ${v.boss.join(' / ')}`);
}

/** 제갈량 천기누설: `charges` draws per `every` rounds become the best of `options` rolls: the extra grade value per game
 *  (grade value = draws-worth: a tier t general = 3^t normal draws, the merge ladder), from his mythic round to 110. */
function econ() {
  const n = Number(arg('--games', '2000'));
  const Z = MYTH.zhugeliang;
  const odds: number[] = [...BALANCE.draw.tierWeights]; // the draw odds by tier (the sim's table)
  const tot = odds.reduce((p, c) => p + c, 0);
  const roll = () => { let x = Math.random() * tot; for (let t = 0; t < odds.length; t++) { x -= odds[t]; if (x < 0) return t; } return 0; };
  const val = (t: number) => 3 ** t;
  let single = 0, best = 0;
  for (let i = 0; i < n; i++) {
    single += val(roll());
    best += val(Math.max(...Array.from({ length: Z.options }, roll)));
  }
  const per = (best - single) / n; // extra draws-worth per charged draw
  for (const from of [50, 70, 90]) {
    const charges = Z.charges * Math.ceil((110 - from + 1) / Z.every);
    console.log(`mythic from round ${from}: ${charges} charged draws, + ${(per * charges).toFixed(1)} normal-draws worth (${((per * charges * BALANCE.draw.cost)).toFixed(0)} gold at the draw price)`);
  }
}

if (a[0] === 'econ') econ();
else report();
