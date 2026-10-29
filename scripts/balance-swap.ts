// Generals balance pass (2026-10-29). Every general measured with 진영 시너지, events (도원결의 / 악래와 호치 / 강동의
// 호랑이 / 오호대장군), 조합 and 진영 통일 OFF. Runs on worker threads (local only, no server).
//
//   BAL_SET="xunyu.mult=2" (optional, test-only skill values; scripts/balance-set-env.ts)
//   npx tsx scripts/balance-swap.ts dummy [--out f.json]
//     a) alone on every cell he may stand on: a single enemy (one at a time), a dense clump, a boss; damage per second.
//   npx tsx scripts/balance-swap.ts swap [--seeds 20] [--seed0 1] [--rounds 20,40,60] [--window 10] [--only 관우,장비] [--out f.json]
//     b) the main test. A typical board: the smart bot plays seed N (castle kept alive) to the start of round R; the
//        board is frozen there (no draws, merges or moves) and the next `window` rounds are played. ONE slot of team A
//        (a cell next to the road holding a unit of the tested tier when there is one) gets general X, or stays empty
//        (the baseline). Recorded: castle damage from A's road (the castle kept alive: a continuous measure), the
//        rounds a 100-HP castle would have lasted, the castle HP left, team damage, gold. Score = castle damage
//        prevented vs the empty slot. Slows, stuns, armor break, castle-damage cuts all show up there.
//     c) 손견 / 노숙: their extra gold (vs the empty slot) x the castle damage one draw's unit prevents per gold
//        (measured the same way: a random draw in a free road-side cell), added to the score.
//     d) 장합: also scored on the boss rounds only (the leaks of the boss rounds in the window).

import './balance-set-env'; // BAL_SET: test-only skill values (before the sim loads)
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { BALANCE, CATEGORIES, GENERALS } from '../config/balance';
import { canStandOn, cellNextToRoad, COMBO_TEST, createSim, GEO, getDef, isBossRound, pointAt, rollDrawDef, smartBotCommand, step, TPS, type Command, type Enemy, type SimState, type TeamId } from '../src/sim';

/** Events, combos, 진영 시너지 and 진영 통일 off (this process only). */
function extrasOff() {
  BALANCE.synergy.from = 999;
  for (const k of ['oath', 'guard', 'tiger', 'five'] as const) (BALANCE[k] as { generals: string[] }).generals = ['__off__'];
  COMBO_TEST.off = true;
  (BALANCE.realm.kingdoms as unknown as string[]).length = 0;
}
extrasOff();

const TIER_OF = { rare: 3, legend: 4, ancient: 5 } as const;
type TierName = keyof typeof TIER_OF;
const ALL = (Object.keys(TIER_OF) as TierName[]).flatMap((t) => GENERALS[t].map((g) => ({ tier: t, name: g.name, id: g.id })));

// ---------------------------------------------------------------- a) dummy

function dummyRun(name: string, cell: number, kind: 'single' | 'clump' | 'boss', seconds: number): number {
  const s = createSim(3);
  s.phase = 'running';
  s.round = 30;
  s.roundTick = 400;
  s.wave = [];
  s.nextWave = [];
  s.castleHp = 1e9;
  s.units.push({ id: s.nextId++, team: 0, def: `g:${name}`, cell, slot: -1, cooldown: 0, born: s.round });
  let k = 0;
  const spawn = (tier: Enemy['tier'], hp: number, dist = 0) => {
    const p = pointAt(GEO.paths[0], dist);
    s.enemies.push({ id: s.nextId++, side: 0, tier, category: CATEGORIES[k++ % CATEGORIES.length], faction: 0, hp, maxHp: hp, dist, x: p.x, y: p.y, area: p.area, slowTicks: 0, slow: 0, coins: 0, share: 0 });
  };
  for (let t = 0; t < seconds * TPS; t++) {
    const mine = s.enemies.filter((e) => e.side === 0);
    if (kind === 'single' && mine.length === 0) spawn('elite', 5e8);
    if (kind === 'boss' && mine.length === 0) spawn('boss', 5e9);
    if (kind === 'clump' && t % (3 * TPS) === 0) for (let i = 0; i < 8; i++) spawn('normal', 40000, i * 0.08);
    step(s, []);
    s.castleHp = 1e9;
    s.phase = 'running';
  }
  return s.dmg.total[0] / seconds;
}

function dummyGeneral(name: string): { single: number; clump: number; boss: number } {
  const def = getDef(`g:${name}`);
  const cells = [...Array(GEO.cellCount).keys()].filter((c) => canStandOn(def, c));
  const avg = (kind: 'single' | 'clump' | 'boss') => cells.reduce((a, c) => a + dummyRun(name, c, kind, 40), 0) / cells.length;
  return { single: avg('single'), clump: avg('clump'), boss: avg('boss') };
}

// ---------------------------------------------------------------- b) swap

/** The smart bot plays `seed` with the castle kept alive; the state at the start of each round in `rounds`. */
function snapshots(seed: number, rounds: number[]): Record<number, SimState> {
  const s = createSim(100_003 + seed * 7919);
  const out: Record<number, SimState> = {};
  const last = Math.max(...rounds);
  while (s.round <= last && s.phase !== 'won') {
    const cmds: Command[] = [];
    for (const [i, team] of ([0, 1] as TeamId[]).entries()) {
      if ((s.tick + i * 2) % 5 !== 0) continue;
      const c = smartBotCommand(s, team, (team + 1) as 1 | 2);
      if (c) cmds.push(c);
    }
    step(s, cmds);
    s.castleHp = 100_000;
    if ((s.phase as string) === 'lost') s.phase = 'running';
    if (rounds.includes(s.round) && s.roundTick === 1 && !out[s.round]) out[s.round] = structuredClone(s);
  }
  return out;
}

/** The tested slot: a road-side cell of team A holding a unit of `tier` (else the highest tier below it, else empty). */
function slotCell(s: SimState, tier: number): { cell: number; was: string } {
  const field = s.units.filter((u) => u.team === 0 && u.cell >= 0 && u.cell < 100 && cellNextToRoad(GEO, u.cell));
  const pick =
    field.filter((u) => getDef(u.def).tier === tier).sort((a, b) => a.id - b.id)[0] ??
    field.filter((u) => getDef(u.def).tier < tier).sort((a, b) => getDef(b.def).tier - getDef(a.def).tier || a.id - b.id)[0];
  if (pick) return { cell: pick.cell, was: pick.def };
  const used = new Set(s.units.filter((u) => u.team === 0 && u.cell >= 0).map((u) => u.cell));
  const free = [...Array(GEO.cellCount).keys()].find((c) => cellNextToRoad(GEO, c) && !used.has(c)) ?? 0;
  return { cell: free, was: '' };
}

export interface SwapResult {
  pressure: number; // A's road: each enemy's furthest share of the road x the castle damage it would deal (leaked = whole)
  pressureBoss: number; // the same, boss rounds only
  leak: number; // castle damage from A's road over the window
  leakAll: number; // both roads
  leakBoss: number; // A's road, boss rounds only
  lasted: number; // rounds a 100-HP castle would have lasted (fractional; window end = all of it)
  hpLeft: number; // that castle's HP at the window end (0 = fell)
  dmg: number; // team A damage
  own: number; // the swapped unit's damage (its def)
  gold: number; // team A gold gained
}

/** The enemy HP factor that makes the empty slot leak about `target` castle damage on A's road over the window. */
export const LEAK_TARGET = 60;
function calibrate(snap: SimState, cell: number, window: number, ref: WaveRef): number {
  let lo = Math.log(0.05);
  let hi = Math.log(20);
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    if (swapRun(snap, cell, null, window, ref, 0, Math.exp(mid)).leak > LEAK_TARGET) hi = mid;
    else lo = mid;
  }
  return Math.exp((lo + hi) / 2);
}

/** The waves of the window as they come in the baseline run: every run gets these (the same enemies for everyone). */
type WaveRef = Record<number, { cat: SimState['nextCategory']; wave: SimState['nextWave'] }>;
function waveRef(snap: SimState, window: number): WaveRef {
  const s = structuredClone(snap);
  const r0 = s.round;
  const ref: WaveRef = {};
  s.castleHp = 1e9;
  while (s.round < r0 + window && s.phase === 'running') {
    for (const e of step(s, [])) if (e.e === 'round') ref[s.round] = { cat: s.nextCategory, wave: structuredClone(s.nextWave) };
    s.castleHp = 1e9;
  }
  return ref;
}

const scaleWave = (w: SimState['nextWave'], k: number) => w.map((sp) => ({ ...sp, hp: Math.max(1, Math.round(sp.hp * k)) }));

function swapRun(snap: SimState, cell: number, def: string | null, window: number, ref: WaveRef, drawSeed = 0, hpK = 1): SwapResult {
  const s = structuredClone(snap);
  const r0 = s.round;
  // test difficulty: enemy HP x hpK in this window (the same for every run of this board and slot)
  s.wave = scaleWave(s.wave, hpK);
  s.nextWave = scaleWave(s.nextWave, hpK);
  for (const e of s.enemies) ((e.hp = Math.max(1, Math.round(e.hp * hpK))), (e.maxHp = Math.max(1, Math.round(e.maxHp * hpK))));
  s.units = s.units.filter((u) => !(u.team === 0 && u.cell === cell));
  let unitDef = def;
  if (def === 'draw') {
    // a random draw (the sim's own odds) into this free road-side cell; another seed per try
    const keep = s.rng;
    s.rng = (keep ^ (drawSeed * 2654435761)) >>> 0;
    unitDef = rollDrawDef(s);
    s.rng = keep;
    if (!canStandOn(getDef(unitDef), cell)) unitDef = null;
  }
  if (unitDef) s.units.push({ id: s.nextId++, team: 0, def: unitDef, cell, slot: -1, cooldown: 0, born: s.round, keep: true });
  const gold0 = s.teams[0].coins * 100 + (s.teams[0].coinFrac ?? 0);
  const dmg0 = s.dmg.total[0];
  const own0 = unitDef ? (s.dmg.byDef[0][unitDef] ?? 0) : 0;
  let leak = 0;
  let leakAll = 0;
  let leakBoss = 0;
  let lasted = window;
  s.castleHp = 1e9;
  const len = GEO.paths[0].length;
  // w: the castle damage it would deal; wGot: if it gets through (주태: half for one he hit, only then)
  const prog = new Map<number, { p: number; w: number; wGot: number; boss: boolean }>();
  let alive = new Set<number>();
  const track = () => {
    const now = new Set<number>();
    for (const e of s.enemies) if (e.side === 0) now.add(e.id);
    // gone since the last tick at the road's end: it got through (counts whole)
    for (const id of alive) if (!now.has(id) && prog.get(id)!.p > 0.97) prog.get(id)!.p = 1;
    alive = now;
    for (const e of s.enemies) {
      if (e.side !== 0) continue;
      const w = e.leak ?? BALANCE.castle.damageByEnemyTier[e.tier];
      const wGot = w * (e.guarded && e.tier !== 'boss' ? 1 - BALANCE.skills.zhoutai.guard : 1);
      const o = prog.get(e.id);
      const pr = Math.min(1, e.dist / len);
      if (!o) prog.set(e.id, { p: pr, w, wGot, boss: isBossRound(s.round) });
      else ((o.p = Math.max(o.p, pr)), (o.wGot = Math.min(o.wGot, wGot)));
    }
  };
  while (s.round < r0 + window && s.phase === 'running') {
    for (const e of step(s, [])) {
      if (e.e === 'round' && ref[s.round]) {
        // the next round's wave as in the baseline (the RNG went its own way after the swap)
        s.nextCategory = ref[s.round].cat;
        s.nextWave = scaleWave(ref[s.round].wave, hpK);
      }
      if (e.e !== 'leak') continue;
      leakAll += e.damage;
      if (e.side !== 0) continue;
      leak += e.damage;
      if (isBossRound(s.round)) leakBoss += e.damage;
      if (leak >= BALANCE.castle.hp && lasted === window) lasted = s.round - r0 + s.roundTick / (BALANCE.rounds.seconds * TPS);
    }
    s.castleHp = 1e9;
    track();
  }
  let pressure = 0;
  let pressureBoss = 0;
  for (const o of prog.values()) {
    const v = o.p >= 1 ? o.wGot : o.p * o.w;
    pressure += v;
    if (o.boss) pressureBoss += v;
  }
  return {
    pressure,
    pressureBoss,
    leak,
    leakAll,
    leakBoss,
    lasted,
    hpLeft: Math.max(0, BALANCE.castle.hp - leak),
    dmg: s.dmg.total[0] - dmg0,
    own: unitDef ? (s.dmg.byDef[0][unitDef] ?? 0) - own0 : 0,
    gold: (s.teams[0].coins * 100 + (s.teams[0].coinFrac ?? 0) - gold0) / 100,
  };
}

// ---------------------------------------------------------------- workers

type Job =
  | { kind: 'snap'; seed: number; rounds: number[]; window: number }
  | { kind: 'swap'; key: string; snap: SimState; ref: WaveRef; cell: number; def: string | null; window: number; drawSeed?: number; hpK: number }
  | { kind: 'calib'; snap: SimState; ref: WaveRef; cell: number; window: number }
  | { kind: 'dummy'; name: string };

function runJob(j: Job): unknown {
  if (j.kind === 'snap') {
    const snaps = snapshots(j.seed, j.rounds);
    return Object.fromEntries(Object.entries(snaps).map(([r, snap]) => [r, { snap, ref: waveRef(snap, j.window) }]));
  }
  if (j.kind === 'dummy') return dummyGeneral(j.name);
  if (j.kind === 'calib') return calibrate(j.snap, j.cell, j.window, j.ref);
  return swapRun(j.snap, j.cell, j.def, j.window, j.ref, j.drawSeed, j.hpK);
}


async function pool<T>(jobs: Job[], label: string, env: NodeJS.ProcessEnv = process.env): Promise<T[]> {
  const n = Math.min(jobs.length, Math.max(1, availableParallelism() - 2));
  const out: T[] = new Array(jobs.length);
  let next = 0;
  let done = 0;
  const t0 = Date.now();
  await Promise.all(
    Array.from({ length: n }, () => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { swap: true }, execArgv: process.execArgv, env });
      return new Promise<void>((resolve, reject) => {
        const feed = () => {
          if (next >= jobs.length) {
            void w.terminate();
            resolve();
            return;
          }
          const i = next++;
          w.postMessage({ ...jobs[i], i });
        };
        w.on('message', (m: { i: number; r: T }) => {
          out[m.i] = m.r;
          if (++done % 50 === 0 || done === jobs.length) process.stderr.write(`${label} ${done}/${jobs.length} (${Math.round((Date.now() - t0) / 1000)} s)\n`);
          feed();
        });
        w.on('error', reject);
        feed();
      });
    }),
  );
  return out;
}

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};

async function main() {
  const mode = process.argv[2] ?? 'swap';
  const outFile = arg('out', '');
  if (mode === 'dummy') {
    const res = await pool<{ single: number; clump: number; boss: number }>(ALL.map((g) => ({ kind: 'dummy', name: g.name })), 'dummy');
    const rows = ALL.map((g, i) => ({ ...g, ...res[i] }));
    if (outFile) writeFileSync(outFile, JSON.stringify(rows, null, 1));
    for (const t of Object.keys(TIER_OF) as TierName[]) {
      console.log(`== ${t}`);
      for (const r of rows.filter((r) => r.tier === t)) console.log(`${r.name.padEnd(5)} single ${Math.round(r.single)} clump ${Math.round(r.clump)} boss ${Math.round(r.boss)}`);
    }
    return;
  }
  const seeds = Number(arg('seeds', '20'));
  const seed0 = Number(arg('seed0', '1'));
  const rounds = arg('rounds', '20,40,60').split(',').map(Number);
  const window = Number(arg('window', '10'));
  const only = arg('only', '') ? new Set(arg('only', '').split(',')) : null;
  const draws = Number(arg('draws', '6'));
  const snaps = await pool<Record<number, { snap: SimState; ref: WaveRef }>>(
    Array.from({ length: seeds }, (_, i) => ({ kind: 'snap', seed: seed0 + i, rounds, window })),
    'snapshots',
    { ...process.env, BAL_SET: '' }, // the boards as the game is now: only the tested slot uses BAL_SET values
  );
  // per board and tested slot: the HP factor of its window
  const slots: { si: number; round: number; tier: TierName; cell: number; was: string }[] = [];
  for (const [si, byRound] of snaps.entries())
    for (const round of rounds) {
      if (!byRound[round]) continue;
      for (const tier of Object.keys(TIER_OF) as TierName[]) slots.push({ si, round, tier, ...slotCell(byRound[round].snap, TIER_OF[tier]) });
    }
  // --kfrom a.json[,b.json]: the factors of an earlier run (same seeds), no calibration (quick trials of one general)
  const kFrom = new Map<string, number>();
  for (const f of arg('kfrom', '').split(',').filter(Boolean))
    for (const r of (JSON.parse(readFileSync(f, 'utf8')) as { rows: { round: number; seed: number; tier: string; hpK: number }[] }).rows) kFrom.set(`${r.seed - seed0}|${r.round}|${r.tier}`, r.hpK);
  const need = slots.filter((x) => !kFrom.has(`${x.si}|${x.round}|${x.tier}`));
  const ks = await pool<number>(
    need.map((x) => ({ kind: 'calib', snap: snaps[x.si][x.round].snap, ref: snaps[x.si][x.round].ref, cell: x.cell, window })),
    'calibrate',
    { ...process.env, BAL_SET: '' },
  );
  need.forEach((x, i) => kFrom.set(`${x.si}|${x.round}|${x.tier}`, ks[i]));
  const kOf = kFrom;
  const jobs: Job[] = [];
  const meta: { key: string; round: number; seed: number; tier: TierName; who: string; cell: number; was: string; hpK: number }[] = [];
  for (const [si, byRound] of snaps.entries()) {
    for (const round of rounds) {
      if (!byRound[round]) continue;
      const { snap, ref } = byRound[round];
      for (const tier of Object.keys(TIER_OF) as TierName[]) {
        if (only && !GENERALS[tier].some((g) => only.has(g.name))) continue; // --only: just the tiers of those
        const { cell, was } = slotCell(snap, TIER_OF[tier]);
        const hpK = kOf.get(`${si}|${round}|${tier}`)!;
        const add = (who: string, def: string | null, drawSeed?: number) => {
          meta.push({ key: `${round}|${si}|${tier}|${who}`, round, seed: seed0 + si, tier, who, cell, was, hpK });
          jobs.push({ kind: 'swap', key: `${round}|${si}|${tier}|${who}`, snap, ref, cell, def, window, drawSeed, hpK });
        };
        add('(empty)', null);
        for (const g of GENERALS[tier]) if (!only || only.has(g.name)) add(g.name, `g:${g.name}`);
        if (tier === 'rare') for (let d = 1; d <= draws; d++) add(`(draw${d})`, 'draw', d);
      }
    }
  }
  const res = await pool<SwapResult>(jobs, 'swap');
  const rows = meta.map((m, i) => ({ ...m, ...res[i] }));
  if (outFile) writeFileSync(outFile, JSON.stringify({ seeds, seed0, rounds, window, rows }, null, 0));
  console.log(`${rows.length} runs written${outFile ? ` to ${outFile}` : ''}`);
}

if (!isMainThread && (workerData as { swap?: boolean })?.swap) {
  parentPort!.on('message', (j: Job & { i: number }) => parentPort!.postMessage({ i: j.i, r: runJob(j) }));
} else if (isMainThread) {
  void main();
}
