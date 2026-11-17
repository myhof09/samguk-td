// 일기토 items (config/items.ts): each one's worth, measured, against the per-grade targets (+10 / 15 / 22 / 30 %).
//   npx tsx scripts/items-bal.ts [measure|tune] [iterations=2]
// World effects: a general (8 per tier, rare / legend / ancient, every category) with 3 rare allies on the 2-player map
// against a steady dummy wave of every category (2 HP levels): the field's damage with the item on him vs without, as a
// share of his own damage (so auras / amp on allies count; a horse's second category counts through the counters).
// Duel-only effects (hp / guard / move / knockRes / ccRes): duels from the cached bot fields (.duel-fields.json, made by
// duel-bal.ts) with the item on one random pick vs none, the win-rate gain turned into the atk % that gives the same
// gain (two atk reference items). tune: scales each item's v toward its grade's target and rewrites config/items.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { CATEGORIES, GENERALS, TIERS } from '../config/balance';
import { ITEMS, type ItemDef } from '../config/items';
import { canStandOn, clockOf, createSim, DUEL_CELLS, fieldGenerals, forceDuel, GEO, getDef, pointAt, step, TPS, type Enemy, type SimState } from '../src/sim';
import { keyed, rand } from '../src/sim/rng';

const mode = process.argv[2] ?? 'measure';
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const ITER = Number(process.argv[3] ?? 2);
const TARGET = [0.13, 0.18, 0.24, 0.32]; // (2026-11-17: the grades spread apart; a 일반 horse's 2nd category alone is ~13%)
const DUEL_ONLY = new Set(['hp', 'guard', 'move', 'ccRes']);
const HPS = [1e7, 1e8]; // (high enough that nobody kills them: no kill-cap thresholds, an ancient's gain is not a step)
const SECONDS = 50;

// 8 generals per tier: every category, a fixed pick
const pickTier = (t: 'rare' | 'legend' | 'ancient') => {
  const list = GENERALS[t];
  const out: string[] = [];
  for (let i = 0; out.length < 8 && i < 40; i++) {
    const c = CATEGORIES[i % CATEGORIES.length];
    const g = list.filter((x) => x.category === c && !out.includes(x.name))[Math.floor(i / CATEGORIES.length)];
    if (g) out.push(g.name);
  }
  return out;
};
const TIER_GENS = { rare: pickTier('rare'), legend: pickTier('legend'), ancient: pickTier('ancient') };
const ALLIES = GENERALS.rare.filter((g) => g.category === 'bow' || g.category === 'sword').slice(0, 3).map((g) => g.name);

// what an effect needs to show at all (both runs, with and without the item, get it): some crit chance for crit
// damage, enemies that die for kill haste, more bosses for boss damage
const CONTEXT: Partial<Record<ItemDef['stat'], { crit?: number; hp?: number; boss?: number }>> = { critDmg: { crit: 0.2 }, killHaste: { hp: 1e6 }, bossDmg: { boss: 6 } };
let CTX: { crit?: number; hp?: number; boss?: number } = {};
function field(name: string, item: string | undefined, hp0: number): { field: number; own: number } {
  const hp = CTX.hp ?? hp0;
  const s = createSim(3);
  if (CTX.crit) s.duelSyn = { atk: 0, speed: 0, skill: 0, crit: CTX.crit, range: 0, hunt: 0 };
  s.phase = 'running';
  s.round = 40;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  const used = new Set<number>();
  [name, ...ALLIES].forEach((n, i) => {
    const def = getDef(`g:${n}`);
    let cell = 0;
    while (cell < GEO.cellCount && (used.has(cell) || !canStandOn(def, cell))) cell++;
    used.add(cell);
    s.units.push({ id: s.nextId++, team: 0, def: def.key, cell, slot: -1, cooldown: 0, born: s.round, ...(i === 0 && item ? { item } : {}) });
  });
  let k = 0;
  for (let t = 0; t < SECONDS * TPS; t++) {
    if (t % 12 === 0) {
      const p = pointAt(GEO.paths[0], 0);
      const e: Enemy = { id: s.nextId++, side: 0, tier: k % (CTX.boss ?? 30) === (CTX.boss ?? 30) - 1 ? 'boss' : k % 6 === 5 ? 'elite' : 'normal', category: CATEGORIES[k++ % CATEGORIES.length], faction: 0, hp, maxHp: hp, dist: 0, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, share: 0 };
      s.enemies.push(e);
    }
    step(s, []);
    s.castleHp = 1e9;
    s.phase = 'running';
  }
  const own = s.dmg.byDef[0][`g:${name}`] ?? 0;
  return { field: s.dmg.total[0], own };
}

const base = new Map<string, { field: number; own: number }>();
function worldGain(it: ItemDef): Record<string, number> {
  CTX = CONTEXT[it.stat] ?? {};
  const out: Record<string, number> = {};
  for (const [tier, gens] of Object.entries(TIER_GENS)) {
    let g = 0;
    for (const n of gens)
      for (const hp of HPS) {
        const k = `${n}|${hp}|${JSON.stringify(CTX)}`;
        if (!base.has(k)) base.set(k, field(n, undefined, hp));
        const b = base.get(k)!;
        const w = field(n, it.id, hp);
        g += (w.field - b.field) / Math.max(1, b.own);
      }
    out[tier] = g / (gens.length * HPS.length);
  }
  return out;
}

// ---------------------------------------------------------------- duel-only: win-rate gain -> atk %
const FIELDS: SimState[] = (() => {
  try {
    return (JSON.parse(readFileSync('.duel-fields.json', 'utf8')) as { list: SimState[] }).list;
  } catch {
    return [];
  }
})();
function duelWins(item: string | undefined, atk = 0): number {
  let w = 0;
  let n = 0;
  FIELDS.forEach((f, fi) => {
    for (const kind of ['swarm', 'champ', 'mix'] as const)
      for (const size of [2, 3]) {
        const s = JSON.parse(JSON.stringify(f)) as SimState;
        const d = forceDuel(s, size, kind, undefined, 11 + fi * 7 + size);
        if (d.n < size) continue;
        const R = keyed(fi, size, kind);
        const gens = fieldGenerals(s).map((u) => [rand(R), u] as const).sort((a, b) => a[0] - b[0]).map(([, u]) => u).slice(0, size);
        if (item) gens[0].item = item;
        if (atk) gens[0].duelAtk = atk; // (a reference: atk % on that one general, the duel copies keep it)
        step(s, [...gens.map((u, i) => ({ t: 'duelPlace' as const, seat: 1 as const, unit: u.id, cell: [2, 8, 14, 5, 11][i] ?? i })), { t: 'duelStart', seat: 1 }]);
        while (s.duel && s.duel.phase !== 'exit') step(s, []);
        n++;
        if (s.duel?.won) w++;
        void clockOf;
      }
  });
  return w / Math.max(1, n);
}
let REF: { w0: number; w10: number; w30: number } | null = null;
function duelEquiv(it: ItemDef): number {
  REF ??= { w0: duelWins(undefined), w10: duelWins(undefined, 0.1), w30: duelWins(undefined, 0.3) };
  const w = duelWins(it.id);
  const per = (REF.w30 - REF.w0) / 0.3 || 1e-6; // win-rate gain per 1.0 atk (linear between the references)
  return (w - REF.w0) / per;
}

// ---------------------------------------------------------------- dual: a horse that does nothing but its 2nd category
if (mode === 'dual') {
  const fake = { id: 'chitu', name: '(2nd category only)', kind: 'horse', grade: 0, stat: 'atk', v: 0 } as ItemDef;
  const real = ITEMS.find((i) => i.id === 'chitu')!;
  const keep = { stat: real.stat, v: real.v };
  Object.assign(real, { stat: 'atk', v: 0 });
  const g = worldGain(fake);
  Object.assign(real, keep);
  console.log(`2nd category alone (dualW ${process.argv[3] ?? 'config'}): rare ${pct(g.rare)} legend ${pct(g.legend)} ancient ${pct(g.ancient)} mean ${pct((g.rare + g.legend + g.ancient) / 3)}`);
  process.exit(0);
}

// ---------------------------------------------------------------- run
const vals = new Map(ITEMS.map((i) => [i.id, i.v]));
const ORIG = new Map(ITEMS.map((i) => [i.id, i.v]));
// the first drafts (2026-11-17; bridle / horseshoe / saddlebag: their new effects)
const DRAFT: Record<string, number> = { chitu: 0.24, wuzhui: 0.22, dilu: 0.2, jueying: 0.16, zhuahuang: 0.4, zhaoye: 0.6, yurincheong: 0.25, tsukige: 0.1, hanxue: 0.3, bailong: 0.25, qianli: 0.16, wulong: 0.15, goldsaddle: 0.5, dragonmail: 0.3, guaha: 0.4, qingcong: 0.1, wuhua: 0.08, ziliu: 0.09, yincong: 0.1, baixue: 0.14, heiyun: 0.22, baowen: 0.18, mongoljun: 0.18, xiyu: 0.15, tieji: 0.4, tuji: 0.4, shanyue: 0.4, stirrup: 0.14, bridle: 0.1, leathermail: 0.18, pony: 0.05, brown: 0.05, whitehorse: 0.04, blackhorse: 0.12, spotted: 0.1, chestnut: 0.08, greyhorse: 0.05, jeju: 0.2, mongol: 0.1, packhorse: 0.25, posthorse: 0.25, hunter: 0.09, mule: 0.25, racer: 0.22, veteran: 0.08, saddle: 0.1, horseshoe: 0.3, reins: 0.1, bell: 0.04, saddlebag: 0.3 };
for (let it = 0; it < (mode === 'tune' ? ITER : 1); it++) {
  console.log(`--- ${mode === 'tune' ? `iteration ${it + 1}` : 'measure'}`);
  const byGrade: number[][] = [[], [], [], []];
  for (const item of ITEMS) {
    (item as { v: number }).v = vals.get(item.id)!;
    let worth: number;
    let detail: string;
    if (DUEL_ONLY.has(item.stat)) {
      worth = duelEquiv(item);
      detail = `duel ~ atk ${pct(worth)}`;
    } else {
      const g = worldGain(item);
      worth = (g.rare + g.legend + g.ancient) / 3;
      detail = `rare ${pct(g.rare)} legend ${pct(g.legend)} ancient ${pct(g.ancient)}`;
    }
    byGrade[item.grade].push(worth);
    const target = TARGET[item.grade];
    console.log(`${item.name.padEnd(8)} ${item.stat.padEnd(9)} v ${item.v.toFixed(3)}  worth ${pct(worth)} (target ${pct(target)})  ${detail}`);
    if (mode === 'tune' && worth > 0.002) {
      // most stats scale about linearly; damped, and kept sane (a cooldown / guard / resist below 0.8)
      const nv = item.v * Math.min(2, Math.max(0.5, (target / worth) ** 0.8));
      const floor = (ORIG.get(item.id) ?? item.v) * 0.3; // (a horse's 2nd category may already pass the target: its own effect stays noticeable)
      // at most twice the item's draft value (DRAFT) and sane for the capped stats; at least 30% of where it starts
      vals.set(item.id, +Math.max(floor, Math.min(['skillCd', 'guard', 'ccRes'].includes(item.stat) ? 0.8 : 9, 2 * (DRAFT[item.id] ?? item.v), nv)).toFixed(3));
    }
  }
  console.log(`per grade (mean worth): ${byGrade.map((l, g) => `${['일반', '희귀', '전설', '고대'][g]} ${pct(l.reduce((a, b) => a + b, 0) / Math.max(1, l.length))}`).join('  ')}`);
}
if (mode === 'tune') {
  let src = readFileSync('config/items.ts', 'utf8');
  for (const [id, v] of vals) src = src.replace(new RegExp(`(\\('${id}', '[^']*', \\d, '[a-zA-Z]+', )([0-9.]+)`), `$1${v}`);
  writeFileSync('config/items.ts', src);
  console.log('config/items.ts: v rewritten');
}
void TIERS;
void DUEL_CELLS;
