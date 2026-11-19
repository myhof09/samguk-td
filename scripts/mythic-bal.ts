// 신화 balance (config/mythic.ts), on the 1인 map with the real waves:
//   team  (a) 4 copies of ancient X + legends vs 1 mythic X + the 3 freed cells refilled with legends (B) or left
//         empty (B0), rounds around 50 / 80 / 110 (castle kept standing, upgrades maxed, the enemies' HP x m so the
//         4-ancient side clears about `target` of it: no kill cap). Team damage B / A (the lost 조합 / 진영 in it) and
//         X's own damage (mythic / ancient).  npx tsx scripts/mythic-bal.ts team [--r 50,80,110] [--seeds 2] [--only 관우]
//   game  (b) smart-bot 1인 games with and without 신화 (castle kept standing): castle damage per round band, mythics
//         per game, 관우's levels / 광개토대왕's lines reached.  npx tsx scripts/mythic-bal.ts game [--games 40] [--seed 1]
import { BALANCE, GENERALS } from '../config/balance';
import { MYTH } from '../config/mythic';
import { cellNextToRoad, createSim, geoOf, getDef, step, TPS, type Command, type Enemy, type SimState, type Unit } from '../src/sim';
import { smartBotCommand } from '../src/sim/smartbot';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const ANC = GENERALS.ancient.map((g) => g.name);
const LEG = GENERALS.legend.map((g) => g.name);
const idOf = (n: string) => getDef(`g:${n}`).skill!;
const melee = (n: string) => BALANCE.units.byCategory[getDef(`g:${n}`).category].melee;

type Cfg = 'A' | 'Am' | 'B' | 'Bm' | 'B0'; // Am / Bm: X (ancient / mythic) replaced by a legend
interface Run { dmg: number; own: number; leak: number; hp: number }

/** The army: X + 3 other ancients (A) or mythic X (+ 3 legends / 3 empty), the rest legends; melee next to the road. */
function army(x: string, cfg: Cfg, rot = 0): { name: string; myth?: boolean }[] {
  const others = ANC.filter((n) => n !== x);
  const k = ANC.indexOf(x);
  const three = [0, 1, 2].map((i) => others[(k * 3 + i * 4 + rot * 5) % others.length]); // (rot: another 3 per seed)
  const out: { name: string; myth?: boolean }[] = cfg === 'Am' || cfg === 'Bm' ? [] : [{ name: x, myth: cfg !== 'A' }];
  if (cfg === 'A' || cfg === 'Am') for (let i = 0; i < 3; i++) out.push({ name: x }); // (the 3 more copies a merge uses up)
  void three;
  return out;
}

function setup(seed: number, x: string, cfg: Cfg, r: number, m: number, bers: boolean) {
  const s = createSim(seed, 'solo');
  s.round = r - 3;
  s.nextWave = [];
  s.teams[0].upgrades = [BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel];
  const geo = geoOf(s);
  const road = [...Array(geo.cellCount).keys()].filter((c) => cellNextToRoad(geo, c));
  const rest = [...Array(geo.cellCount).keys()].filter((c) => !cellNextToRoad(geo, c));
  const head = army(x, cfg, seed % 3);
  const empty = cfg === 'B0' ? 3 : 0;
  const total = geo.cellCount - empty;
  const names = [...head];
  for (let i = 0; names.length < total; i++) names.push({ name: LEG[(i * 7) % LEG.length] });
  const place = (n: { name: string; myth?: boolean }) => {
    const free = melee(n.name) ? road : rest.length ? rest : road;
    const cell = free.shift()!;
    const u: Unit = { id: s.nextId++, team: 0, def: `g:${n.name}`, cell, slot: -1, cooldown: 0, born: s.round };
    if ((cfg === 'A' || cfg === 'Am') && getDef(u.def).tier === 5) u.keep = true; // (padlocked: the 4 ancients must not merge into a mythic)
    if (n.myth) {
      u.myth = 1;
      const id = idOf(n.name);
      if (id === 'guanyu') u.mLvl = r <= 50 ? 0 : MYTH.guanyu.levels;
      if (id === 'gwanggaeto') u.mLines = Math.min(MYTH.gwanggaeto.maxLines, Math.max(0, r - 46));
    }
    s.units.push(u);
  };
  for (const n of names.filter((n) => melee(n.name))) place(n);
  for (const n of names.filter((n) => !melee(n.name))) place(n);
  return { s, m, bers };
}

function play(seed: number, x: string, cfg: Cfg, r: number, m: number, bers = false): Run {
  const { s } = setup(seed, x, cfg, r, m, bers);
  const from = Math.min(r - 1, 108), to = Math.min(r + 1, 110);
  const seen = new Set<number>();
  const key = `g:${x}`;
  let dmg0 = 0, own0 = 0, leak = 0, hp = 0, started = false;
  const max = (BALANCE.rounds.prepSeconds + 8 * BALANCE.rounds.seconds) * TPS;
  while (s.tick < max && s.round <= to && s.phase !== 'won') {
    const cmds: Command[] = [];
    if (bers && s.round >= from && s.roundTick === 5) cmds.push({ t: 'mythBerserk', seat: 1 });
    const ev = step(s, cmds);
    for (const e of s.enemies as Enemy[]) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      e.hp = Math.round(e.hp * m);
      e.maxHp = Math.round(e.maxHp * m);
      if (started) hp += e.maxHp;
    }
    if (!started && s.round >= from) ((started = true), (dmg0 = s.dmg.total[0]), (own0 = s.dmg.byDef[0][key] ?? 0));
    if (started) for (const e of ev) if (e.e === 'leak') leak += e.damage;
    s.castleHp = 1e9;
    if ((s.phase as string) === 'lost') s.phase = 'running';
  }
  return { dmg: s.dmg.total[0] - dmg0, own: (s.dmg.byDef[0][key] ?? 0) - own0, leak, hp };
}

const mean = (x: number[]) => x.reduce((p, c) => p + c, 0) / Math.max(1, x.length);

const SUG: Record<string, { ba: number; share: number }[]> = {};

function team() {
  const rounds = arg('--r', '50,80,110').split(',').map(Number);
  const seeds = Number(arg('--seeds', '2'));
  const only = a.includes('--only') ? [arg('--only', '')] : ANC;
  const target = Number(arg('--target', '0.6'));
  for (const r of rounds) {
    // calibrate m: the 4-ancient side (관우 + 3) clears `target` of the enemies' HP
    let lo = 0.2, hi = 50, m = 3;
    for (let i = 0; i < 9; i++) {
      m = Math.sqrt(lo * hi);
      const k = play(1, ANC[1], 'A', r, m);
      const f = k.dmg / Math.max(1, k.hp);
      if (a.includes('--dbg')) console.log(m.toFixed(2), f.toFixed(3), k.hp, k.leak);
      if (f > target) lo = m;
      else hi = m;
    }
    console.log(`\nround ${r}: enemy HP x${m.toFixed(2)} (4 ancients clear ~${(target * 100).toFixed(0)}%)`);
    console.log('X | value mythic/ancient (team damage with it - with a legend there) | B/A team | B0/A team | own dmg mythic/ancient | leaks A > B');
    for (const x of only) {
      const runs = (cfg: Cfg, bers = false) => Array.from({ length: seeds }, (_, i) => play(10 + i, x, cfg, r, m, bers));
      const quick = a.includes('--quick');
      const A = runs('A'), B = runs('B'), B0 = quick ? A : runs('B0'), Am = quick ? A : runs('Am'), Bm = quick ? B : runs('Bm');
      const d = (v: Run[]) => mean(v.map((q) => q.dmg));
      const val = (d(B) - d(Bm)) / Math.max(1, d(A) - d(Am));
      const share = mean(B.map((q) => q.own)) / Math.max(1, d(B)); // the mythic's own part of the team's damage
      SUG[x] = [...(SUG[x] ?? []), { ba: d(B) / d(A), share }];
      const extra = idOf(x) === 'xiangyu' ? (() => { const Bb = runs('B', true); return ` | berserk every round: B/A ${(d(Bb) / d(A)).toFixed(2)}, own ${(mean(Bb.map((q) => q.own)) / Math.max(1, mean(A.map((q) => q.own)))).toFixed(2)}`; })() : '';
      console.log(`${x} | ${val.toFixed(2)} | share ${(share * 100).toFixed(0)}% | ${(d(B) / d(A)).toFixed(3)} | ${(d(B0) / d(A)).toFixed(3)} | ${(mean(B.map((q) => q.own)) / Math.max(1, mean(A.map((q) => q.own)))).toFixed(2)} | ${mean(A.map((q) => q.leak)).toFixed(0)} > ${mean(B.map((q) => q.leak)).toFixed(0)}${extra}`);
    }
  }
}

/** One smart-bot 1인 game (castle kept standing): castle damage per round, mythics made, 관우 / 광개토대왕 states. */
function botGame(seed: number, myth: boolean) {
  const s: SimState = createSim(seed, 'solo');
  if (!myth) delete s.mr;
  const leak = new Array(BALANCE.rounds.total + 1).fill(0);
  let first = 0;
  while (s.phase !== 'won' && s.round <= 110) {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) {
      const c = smartBotCommand(s, 0, 1);
      if (c) cmds.push(c);
    }
    for (const e of step(s, cmds)) {
      if (e.e === 'leak') leak[s.round] += e.damage;
      if (e.e === 'mythic' && !first) first = s.round;
    }
    s.castleHp = 100;
    if ((s.phase as string) === 'lost') s.phase = 'running';
  }
  const gy = s.units.find((u) => u.myth && getDef(u.def).skill === 'guanyu');
  const gw = s.units.find((u) => u.myth && getDef(u.def).skill === 'gwanggaeto');
  return { leak, made: s.my?.made[0] ?? 0, first, ids: s.my?.ids[0] ?? [], gyLvl: gy?.mLvl ?? -1, gwLines: gw?.mLines ?? -1 };
}

function game() {
  const n = Number(arg('--games', '40'));
  const seed = Number(arg('--seed', '1'));
  const bands: [number, number][] = [[41, 50], [51, 60], [61, 70], [71, 80], [81, 90], [91, 100], [101, 110]];
  const res = { on: [] as ReturnType<typeof botGame>[], off: [] as ReturnType<typeof botGame>[] };
  for (let i = 0; i < n; i++) {
    res.on.push(botGame(seed + i, true));
    res.off.push(botGame(seed + i, false));
  }
  console.log(JSON.stringify({
    games: n,
    bands: bands.map(([lo, hi]) => {
      const per = (v: typeof res.on) => mean(v.map((g) => g.leak.slice(lo, hi + 1).reduce((p, c) => p + c, 0) / (hi - lo + 1)));
      return { band: `${lo}-${hi}`, off: +per(res.off).toFixed(2), on: +per(res.on).toFixed(2) };
    }),
    mythPerGame: mean(res.on.map((g) => g.made)),
    withMyth: res.on.filter((g) => g.made > 0).length,
    firstRound: mean(res.on.filter((g) => g.first).map((g) => g.first)),
    gyLvl: res.on.filter((g) => g.gyLvl >= 0).map((g) => g.gyLvl),
    gwLines: res.on.filter((g) => g.gwLines >= 0).map((g) => g.gwLines),
  }));
}

if (a[0] === 'game') game();
else {
  team();
  // the suggested base multiplier for a team gain of --want (B/A, mean of the rounds): the mythic's part scales with it
  const want = Number(arg('--want', '1.15'));
  console.log(`\nsuggested MYTH.atk (team B/A ${want}):`);
  console.log(Object.entries(SUG).map(([x, v]) => {
    const ba = mean(v.map((q) => q.ba)), sh = mean(v.map((q) => q.share));
    const id = idOf(x);
    return `${id}: ${(MYTH.atk[id] * Math.max(0.5, 1 + (want - ba) / Math.max(0.05, sh))).toFixed(2)} (B/A ${ba.toFixed(2)}, share ${(sh * 100).toFixed(0)}%)`;
  }).join('\n'));
}
