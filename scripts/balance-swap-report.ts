// Tables for the generals balance pass (scripts/balance-swap.ts results; several files are merged, e.g. a re-run
// with more seeds for the borderline ones).
//   npx tsx scripts/balance-swap-report.ts a.json [b.json ...] [--dummy dummy.json] [--md out.md]
// Score = the share of the empty slot's pressure the general removes (same board, same waves), averaged over boards;
// 손견 / 노숙 add their extra gold (vs the tier's median gold on that board) x what a random draw removes per gold.
// vs the tier median: outlier beyond +-15%; within 5 points of that line = 애매함 (borderline: re-run first).

import { readFileSync, writeFileSync } from 'node:fs';
import { GENERALS } from '../config/balance';
import type { SwapResult } from './balance-swap';

type Row = SwapResult & { round: number; seed: number; tier: 'rare' | 'legend' | 'ancient'; who: string; hpK: number };
const files = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
const opt = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : '';
};
const rows: Row[] = files.flatMap((f) => (JSON.parse(readFileSync(f, 'utf8')) as { rows: Row[] }).rows);
const board = (r: Row) => `${r.round}|${r.seed}|${r.tier}`;
const byBoard = new Map<string, Row[]>();
for (const r of rows) {
  const k = board(r);
  if (!byBoard.has(k)) byBoard.set(k, []);
  const list = byBoard.get(k)!;
  if (!list.some((x) => x.who === r.who)) list.push(r); // a board run twice (merged files): once
}
const median = (a: number[]) => {
  const b = [...a].sort((x, y) => x - y);
  return b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2;
};
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const ECON = new Set(['손견', '노숙']);

// what one gold is worth on each board: a random draw's share removed / the draw cost (rare-slot boards hold the draws)
const goldValue = new Map<string, number>();
for (const [k, list] of byBoard) {
  const empty = list.find((r) => r.who === '(empty)');
  const draws = list.filter((r) => r.who.startsWith('(draw'));
  if (!empty || !draws.length) continue;
  goldValue.set(k.split('|').slice(0, 2).join('|'), mean(draws.map((d) => (empty.pressure - d.pressure) / empty.pressure)) / 5);
}

/** Each board's median score of the tier (the paired reference). */
function boardMedians(tier: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const [k, list] of byBoard) {
    if (!k.endsWith(`|${tier}`)) continue;
    const empty = list.find((r) => r.who === '(empty)');
    if (!empty) continue;
    const vs = list.filter((r) => !r.who.startsWith('(')).map((r) => (empty.pressure - r.pressure) / empty.pressure);
    if (vs.length) out.set(k, median(vs));
  }
  return out;
}

interface Stat {
  name: string;
  tier: string;
  n: number;
  score: number; // mean share removed (+ gold value for the economy generals)
  se: number;
  dev: number; // vs the tier median, paired by board: mean(score) / mean(board medians) - 1
  devSe: number;
  byRound: Record<number, number>;
  boss: number; // boss rounds only: share of the boss rounds' pressure removed
  goldBonus: number;
  lasted: number;
  hpLeft: number;
  dmg: number;
}
const stats: Stat[] = [];
for (const tier of ['rare', 'legend', 'ancient'] as const) {
  const meds = boardMedians(tier);
  for (const g of GENERALS[tier]) {
    const per: { v: number; med: number; round: number; boss: number; gold: number; r: Row }[] = [];
    for (const [k, list] of byBoard) {
      if (!k.endsWith(`|${tier}`)) continue;
      const empty = list.find((r) => r.who === '(empty)');
      const me = list.find((r) => r.who === g.name);
      if (!empty || !me) continue;
      let gold = 0;
      if (ECON.has(g.name)) {
        const others = list.filter((r) => !r.who.startsWith('(') && !ECON.has(r.who)).map((r) => r.gold);
        gold = Math.max(0, me.gold - median(others)) * (goldValue.get(k.split('|').slice(0, 2).join('|')) ?? 0);
      }
      per.push({
        v: (empty.pressure - me.pressure) / empty.pressure + gold,
        med: meds.get(k) ?? 0,
        round: me.round,
        boss: empty.pressureBoss > 0 ? (empty.pressureBoss - me.pressureBoss) / empty.pressureBoss : 0,
        gold,
        r: me,
      });
    }
    if (!per.length) continue;
    const vs = per.map((p) => p.v);
    const m = mean(vs);
    const sd = Math.sqrt(mean(vs.map((v) => (v - m) ** 2)));
    const byRound: Record<number, number> = {};
    for (const rd of [...new Set(per.map((p) => p.round))]) byRound[rd] = mean(per.filter((p) => p.round === rd).map((p) => p.v));
    const mm = mean(per.map((p) => p.med));
    const ds = per.map((p) => p.v - p.med);
    const dmn = mean(ds);
    stats.push({
      name: g.name,
      tier,
      n: per.length,
      score: m,
      se: sd / Math.sqrt(per.length),
      dev: m / mm - 1,
      devSe: Math.sqrt(mean(ds.map((d) => (d - dmn) ** 2))) / Math.sqrt(per.length) / mm,
      byRound,
      boss: mean(per.map((p) => p.boss)),
      goldBonus: mean(per.map((p) => p.gold)),
      lasted: mean(per.map((p) => p.r.lasted)),
      hpLeft: mean(per.map((p) => p.r.hpLeft)),
      dmg: mean(per.map((p) => p.r.dmg)),
    });
  }
}

const dummy = opt('dummy') ? (JSON.parse(readFileSync(opt('dummy'), 'utf8')) as { name: string; single: number; clump: number; boss: number }[]) : [];
const TIER_KO = { rare: '희귀', legend: '전설', ancient: '고대' } as Record<string, string>;
const pct = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(0)}%`;
let md = '';
for (const tier of ['rare', 'legend', 'ancient']) {
  const list = stats.filter((s) => s.tier === tier).sort((a, b) => b.dev - a.dev);
  const med = median(list.map((s) => s.score));
  const dm = (k: 'single' | 'clump' | 'boss') => median(dummy.filter((d) => list.some((s) => s.name === d.name)).map((d) => d[k]));
  const bossMed = median(list.map((s) => s.boss));
  md += `\n### ${TIER_KO[tier]} (${list.length}명) — 중앙값: 압박 ${(med * 100).toFixed(1)}% 감소 (판 ${list[0]?.n ?? 0}개)\n\n`;
  md += `| 장수 | 교체 점수 | 중앙값 대비 (±오차) | 판정 | R20 / R40 / R60 | 보스 라운드 | 성 체력 남음 | 더미 단일 / 밀집 / 보스 |\n|---|---|---|---|---|---|---|---|\n`;
  for (const s of list) {
    const d = s.dev;
    const verdict = Math.abs(d) > 0.2 ? (d > 0 ? '**과강**' : '**과약**') : Math.abs(d) >= 0.1 ? '애매함' : '';
    const dd = dummy.find((x) => x.name === s.name);
    const rel = (k: 'single' | 'clump' | 'boss') => (dd ? pct(dd[k] / dm(k) - 1) : '-');
    md += `| ${s.name} | ${(s.score * 100).toFixed(1)}% ±${(s.se * 100).toFixed(1)}${s.goldBonus ? ` (금 +${(s.goldBonus * 100).toFixed(1)})` : ''} | ${pct(d)} ±${(s.devSe * 100).toFixed(0)} | ${verdict} | ${[20, 40, 60].map((r) => (s.byRound[r] !== undefined ? (s.byRound[r] * 100).toFixed(1) : '-')).join(' / ')} | ${pct(s.boss / bossMed - 1)} | ${s.hpLeft.toFixed(0)} | ${rel('single')} / ${rel('clump')} / ${rel('boss')} |\n`;
  }
}
console.log(md);
if (opt('md')) writeFileSync(opt('md'), md);
