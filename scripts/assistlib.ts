// 기여 피해량 for the balance scripts (src/sim ASSIST: analysis only, never in a game): switch it on, take a snapshot
// per game / run, add snapshots up, print per general: direct field DPS, contribution DPS and the sum.
import { ASSIST, getDef, TPS } from '../src/sim';

export type AssistSnap = { direct: [string, number][]; assist: [string, number][]; field: [string, number][] };

/** Start counting (clears what was counted). */
export function assistStart() {
  ASSIST.on = true;
  ASSIST.direct.clear();
  ASSIST.assist.clear();
  ASSIST.field.clear();
}

/** What was counted since assistStart, and start again. */
export function assistTake(): AssistSnap {
  const snap: AssistSnap = { direct: [...ASSIST.direct], assist: [...ASSIST.assist], field: [...ASSIST.field] };
  ASSIST.direct.clear();
  ASSIST.assist.clear();
  ASSIST.field.clear();
  return snap;
}

export function assistMerge(snaps: (AssistSnap | undefined)[]): AssistSnap {
  const add = (k: keyof AssistSnap) => {
    const m = new Map<string, number>();
    for (const s of snaps) for (const [d, v] of s?.[k] ?? []) m.set(d, (m.get(d) ?? 0) + v);
    return [...m];
  };
  return { direct: add('direct'), assist: add('assist'), field: add('field') };
}

export interface AssistRow { key: string; name: string; tier: number; direct: number; assist: number; total: number; share: number }

/** Per general (generals only): DPS while on the field. direct / assist / total, share = assist / total. */
export function assistRows(snap: AssistSnap, minFieldSec = 30): AssistRow[] {
  const d = new Map(snap.direct), a = new Map(snap.assist), f = new Map(snap.field);
  const rows: AssistRow[] = [];
  for (const [key, ticks] of f) {
    if (!key.startsWith('g:') || ticks / TPS < minFieldSec) continue;
    const sec = ticks / TPS, direct = (d.get(key) ?? 0) / sec, assist = (a.get(key) ?? 0) / sec;
    rows.push({ key, name: getDef(key).name, tier: getDef(key).tier, direct, assist, total: direct + assist, share: assist / Math.max(1e-9, direct + assist) });
  }
  return rows.sort((x, y) => y.total - x.total);
}

const k = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toFixed(0));

/** The table: per tier, every general's direct / 기여 / 합계 DPS and how far each is from the tier average (direct and sum). */
export function printAssist(snap: AssistSnap, title = '기여 피해량 (직접 + 기여, 필드에 있는 동안의 초당 피해)') {
  const rows = assistRows(snap);
  console.log(`\n== ${title}`);
  for (const tier of [...new Set(rows.map((r) => r.tier))].sort((x, y) => y - x)) {
    const t = rows.filter((r) => r.tier === tier);
    const avgD = t.reduce((s, r) => s + r.direct, 0) / t.length, avgT = t.reduce((s, r) => s + r.total, 0) / t.length;
    console.log(`-- tier ${tier}: average direct ${k(avgD)}/s, direct+기여 ${k(avgT)}/s`);
    console.log(`   ${'장수'.padEnd(10)} ${'직접'.padStart(8)} ${'기여'.padStart(8)} ${'합계'.padStart(8)}  기여%  직접 vs 평균  합계 vs 평균`);
    for (const r of t)
      console.log(`   ${r.name.padEnd(10)} ${k(r.direct).padStart(8)} ${k(r.assist).padStart(8)} ${k(r.total).padStart(8)}  ${(r.share * 100).toFixed(0).padStart(4)}%  ${((r.direct / avgD - 1) * 100).toFixed(0).padStart(9)}%  ${((r.total / avgT - 1) * 100).toFixed(0).padStart(9)}%`);
  }
}
