// General reveal announcements, the pure part (DOM-free, tested in Node): which sim events reveal a general, and
// how a burst of them becomes a short queue. Driven only by sim events, so every client (players and spectators)
// plans the same announcements; nothing goes over the network. Shown by src/game/announce.ts.

import { FIRST_GENERAL_TIER, GENERALS, TIERS } from '../../config/balance';
import { GENERAL_QUOTES } from '../../config/generalQuotes';
import { getDef, type SimEvent, type TeamId } from '../sim';
import { td, tt } from '../i18n';

export const RARE = FIRST_GENERAL_TIER; // 3
export const LEGEND = FIRST_GENERAL_TIER + 1; // 4
export const ANCIENT = FIRST_GENERAL_TIER + 2; // 5

/** A general obtained by a draw or a merge. */
export interface Reveal {
  team: TeamId;
  def: string; // unit def key ("g:<name>")
  tier: number;
}

/** One announcement: a rare banner (one or more rares of one team), a legend band or an ancient reveal. */
export interface Announce {
  kind: 'rare' | 'legend' | 'ancient';
  team: TeamId;
  defs: string[];
  ms: number;
}

export const ANNOUNCE_MS = {
  rare: 2000,
  legend: 3000,
  ancient: 4000,
  short: { rare: 1200, legend: 1800, ancient: 2500 },
  batchMax: 8000, // a burst (big merge) plays in at most this long ...
  min: { rare: 1000, legend: 1500, ancient: 2200 }, // ... without shortening any item below this
};

export function revealsFromEvents(ev: SimEvent[]): Reveal[] {
  const out: Reveal[] = [];
  for (const e of ev) {
    if (e.e !== 'draw' && e.e !== 'merge') continue;
    const key = e.e === 'draw' ? e.def : e.to;
    const tier = getDef(key).tier;
    if (tier >= RARE) out.push({ team: e.team, def: key, tier });
  }
  return out;
}

/**
 * A burst (the reveals of one tick, e.g. a 합성 row) as a queue: per team, all rares in one banner first, then each
 * legend, then each ancient (the biggest last). Durations shrink to keep the whole burst near batchMax.
 */
export function planAnnouncements(reveals: Reveal[], short = false): Announce[] {
  const dur = short ? ANNOUNCE_MS.short : ANNOUNCE_MS;
  const out: Announce[] = [];
  for (const team of [...new Set(reveals.map((r) => r.team))].sort((a, b) => a - b) as TeamId[]) {
    const mine = reveals.filter((r) => r.team === team);
    const rares = mine.filter((r) => r.tier === RARE).map((r) => r.def);
    if (rares.length) out.push({ kind: 'rare', team, defs: rares, ms: dur.rare });
    for (const r of mine.filter((x) => x.tier === LEGEND)) out.push({ kind: 'legend', team, defs: [r.def], ms: dur.legend });
    for (const r of mine.filter((x) => x.tier >= ANCIENT)) out.push({ kind: 'ancient', team, defs: [r.def], ms: dur.ancient });
  }
  const total = out.reduce((a, x) => a + x.ms, 0);
  if (total > ANNOUNCE_MS.batchMax) {
    const k = ANNOUNCE_MS.batchMax / total;
    for (const x of out) x.ms = Math.max(ANNOUNCE_MS.min[x.kind], Math.round(x.ms * k));
  }
  return out;
}

/** Fold a new rare banner into one still waiting in the queue (same team), so rares never stack up. */
export function enqueue(queue: Announce[], items: Announce[]) {
  for (const it of items) {
    const waiting = it.kind === 'rare' ? queue.find((q) => q.kind === 'rare' && q.team === it.team) : undefined;
    if (waiting) waiting.defs.push(...it.defs);
    else queue.push(it);
  }
}

/** "희귀 장수 3명: 하후돈, 허저, 감녕" or "하후돈" for one. */
export function rareTitle(defs: string[]): string {
  const names = defs.map((d) => td(getDef(d).name));
  return names.length > 1 ? tt`희귀 장수 ${names.length}명: ${names.join(', ')}` : names[0];
}

export function quoteOf(def: string) {
  const id = getDef(def).skill;
  return id ? GENERAL_QUOTES[id] : undefined;
}

const TIER_KO: Record<string, string> = { rare: '희귀', legend: '전설', ancient: '고대' };

/** docs/generals-quotes.md (scripts/gen-quotes-doc.ts). */
export function quotesDoc(): string {
  const rows: string[] = [
    '# 장수 등장 대사',
    '',
    '장수를 얻을 때(뽑기·합성) 방 안의 모두에게 보이는 한 줄. 출처: 『삼국연의』(毛宗崗本, 퍼블릭 도메인); 조선·일본 장수는 각국 역사(이순신은 1597년 장계)와 전승을 바탕으로 직접 쓴 글.',
    '한국어는 원문을 직접 옮긴 것입니다(출간된 한국어 번역을 쓰지 않음). 漢文이 없는 줄은 소설·역사가 전하는 장면을 바탕으로 쓴 것입니다.',
    '고칠 곳: `config/generalQuotes.ts` → `npx tsx scripts/gen-quotes-doc.ts`.',
    '',
  ];
  for (let tier = TIERS.length - 1; tier >= FIRST_GENERAL_TIER; tier--) {
    const name = TIERS[tier] as 'rare' | 'legend' | 'ancient';
    rows.push(`## ${TIER_KO[name]}`, '', '| 장수 | 대사 | 漢文 | 출처 |', '|---|---|---|---|');
    for (const g of GENERALS[name]) {
      const q = GENERAL_QUOTES[g.id];
      rows.push(`| ${g.name} | ${q.ko} | ${q.han ?? '(장면)'} | ${q.src} |`);
    }
    rows.push('');
  }
  return rows.join('\n');
}
