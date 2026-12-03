// 신화 balance at round 120 (무한도전, 2026-12-04): each mythic alone among legends on the 개인 (1인) map - the mythic on
// its best cell (melee next to the road), every other cell a legend (the same legends for every mythic), upgrades maxed,
// the castle kept standing, the real enemy HP. Rounds --from..--to (default 118-122: round 120 is a boss round), --games
// seeds each. Per mythic: its own damage, the team's damage, the share of the waves' HP the team took down, and the
// same field with a legend in its place (the mythic's value: team damage with it / without it). Keyed rolls (오늘의 도전's
// rule): the same waves for every field of a seed (else a field's crits move the waves past round 110).
//   npx tsx scripts/mythic120.ts [--games 10] [--from 118] [--to 122] [--only 관우,육항]
import { BALANCE, GENERALS } from '../config/balance';
import { MYTH, MYTH_ONLY } from '../config/mythic';
import { cellNextToRoad, createSim, geoOf, getDef, step, TPS, type Enemy, type SimState, type Unit } from '../src/sim';

const a = process.argv.slice(2);
const arg = (k: string, d: string) => (a.includes(k) ? a[a.indexOf(k) + 1] : d);
const GAMES = Number(arg('--games', '10'));
const FROM = Number(arg('--from', '118'));
const TO = Number(arg('--to', '122'));
const MYTHS = [...GENERALS.ancient, ...MYTH_ONLY].map((g) => g.name).filter((n) => !a.includes('--only') || arg('--only', '').split(',').includes(n));
const LEG = GENERALS.legend.map((g) => g.name);
const melee = (n: string) => BALANCE.units.byCategory[getDef(`g:${n}`).category].melee;

function setup(seed: number, x: string | null): SimState {
  // (keyed rolls, as 오늘의 도전: only the waves draw from the running RNG - every field meets the same waves of a seed)
  const s = createSim(seed, 'solo', false, true);
  s.round = FROM - 3;
  s.nextWave = [];
  s.teams[0].upgrades = [BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel];
  const geo = geoOf(s);
  const road = [...Array(geo.cellCount).keys()].filter((c) => cellNextToRoad(geo, c));
  const rest = [...Array(geo.cellCount).keys()].filter((c) => !cellNextToRoad(geo, c));
  // the same legends every time; x (or, for the baseline, one more legend) first
  const names: { name: string; myth?: boolean }[] = x ? [{ name: x, myth: true }] : [{ name: LEG[LEG.length - 1] }];
  for (let i = 0; names.length < geo.cellCount; i++) names.push({ name: LEG[(i * 7) % (LEG.length - 1)] });
  const place = (n: { name: string; myth?: boolean }) => {
    const free = melee(n.name) ? road : rest.length ? rest : road;
    const u: Unit = { id: s.nextId++, team: 0, def: `g:${n.name}`, cell: free.shift()!, slot: -1, cooldown: 0, born: s.round };
    if (n.myth) {
      u.myth = 1;
      if (getDef(u.def).skill === 'guanyu') u.mLvl = MYTH.guanyu.levels; // (round 120: his gates long open)
    }
    s.units.push(u);
  };
  for (const n of names.filter((n) => melee(n.name))) place(n);
  for (const n of names.filter((n) => !melee(n.name))) place(n);
  return s;
}

interface Run { own: number; team: number; hp: number }
function play(seed: number, x: string | null): Run {
  const s = setup(seed, x);
  const seen = new Set<number>();
  let team0 = 0, own0 = 0, hp = 0, on = false;
  const key = x ? `g:${x}` : '';
  const max = (BALANCE.rounds.prepSeconds + (TO - FROM + 6) * BALANCE.rounds.seconds) * TPS;
  while (s.tick < max && s.round <= TO) {
    step(s, []);
    if (!on && s.round >= FROM) ((on = true), (team0 = s.dmg.total[0]), (own0 = key ? (s.dmg.byDef[0][key] ?? 0) : 0));
    if (on) for (const e of s.enemies as Enemy[]) if (!seen.has(e.id)) (seen.add(e.id), (hp += e.maxHp));
    s.castleHp = 1e9;
    if ((s.phase as string) === 'lost') s.phase = 'running';
  }
  return { own: key ? (s.dmg.byDef[0][key] ?? 0) - own0 : 0, team: s.dmg.total[0] - team0, hp };
}

const mean = (v: number[]) => v.reduce((p, c) => p + c, 0) / Math.max(1, v.length);
const sd = (v: number[]) => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2)));
const f = (n: number) => (n >= 1e12 ? `${(n / 1e12).toFixed(2)}조` : `${(n / 1e8).toFixed(1)}억`);
const seeds = Array.from({ length: GAMES }, (_, i) => 1000 + i);
const base = seeds.map((sd0) => play(sd0, null));
const bTeam = mean(base.map((r) => r.team));
console.log(`rounds ${FROM}-${TO}, ${GAMES} games each; legends only (no mythic): team ${f(bTeam)}, ${((bTeam / mean(base.map((r) => r.hp))) * 100).toFixed(1)}% of the waves' HP`);
const rows: { x: string; own: number; ownSd: number; team: number; val: number; clear: number; ownPct: number }[] = [];
for (const x of MYTHS) {
  const runs = seeds.map((sd0) => play(sd0, x));
  const own = runs.map((r) => r.own);
  const team = mean(runs.map((r) => r.team));
  rows.push({ x, own: mean(own), ownSd: sd(own), team, val: team / bTeam, clear: team / mean(runs.map((r) => r.hp)), ownPct: mean(runs.map((r) => r.own / Math.max(1, r.hp))) });
}
rows.sort((p, q) => q.own - p.own);
const avg = mean(rows.map((r) => r.own));
console.log('mythic | own damage (avg of games ± sd) | vs the mythics\' mean | own share of the waves\' HP | team damage | team with it / legends only | waves\' HP taken');
for (const r of rows) console.log(`${r.x} | ${f(r.own)} ± ${f(r.ownSd)} | ${(r.own / avg).toFixed(2)} | ${(r.ownPct * 100).toFixed(1)}% | ${f(r.team)} | ${r.val.toFixed(3)} | ${(r.clear * 100).toFixed(1)}%`);
