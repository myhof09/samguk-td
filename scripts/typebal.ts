// Unit-type balance probe (read-only): mono-type bots vs mixed, shared seeds. npm: npx tsx scripts/typebal.ts [--games 20]
// --assist: also the 기여 피해량 table of the mixed games (scripts/assistlib.ts)
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { BALANCE, CATEGORIES, type Category } from '../config/balance';
import { botCommand, smartBotCommand, createSim, step, TPS, type Command, type Enemy } from '../src/sim';
import { assistMerge, assistStart, assistTake, printAssist, type AssistSnap } from './assistlib';

const R = BALANCE.rounds.total;
interface Res { assist?: AssistSnap; round: number; won: boolean; dealt: number[]; leak: number[]; bossSec: number[]; spawn: number[]; leaked: number[]; alive: number[]; aliveN: number[]; cnt: number[] }

function play(seed: number, only?: Category): Res {
  const s = createSim(seed);
  const dealt = new Array(R + 2).fill(0), leak = new Array(R + 2).fill(0);
  const bossSec = new Array(R + 2).fill(-1);
  const spawn = new Array(5).fill(0), leaked = new Array(5).fill(0), alive = new Array(5).fill(0), aliveN = new Array(5).fill(0);
  const seen = new Map<number, { e: Enemy; t0: number }>();
  const bossStart = new Map<number, number>();
  const maxTicks = (BALANCE.rounds.prepSeconds + R * BALANCE.rounds.seconds + 600) * TPS;
  while ((s.phase === 'prep' || s.phase === 'running') && s.tick < maxTicks) {
    const cmds: Command[] = [];
    if (s.tick % 5 === 0) for (const team of [0, 1] as const) { const c = (process.env.BOT === 'naive' ? botCommand : smartBotCommand)(s, team, team === 0 ? 1 : 2, only); if (c) cmds.push(c); }
    const ev = step(s, cmds);
    if (process.env.IMMORTAL) { s.castleHp = 100_000; if ((s.phase as string) === 'lost') s.phase = 'running'; }
    for (const e of ev) {
      if (e.e === 'leak') leak[s.round] += e.damage;
      else if (e.e === 'dmg') dealt[s.round] += e.dealt;
      else if (e.e === 'kill' && e.tier === 'boss') { const t0 = bossStart.get(s.round); if (t0 !== undefined && bossSec[s.round] < 0) bossSec[s.round] = (s.tick - t0) / TPS; }
    }
    const cur = new Set<number>();
    for (const e of s.enemies) {
      cur.add(e.id);
      if (!seen.has(e.id)) { seen.set(e.id, { e, t0: s.tick }); spawn[CATEGORIES.indexOf(e.category)]++; if (e.tier === 'boss' && !bossStart.has(s.round)) bossStart.set(s.round, s.tick); }
    }
    for (const [id, v] of seen) if (!cur.has(id)) {
      const i = CATEGORIES.indexOf(v.e.category);
      if (v.e.hp > 0) leaked[i]++; else { alive[i] += (s.tick - v.t0) / TPS; aliveN[i]++; }
      seen.delete(id);
    }
  }
  const cnt = new Array(5).fill(0);
  return { round: s.round, won: s.phase === 'won', dealt, leak, bossSec, spawn, leaked, alive, aliveN, cnt };
}

if (!isMainThread && (workerData as any)?.typebal) {
  const { seeds, only, assist } = workerData as { seeds: number[]; only?: Category; assist?: boolean };
  if (assist) assistStart();
  parentPort!.postMessage(seeds.map((sd) => ({ ...play(sd, only), ...(assist ? { assist: assistTake() } : {}) })));
} else if (isMainThread) {
  const a = process.argv.slice(2);
  const games = a.includes('--games') ? Number(a[a.indexOf('--games') + 1]) : 20;
  const assist = a.includes('--assist');
  const nw = Math.min(Math.max(1, availableParallelism() - 2), games);
  const self = fileURLToPath(import.meta.url);
  const run = (only?: Category) => Promise.all(Array.from({ length: nw }, (_, w) => {
    const seeds: number[] = []; for (let i = w; i < games; i += nw) seeds.push(1 + i);
    return new Promise<Res[]>((res, rej) => { const wk = new Worker(self, { workerData: { typebal: true, seeds, only, assist: assist && !only }, execArgv: process.execArgv }); wk.once('message', res); wk.once('error', rej); });
  })).then((p) => p.flat());
  const avg = (x: number[]) => x.reduce((p, c) => p + c, 0) / Math.max(1, x.length);
  const out: Record<string, any> = {};
  const t0 = performance.now();
  for (const k of ['mixed', ...CATEGORIES] as const) {
    const r = await run(k === 'mixed' ? undefined : k);
    if (assist && k === 'mixed') printAssist(assistMerge(r.map((x) => x.assist)), `기여 피해량: 혼합 봇 ${r.length}판`);
    const at = (n: number) => { const g = r.filter((x) => x.round >= n); return { dmg: avg(g.map((x) => x.dealt[n])), leak: avg(g.map((x) => x.leak[n])), reach: g.length / r.length }; };
    const boss: Record<number, string> = {};
    for (let b = 10; b <= 100; b += 10) { const ks = r.map((x) => x.bossSec[b]).filter((v) => v >= 0); boss[b] = ks.length ? `${avg(ks).toFixed(0)}s(${ks.length})` : '-'; }
    out[k] = {
      round: avg(r.map((x) => x.round)), win: r.filter((x) => x.won).length, at10: at(10), at30: at(30), at50: at(50), at80: at(80), boss,
      leakPct: CATEGORIES.map((_, i) => r.reduce((p, x) => p + x.leaked[i], 0) / Math.max(1, r.reduce((p, x) => p + x.spawn[i], 0))),
      ttk: CATEGORIES.map((_, i) => r.reduce((p, x) => p + x.alive[i], 0) / Math.max(1, r.reduce((p, x) => p + x.aliveN[i], 0))),
    };
    console.error(`${k} done ${((performance.now() - t0) / 1000).toFixed(0)}s`);
  }
  console.log(JSON.stringify(out, null, 1));
}
