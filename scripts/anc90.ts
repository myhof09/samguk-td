// Round-90 ancient probe: 조조 + 제갈량 fixed, 10 copies of one ancient, rest an even legend mix (35 zone cells, both
// teams identical, upgrades maxed, castle immortal). Starts at round 90 (손오공) and plays through round 99.
//   npx tsx scripts/anc90.ts [--games 10]
import { BALANCE, GENERALS, TIERS } from '../config/balance';
import { cellNextToRoad, createSim, GEO, getDef, step, TPS, type Unit } from '../src/sim';

const a = process.argv.slice(2);
const games = a.includes('--games') ? Number(a[a.indexOf('--games') + 1]) : 10;
const FROM = 90, TO = 99;
const legends = GENERALS.legend.map((g) => g.name);
const ancients = GENERALS.ancient.map((g) => g.name);
const melee = (n: string) => BALANCE.units.byCategory[getDef(`g:${n}`).category].melee;

function army(x: string | null): string[] {
  const out = ['조조', '제갈량'];
  if (x) for (let i = 0; i < 10; i++) out.push(x);
  for (let i = 0; out.length < GEO.cellCount; i++) out.push(legends[i % legends.length]);
  return out;
}

function play(seed: number, x: string | null) {
  const s = createSim(seed);
  s.round = FROM - 2; s.nextWave = [];
  const names = army(x);
  const road = [...Array(GEO.cellCount).keys()].filter((c) => cellNextToRoad(GEO, c));
  const rest = [...Array(GEO.cellCount).keys()].filter((c) => !cellNextToRoad(GEO, c));
  for (const t of [0, 1] as const) {
    s.teams[t].upgrades = [BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel, BALANCE.upgrades.maxLevel];
    const m = names.filter(melee), r = names.filter((n) => !melee(n));
    const cells = [...road, ...rest];
    const roadFree = [...road], restFree = [...rest];
    for (const n of m) s.units.push({ id: s.nextId++, team: t, def: `g:${n}`, cell: roadFree.shift()!, slot: -1, cooldown: 0, born: s.round } as Unit);
    for (const n of r) s.units.push({ id: s.nextId++, team: t, def: `g:${n}`, cell: restFree.length ? restFree.shift()! : roadFree.shift()!, slot: -1, cooldown: 0, born: s.round } as Unit);
    void cells;
  }
  const perRound: number[] = [], boss = { sec: -1 };
  let last = 0, t0 = -1;
  const max = (BALANCE.rounds.prepSeconds + 12 * BALANCE.rounds.seconds + 300) * TPS;
  while (s.tick < max && s.round <= TO) {
    const r0 = s.round;
    const ev = step(s, []);
    s.castleHp = 1e9; s.phase = s.phase === 'prep' ? 'prep' : 'running';
    for (const e of ev) if (e.e === 'kill' && e.tier === 'boss' && s.round === 90 && boss.sec < 0 && t0 >= 0) boss.sec = (s.tick - t0) / TPS;
    if (s.round !== r0) {
      const tot = s.dmg.total[0] + s.dmg.total[1];
      if (r0 >= FROM) perRound[r0] = (tot - last) / 2;
      last = tot;
      if (s.round === 90) t0 = s.tick;
    }
  }
  const byDef: Record<string, number> = {};
  for (const t of [0, 1]) for (const [k, v] of Object.entries(s.dmg.byDef[t] ?? {})) byDef[k] = (byDef[k] ?? 0) + (v as number) / 2;
  return { perRound, boss: boss.sec, byDef, round: s.round };
}

const avg = (x: number[]) => x.reduce((p, c) => p + c, 0) / Math.max(1, x.length);
const rows: any[] = [];
for (const x of [null, ...ancients]) {
  const rs = Array.from({ length: games }, (_, i) => play(1 + i, x));
  const r90 = avg(rs.map((r) => r.perRound[90] ?? 0));
  const tot = avg(rs.map((r) => { let t = 0; for (let k = FROM; k <= TO; k++) t += r.perRound[k] ?? 0; return t; }));
  const own = x ? avg(rs.map((r) => r.byDef[`g:${x}`] ?? 0)) : 0;
  const bs = rs.map((r) => r.boss).filter((v) => v >= 0);
  rows.push({ x: x ?? '(기준:없음)', r90, tot, own, bossKill: bs.length, bossSec: avg(bs), reached: avg(rs.map((r) => r.round)) });
}
const base = rows[0].tot;
console.log('고대 | R90 딜 | R90~99 합 | 기준대비 | 해당 고대 딜(10마리) | 보스 처치(판/초) | 도달R');
for (const r of rows) console.log(`${r.x} | ${(r.r90 / 1e6).toFixed(0)}M | ${(r.tot / 1e6).toFixed(0)}M | ${((r.tot / base - 1) * 100).toFixed(0)}% | ${(r.own / 1e6).toFixed(0)}M | ${r.bossKill}/${games} ${r.bossSec.toFixed(0)}s | ${r.reached.toFixed(0)}`);
void TIERS;
