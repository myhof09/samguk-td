// End-of-game summary screen: header (mode, round, time, result, against my own average), MVP, damage ranking, DPS graph
// per round (boss rounds marked) and a few highlights. Everything comes from this device: the finished sim, the per-round
// rows of GameStats (src/game/gamestats.ts) and a small history of earlier games kept in localStorage (no request).

import { BALANCE } from '../../config/balance';
import { getDef, isBossRound, TPS, type SimState } from '../sim';
import { fmtDmg } from './fmt';
import { TEAM_NAME } from './teams';
import { RECORDS } from '../net/records';
import type { GameStats } from './gamestats';
import { diffBadge } from './difficulty';
import { t, td, tt } from '../i18n';
export const soldiersLabel = () => t('병사 전체'); // (the loops below name their team `t`)

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export interface SummaryInfo {
  mode: string; // 2인 협동 / 4인 협동 / 2인 경쟁 / 1인 플레이 / 혼자 연습
  me: number; // my team (-1: watching: team 0 is shown)
  round: number;
  result: { text: string; good: boolean };
  names?: string[]; // player names by team
}

export interface RankRow {
  team: number;
  key: string; // def key ('' = all soldiers together)
  name: string;
  dmg: number;
  share: number; // of the team's damage, 0..1
  kills?: number; // (게임 상세: not kept)
  copies?: number; // generals: how many stand on the field at the end
  fdps?: number; // generals: 필드 DPS, damage / seconds its copies stood on the field (undefined: no field time known)
}

export interface Summary {
  head: { mode: string; round: number; clock: string; result: { text: string; good: boolean }; vs: string; easy?: boolean };
  mvp: (RankRow & { tier: number }) | null;
  rows: RankRow[];
  chart: { teams: number[]; series: number[][]; rounds: number[]; boss: number[] };
  lines: string[];
  line?: { key: string; name: string; n: number; tier: number }[]; // 게임 상세: the generals on the field at the end
  aug?: boolean; // 증강 개인: one general - no 장수별 피해량 / 최종 배치 (always 100%), its numbers in the MVP card
}

const HIST = 'samguk-gamehist';
interface Past {
  mode: string;
  dmg: number;
  at: number;
}

function readHist(): Past[] {
  try {
    const v = JSON.parse(localStorage.getItem(HIST) ?? '[]') as Past[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** "내 평균 대비 +12%" from the games of this mode kept on this device; then this game is added to them (30 kept). */
export function vsMyAverage(mode: string, dmg: number, save = true): string {
  const hist = readHist();
  const same = hist.filter((h) => h.mode === mode && h.dmg > 0);
  let text = t('첫 기록이에요 (다음 판부터 내 평균과 비교해요)');
  if (same.length) {
    const avg = same.reduce((a, h) => a + h.dmg, 0) / same.length;
    const d = Math.round((dmg / avg - 1) * 100);
    text = tt`내 평균(${same.length}판) 대비 ${d >= 0 ? '+' : ''}${d}%`;
  }
  if (save) {
    try {
      localStorage.setItem(HIST, JSON.stringify([...hist, { mode, dmg, at: Date.now() }].slice(-30)));
    } catch {
      /* storage blocked */
    }
  }
  return text;
}

/** Game time (the sim's seconds: 1.3x real time, 2배속 2.6x), labelled as such - not the real time played. */
export const gameClock = (sec: number) => tt`게임 시간 ${Math.floor(sec / 60)}분 ${String(Math.floor(sec) % 60).padStart(2, '0')}초`;
const clock = (ticks: number) => gameClock(Math.floor(ticks / TPS));
/** Past round 90 (the record's CLEAR), then the castle fell before the conquest: a defeat, the clear noted. */
export const clearedLoss = () => tt`패배 (${BALANCE.rounds.recordClearRound}라운드 클리어)`;

/** The numbers of the screen. `save`: add this game to the local history (once). */
export function buildSummary(s: SimState, stats: GameStats, info: SummaryInfo, save = true): Summary {
  const me = info.me >= 0 && info.me < s.teams.length ? info.me : 0;
  const coop = s.mode !== 'vs'; // 2인 경쟁: only my own generals (the opponent's are theirs)
  const teams = coop ? s.teams.map((_, t) => t).sort((a, b) => (a === me ? -1 : b === me ? 1 : a - b)) : [me];
  const rows: RankRow[] = [];
  for (const t of teams) {
    const total = s.dmg.total[t] || 1;
    let soldiers = 0;
    let soldierKills = 0;
    const copies: Record<string, number> = {};
    for (const u of s.units) if (u.team === t && u.cell >= 0) copies[u.def] = (copies[u.def] ?? 0) + 1;
    for (const [key, dmg] of Object.entries(s.dmg.byDef[t])) {
      if (!key.startsWith('g:')) {
        soldiers += dmg;
        continue;
      }
      const sec = (s.dmg.field?.[t]?.[key] ?? 0) / TPS;
      rows.push({ team: t, key, name: td(getDef(key)?.name) ?? key, dmg, share: dmg / total, kills: stats.killsBy[t]?.[key] ?? 0, copies: copies[key] ?? 0, ...(sec >= 1 ? { fdps: dmg / sec } : {}) });
    }
    for (const [key, n] of Object.entries(stats.killsBy[t] ?? {})) if (!key.startsWith('g:')) soldierKills += n;
    if (soldiers > 0) rows.push({ team: t as never, key: '', name: soldiersLabel(), dmg: soldiers, share: soldiers / total, kills: soldierKills });
  }
  rows.sort((a, b) => b.dmg - a.dmg);
  const mineG = rows.find((r) => r.team === me && r.key);
  const mvp = mineG ? { ...mineG, tier: getDef(mineG.key).tier } : null;

  const all = stats.all(s);
  const chart = { teams, series: teams.map((t) => all.map((r) => r.dmg[t] / Math.max(1, r.ticks / TPS))), rounds: all.map((r) => r.r), boss: all.filter((r) => isBossRound(r.r)).map((r) => r.r) };

  const lines: string[] = [];
  const hit = stats.hit[me];
  if (hit) lines.push(tt`최고의 한 방: ${esc(td(getDef(hit.by)?.name) ?? hit.by)} ${fmtDmg(hit.dealt)} (${hit.round}라운드)`);
  const topKill = Object.entries(stats.killsBy[me] ?? {})
    .filter(([k]) => k.startsWith('g:'))
    .sort((a, b) => b[1] - a[1])[0];
  if (topKill) lines.push(tt`최다 처치: ${esc(td(getDef(topKill[0])?.name) ?? topKill[0])} ${topKill[1].toLocaleString('ko-KR')}마리`);
  const sets = stats.sets[me].size + stats.combos[me].size;
  const parts = [sets ? tt`조합 ${sets}가지` : '', stats.realms[me].size ? tt`진영 통일 ${stats.realms[me].size}번` : '', stats.awakened[me].size ? tt`무기 각성 ${stats.awakened[me].size}명` : ''].filter(Boolean);
  lines.push(parts.length ? tt`발동: ${parts.join(' · ')}` : t('발동한 조합이나 진영 통일은 없었어요'));
  const hp = s.castles ? s.castles[me] : s.castleHp;
  lines.push(tt`성 체력: ${Math.max(0, hp)}/${BALANCE.castle.hp} (잃은 체력 ${all.reduce((a, r) => a + (r.leak[me] ?? 0), 0)})`);
  lines.push(stats.boss[me] ? tt`첫 보스 처치: ${stats.boss[me]}라운드` : t('보스는 아직 못 잡았어요'));

  const myDmg = s.dmg.total[me];
  return { head: { mode: info.mode, easy: !!s.easy, round: info.round, clock: clock(s.tick), result: info.result, vs: vsMyAverage(info.mode, myDmg, save && info.round >= RECORDS.minRounds) }, mvp, rows, chart, lines, ...(s.ag ? { aug: true } : {}) };
}

const TIER_COLOR = [0, 1, 2, 3, 4, 5].map((i) => `var(--tier-${i})`); // the shared grade colours (src/style.css GRADE COLOURS)

/** The line chart: one polyline per shown team, dashed marks at boss rounds. */
function chartSvg(c: Summary['chart']): string {
  const W = 260;
  const H = 96;
  const L = 34;
  const B = 14;
  const T = 6;
  const n = c.rounds.length;
  const vals = c.series.flat().filter((v) => Number.isFinite(v));
  if (!n || !vals.length || Math.max(...vals) <= 0) return t('<p class="dim small sempty">라운드별 피해 기록이 없어요</p>');
  const max = Math.max(1, ...vals);
  const x = (i: number) => (n === 1 ? (L + W - 4) / 2 : L + (i / (n - 1)) * (W - L - 4)); // (1 round: one point in the middle)
  const y = (v: number) => H - B - (v / max) * (H - B - T);
  const pt = (v: number, i: number) => `${x(i).toFixed(1)},${y(Number.isFinite(v) ? v : 0).toFixed(1)}`;
  const lines = c.series.map((ser, k) => (n === 1 ? `<circle class="sc${c.teams[k]}" cx="${x(0).toFixed(1)}" cy="${y(ser[0] || 0).toFixed(1)}" r="2.5"/>` : `<polyline class="sc${c.teams[k]}" fill="none" stroke-width="1.8" stroke-linejoin="round" points="${ser.map(pt).join(' ')}"/>`)).join('');
  const bosses = c.boss.map((r) => `<line class="sboss" x1="${x(c.rounds.indexOf(r)).toFixed(1)}" x2="${x(c.rounds.indexOf(r)).toFixed(1)}" y1="${T}" y2="${H - B}"/>`).join('');
  const ticks = [...new Set([0, Math.floor((n - 1) / 2), n - 1])].map((i) => `<text x="${x(i).toFixed(1)}" y="${H - 2}" text-anchor="middle">${c.rounds[i]}R</text>`).join('');
  return tt`<svg class="schart" viewBox="0 0 ${W} ${H}" role="img" aria-label="라운드별 초당 피해량">
    <line class="saxis" x1="${L}" x2="${W - 4}" y1="${H - B}" y2="${H - B}"/><line class="saxis" x1="${L}" x2="${L}" y1="${T}" y2="${H - B}"/>
    <text x="${L - 3}" y="${T + 7}" text-anchor="end">${fmtDmg(max)}</text><text x="${L - 3}" y="${H - B}" text-anchor="end">0</text>
    ${bosses}${lines}${ticks}</svg>`;
}

let sortSeq = 0;

/** The screen's inner HTML (the portrait canvas is drawn by the caller: canvas#smvp). */
export function summaryHtml(m: Summary, names?: string[]): string {
  const nm = (t: number) => (names?.[t] ? ` ${esc(names[t])}` : '');
  const max = Math.max(1, ...m.rows.map((r) => r.dmg));
  const list = (rows: RankRow[]) =>
    rows
      .map(
          (r) =>
            tt`<div class="srow"><i class="sdot sc${r.team}" title="${TEAM_NAME[r.team]}${nm(r.team)}"></i><span class="snm">${esc(r.name)}${r.copies ? ` <small class="scopy">×${r.copies}</small>` : ''}</span><span class="sbar"><span class="sc${r.team}" style="width:${Math.max(2, (r.dmg / max) * 100).toFixed(1)}%"></span></span><b>${fmtDmg(r.dmg)}</b><small>${(r.share * 100).toFixed(0)}%</small><small>${r.kills !== undefined ? tt`처치 ${r.kills.toLocaleString('ko-KR')}` : ''}</small><small class="sfdps" title="${t('필드 DPS: 피해량 ÷ 필드에 있던 시간 (마리 수 합산)')}">${r.fdps ? tt`필드 ${fmtDmg(r.fdps)}/초` : ''}</small></div>`,
        )
        .join('');
  // 총 피해량 / 필드 DPS: two orders of the same rows, a radio pair picks one (no script)
  const id = `ssort${++sortSeq}`;
  const byDps = [...m.rows].sort((a, b) => (b.fdps ?? -1) - (a.fdps ?? -1) || b.dmg - a.dmg);
  const rank = m.rows.length
    ? m.rows.some((r) => r.fdps)
      ? tt`<input type="radio" name="${id}" id="${id}a" class="ssort" checked><input type="radio" name="${id}" id="${id}b" class="ssort"><span class="ssortbtns"><label class="wbtn sm" for="${id}a">총 피해량</label><label class="wbtn sm" for="${id}b">필드 DPS</label></span><div class="srows sbydmg">${list(m.rows)}</div><div class="srows sbydps">${list(byDps)}</div>`
      : `<div class="srows">${list(m.rows)}</div>`
    : t('<p class="dim small">피해 기록이 없어요</p>');
  const lineup = m.line?.length
    ? tt`<section class="sbox sline"><h3>최종 배치</h3><div class="slineup">${m.line.map((g) => `<span class="slg ptier-${g.tier}">${esc(g.name)}${g.n > 1 ? ` <b>×${g.n}</b>` : ''}</span>`).join('')}</div></section>`
    : '';
  const mvp = m.mvp && m.aug
    ? tt`<canvas id="smvp" width="128" height="128" style="border-color:${TIER_COLOR[m.mvp.tier] ?? '#888'}"></canvas>
       <div class="mvptxt"><small>MVP</small><b>${esc(m.mvp.name)}</b><span>총 피해량 ${fmtDmg(m.mvp.dmg)}</span><span>필드 DPS ${m.mvp.fdps ? `${fmtDmg(m.mvp.fdps)}/초` : '-'}</span><span>처치 ${m.mvp.kills !== undefined ? m.mvp.kills.toLocaleString('ko-KR') : '-'}</span></div>`
    : m.mvp
    ? tt`<canvas id="smvp" width="128" height="128" style="border-color:${TIER_COLOR[m.mvp.tier] ?? '#888'}"></canvas>
       <div class="mvptxt"><small>MVP</small><b>${esc(m.mvp.name)}</b><span>피해 ${fmtDmg(m.mvp.dmg)} · ${(m.mvp.share * 100).toFixed(0)}%</span><span>처치 ${m.mvp.kills !== undefined ? m.mvp.kills.toLocaleString('ko-KR') : '-'}</span></div>`
    : t('<div class="mvptxt"><small>MVP</small><b>-</b><span>장수 기록이 없어요</span></div>');
  const legend = m.chart.teams.length > 1 ? `<span class="slegend">${m.chart.teams.map((t) => `<i class="sdot sc${t}"></i>${TEAM_NAME[t]}`).join(' ')}</span>` : '';
  // (증강 개인: the 장수별 피해량 and 최종 배치 cards hidden - .saug, src/style.css)
  return `<div class="${m.aug ? 'saug' : 'snorm'}">${tt`<div class="shead"><b>${esc(m.head.mode) + diffBadge(m.head.easy)}</b><span>${m.head.round}라운드</span><span>${m.head.clock}</span><span class="sres ${m.head.result.good ? 'good' : 'bad'}">${esc(m.head.result.text)}</span><span class="svs">${esc(m.head.vs)}</span></div>
    <div class="sgrid">
      <section class="sbox smvp">${mvp}</section>
      <section class="sbox srank"><h3>장수별 피해량</h3>${rank}</section>
      <section class="sbox sdps"><h3>라운드별 초당 피해량 ${legend}<small>붉은 점선 = 보스</small></h3>${chartSvg(m.chart)}</section>
      <section class="sbox shl"><h3>이번 판 하이라이트</h3><ul>${m.lines.map((l) => `<li>${l}</li>`).join('')}</ul></section>
    </div>${lineup}`}</div>`;
}
