// 기록 window: one window for every way in (메뉴의 내 기록 / 랭킹, 대문의 기록지, a player's name). Top: the season
// (현재 시즌 / 지난 시즌, read only); tabs 랭킹 | 내 기록; mode chips 1인 / 2인 협동 / 4인 / 경쟁; 내 기록 also 어려움 / 쉬움
// (the rankings are 어려움 only, 10+ games). Requests are lazy: a tab loads only when opened, one GET (one or two
// storage reads), and each answer is kept for this visit (a finished game clears it: recordsChanged). Nothing loads
// when a game starts. Identity: the account when signed in, else a random id kept in this browser; only its hash
// is public.

import { TEAM_NAME } from './teams';
import { seasonShown, setSeason } from '../net/season';
import SEASON1 from '../data/season1.json';
import { GLOBAL, ONESTORE } from '../edition';
import { sdkInfo } from '../platform/onestore';
import { BOSS_NAME, BOSS_ROUNDS } from '../../config/bosses';
import { BALANCE, CATEGORIES } from '../../config/balance';
import { bestMate, bestMatch, matchGamesLeft, nemesisRound, pubId, RECORDS, type HofRow, type HofVs, VS, type MyRank, type Profile } from '../net/records';
import { getDef } from '../sim';
import { CATEGORY_KO, TIER_KO } from './scene';
import { portraitUrl } from './unitcard';
import { validAccount } from './auth';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export { fmtDmg } from './fmt';
import { fmtDmg } from './fmt';
import { t, td, tt } from '../i18n';
import { DIFF_UI } from './difficulty';
import { openGameDetail } from './gamedetail';
import { titleTag } from './titles';
import type { DailyRow } from '../net/daily';

// 1위-4위: the rank seals (jade, gold, silver, bronze; art/ui/build_rank_seals.py), 24 px with the 48 px one on
// high-density screens; 5위 on: the number
const SEAL_URLS = import.meta.glob('../assets/ui/seals/seal_*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const sealUrl = (rank: number, px: number) => Object.entries(SEAL_URLS).find(([p]) => p.endsWith(`/seal_${rank}_${px}.png`))?.[1];
function rankMark(rank: number): string {
  const s24 = rank <= 4 ? sealUrl(rank, 24) : undefined;
  if (!s24) return `<span class="hrk">${rank}</span>`;
  const s48 = sealUrl(rank, 48);
  return `<span class="hrk seal" title="${esc(tt`${rank}위`)}"><img src="${s24}"${s48 ? ` srcset="${s24} 1x, ${s48} 2x"` : ''} width="24" height="24" alt="${esc(tt`${rank}위`)}"></span>`;
}

const genName = (k: string) => (k ? (td(getDef(k)?.name) ?? k.replace(/^g:/, '')) : '-');
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');

/** The browser's secret id (localStorage; blocked storage = a new id per visit, records still work for it). */
export function myUid(): string {
  // inside the ONE store app: its per-game player id (the records come back after a reinstall or on another phone)
  const player = sdkInfo()?.playerId;
  if (player) return `os-${player}`;
  let id = '';
  try {
    id = localStorage.getItem('samguk-uid') ?? '';
    if (!id) {
      id = crypto.getRandomValues(new Uint32Array(4)).reduce((s, n) => s + n.toString(36), '');
      localStorage.setItem('samguk-uid', id);
    }
  } catch {
    id ||= crypto.getRandomValues(new Uint32Array(4)).reduce((s, n) => s + n.toString(36), '');
  }
  return id;
}

let myPubCache = '';
let myProfile: Profile | null = null; // my own profile (current season) as last loaded this visit (장수 도감's "써 봄" marks)
/** My profile if it was loaded this visit (no request of its own). */
export const myProfileCache = () => myProfile;
/** My profile id: the account's when signed in, else this browser's. */
export async function myPub(): Promise<string> {
  return validAccount()?.pub ?? (myPubCache ||= await pubId(myUid()));
}

// ---------------------------------------------------------------- 시즌 1 (web only: the frozen file, no request)
type S1Player = { games: number; clears: number; best: number; games4?: number; best4?: number; vs?: [number, number, number]; awk?: string[] };
const S1 = (ONESTORE || GLOBAL ? { players: {} } : SEASON1) as unknown as { players: Record<string, S1Player> };
/** A player's season-1 summary (by nickname), if they played then (장수 도감 unlocks). */
export const season1Of = (nick: string | undefined): S1Player | undefined => (nick ? S1.players[nick] : undefined);

// ---------------------------------------------------------------- the per-visit cache (lazy loads)

type Tagged = { season?: number; cur?: number; prev?: number };
const cache = new Map<string, Promise<unknown>>();
let seasons: { cur: number; prev: number } | null = null; // from the first answer of this visit
const httpBase = (ws: string) => ws.replace(/^ws/, 'http');

/** A finished game changed the records: the next look loads again. */
export function recordsChanged() {
  cache.clear();
}

/** A ranking: the list (the same for everyone: kept ~90 s at the edge) and "my rank" (small, mine only) as two requests
 *  (2026-12-10); the same view as one. `path` ends with '&'. */
async function hofLoad<T extends { me?: unknown }>(server: string, path: string, me: string): Promise<T> {
  const [list, mine] = await Promise.all([load<T>(server, path.replace(/&$/, '')), me ? load<{ me?: unknown }>(server, `${path}me=${me}&only=me`).catch(() => null) : null]);
  return { ...list, me: mine?.me };
}

function load<T>(server: string, path: string): Promise<T> {
  let p = cache.get(path) as Promise<T> | undefined;
  if (!p) {
    p = fetch(`${httpBase(server)}${path}`).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as T & Tagged;
      if (d && typeof d.cur === 'number') {
        seasons = { cur: d.cur, prev: d.prev ?? -1 };
        setSeason(d.cur);
      }
      return d;
    });
    p.catch(() => cache.delete(path)); // (a failed load is tried again next time)
    cache.set(path, p);
  }
  return p;
}

// ---------------------------------------------------------------- the window

type Mode = 1 | 2 | 3 | 4 | 5 | 'vs'; // 5: 증강 개인
const MODES: [Mode, string][] = [
  [1, t('개인')],
  [5, t('증강 개인')],
  [3, t('축성')],
  [2, t('2인 협동')],
  [4, t('4인 협동')],
  ['vs', t('경쟁')],
];
const SOLO_MODES: Mode[] = [1, 5, 3]; // (row 1: the solo modes, a gap, the multiplayer ones)
// The co-op rankings (every edition, as the web's): three tabs, one request each (평균 피해량 / 정복 시간 / 110R 클리어
// 횟수) and 최고 라운드 (every edition since 무한도전, 2026-11-19; the global edition had it before).
type Kind = 'avg' | 'round' | 'time' | 'c100' | 'duel' | 'wins' | 'rate'; // (duel: 일기토 승률, 1인 only; wins / rate: 경쟁)
/** The rankings a mode records (row 2 shows only these): the co-op four everywhere (one key each), 일기토 승률 only in
 *  개인 (Profile.duel is the 1인 game's), 경쟁 its 승수 / 승률 (one request for both: the chip only picks the column). */
const kindsOf = (mode: Mode): [Kind, string][] =>
  mode === 'vs'
    ? [['wins', t('승수')], ['rate', t('승률')]]
    : [['avg', t('평균 피해량')], ['round', t('최고 라운드')], ['time', t('정복 시간')], ['c100', t('110R 클리어')], ...(mode === 1 ? ([['duel', t('일기토 승률')]] as [Kind, string][]) : [])];
/** The kind to show in a mode: the last one chosen when that mode has it, else its first. */
const kindIn = (mode: Mode, k: Kind): Kind => (kindsOf(mode).some(([x]) => x === k) ? k : kindsOf(mode)[0][0]);
interface View {
  past: boolean; // 지난 시즌
  tab: 'rank' | 'daily' | 'me'; // daily: 오늘의 도전 (today's ranking and the past days' top 10)
  kind: Kind; // web: the ranking shown
  mode: Mode;
  easy: boolean; // 내 기록: 쉬움
  pub: string; // 내 기록 tab: whose (mine, or a player picked from a ranking)
}
const perSeason = (k: Kind) => k === 'avg' || k === 'round'; // (these two have a past season's list)
const PREF = 'samguk-recview';
const PREF_KIND = 'samguk-reckind';
function savedMode(): Mode {
  try {
    const m = localStorage.getItem(PREF);
    return m === 'vs' ? 'vs' : m === '2' ? 2 : m === '3' ? 3 : m === '4' ? 4 : m === '5' ? 5 : 1;
  } catch {
    return 1;
  }
}
function savedKind(): Kind {
  try {
    const k = localStorage.getItem(PREF_KIND) as Kind | null;
    return k && ['avg', 'round', 'time', 'c100', 'duel', 'wins', 'rate'].includes(k) ? k : 'avg';
  } catch {
    return 'avg';
  }
}
function save(key: string, val: string) {
  try {
    localStorage.setItem(key, val);
  } catch {
    /* blocked */
  }
}

function seasonName(no: number): string {
  return tt`시즌 ${seasonShown(no)}`; // (shown from 1 in every edition: the global server's first season is 0)
}

/** Open the 기록 window. */
export async function openRecords(server: string, start: Partial<View> = {}) {
  const me = await myPub();
  const mode0 = savedMode();
  const v: View = { past: false, tab: 'rank', kind: kindIn(mode0, savedKind()), mode: mode0, easy: false, pub: me, ...start };
  const m = document.createElement('div');
  m.className = 'modal creditsmodal recmodal recwin';
  m.innerHTML = t(`<div class="win hanji"><div class="winhead wood recplate"><b>기록</b><span class="recssn"></span><button class="icon" aria-label="닫기">✕</button></div>
    <div class="winbody"><div class="rechead"></div><div class="recbody"><p class="dim">불러오는 중…</p></div></div></div>`);
  m.querySelector<HTMLButtonElement>('.winhead button')!.onclick = () => m.remove();
  m.onclick = (e) => {
    if (e.target === m) m.remove();
  };
  document.body.append(m);
  const head = m.querySelector<HTMLDivElement>('.rechead')!;
  const plate = m.querySelector<HTMLSpanElement>('.recssn')!;
  const body = m.querySelector<HTMLDivElement>('.recbody')!;
  let seq = 0;
  // (i) beside a ranking's metric name (phones: the small notes are hidden until it is pressed)
  body.addEventListener('click', (e) => (e.target as HTMLElement).closest('.recinfo') && m.classList.toggle('notes'));

  const chips = (attr: string, items: [string, string][], on: string, cls = 'recchips', small = false) =>
    `<div class="${cls}" role="group">${items.map(([k, t]) => `<button class="wbtn${small ? ' sm' : ''} ${k === on ? 'on' : ''}" data-${attr}="${k}">${t}</button>`).join('')}</div>`;

  // the header: the three big tabs; row 1 the MODE tabs (the solo modes, a gap, the multiplayer ones; phones: one row
  // that scrolls sideways); row 2 the METRIC chips of that mode only (kindsOf) - or 난이도 on 내 기록, nothing on 오늘의
  // 도전. The season: a small drop-down on the title plate (phones: at the end of row 2, with the notes' (i)).
  const drawHead = () => {
    const sz = seasons;
    const daily = v.tab === 'daily';
    const kinds = v.tab === 'rank';
    const pastOk = !daily && !!sz && sz.prev >= 0 && !(kinds && v.mode !== 'vs' && !perSeason(v.kind)); // (정복 시간 / 110R 클리어: the current season only)
    const phone = document.documentElement.classList.contains('phonecam');
    const ssnSel = `<select class="uisel recssnsel" aria-label="${esc(t('시즌'))}"><option value="cur"${v.past ? '' : ' selected'}>${esc(phone ? seasonName(sz?.cur ?? 0) : tt`현재 시즌 · ${seasonName(sz?.cur ?? 0)}`)}</option><option value="past"${v.past ? ' selected' : ''}>${esc(phone ? seasonName(sz?.prev ?? 0) : tt`지난 시즌 · ${seasonName(sz?.prev ?? 0)}`)}</option></select>`;
    const ssnText = sz ? esc(phone ? seasonName(sz.cur) : tt`현재 시즌 · ${seasonName(sz.cur)}`) : '';
    // the season: in the header line (right of 기록, left of ✕) on every device, where seasons apply (랭킹, 내 기록 - kept per
    // season); none on 오늘의 도전
    plate.innerHTML = daily || !sz ? '' : pastOk ? ssnSel : ssnText;
    const mine = v.pub === me;
    const tabsHtml = chips('tab', [['rank', t('랭킹')], ['daily', t('오늘의 도전')], ['me', mine ? t('내 기록') : t('기록')]], v.tab, 'recchips rectabs');
    const modeRow = daily
      ? ''
      : `<div class="recmodes">${chips('mode', MODES.filter(([k]) => SOLO_MODES.includes(k)).map(([k, l]) => [String(k), l]), String(v.mode), 'recchips recmodegrp')}${chips('mode', MODES.filter(([k]) => !SOLO_MODES.includes(k)).map(([k, l]) => [String(k), l]), String(v.mode), 'recchips recmodegrp')}</div>`;
    const metric = kinds
      ? chips('kind', kindsOf(v.mode), v.kind, 'recchips reckinds', true)
      : v.tab === 'me'
        ? chips('diff', [['hard', t('어려움')], ['easy', t('쉬움')]], v.easy ? 'easy' : 'hard', DIFF_UI ? 'recchips recdiff diffbold' : 'recchips recdiff', true)
        : '';
    head.innerHTML = `${tabsHtml}${modeRow}${metric ? `<div class="recbar">${metric}</div>` : ''}`;
    plate.querySelector<HTMLSelectElement>('.recssnsel')?.addEventListener('change', (e) => go({ past: (e.target as HTMLSelectElement).value === 'past' }));
    head.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => go({ tab: b.dataset.tab as View['tab'], pub: me })));
    head.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(
      (b) =>
        (b.onclick = () => {
          const mode: Mode = b.dataset.mode === 'vs' ? 'vs' : (Number(b.dataset.mode) as 1 | 2 | 3 | 4 | 5);
          save(PREF, String(mode));
          const kind = kindIn(mode, savedKind()); // (the metric last chosen, when this mode records it)
          go({ mode, kind, ...(perSeason(kind) || mode === 'vs' ? {} : { past: false }) });
        }),
    );
    head.querySelectorAll<HTMLButtonElement>('[data-kind]').forEach(
      (b) =>
        (b.onclick = () => {
          const kind = b.dataset.kind as Kind;
          save(PREF_KIND, kind);
          go({ kind, ...(perSeason(kind) || v.mode === 'vs' ? {} : { past: false }) });
        }),
    );
    head.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) => (b.onclick = () => go({ easy: b.dataset.diff === 'easy' })));
    head.querySelector<HTMLElement>('.recmodes .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // (phones: the chosen mode in view)
  };

  const go = async (patch: Partial<View> = {}) => {
    Object.assign(v, patch);
    const my = ++seq;
    drawHead();
    body.innerHTML = t('<p class="dim">불러오는 중…</p>');
    try {
      const season = v.past && seasons ? `season=${seasons.prev}&` : '';
      if (v.tab === 'daily') {
        // 오늘의 도전: one request (kept at the edge ~30 s), only when this tab opens
        const d = await load<DailyView>(server, '/daily');
        if (my !== seq) return;
        body.innerHTML = dailyHtml(d, me);
      } else if (v.tab === 'rank' && v.mode !== 'vs') {
        // one ranking per request: only the opened tab loads
        const h = await hofLoad<{ rows: HofRow[]; me?: MyRank } & Tagged>(server, `/hof?mode=${v.mode}&tab=${v.kind}&${perSeason(v.kind) ? season : ''}`, me);
        if (my !== seq) return;
        body.innerHTML = hofKindHtml(h, v.kind, v.mode, me, v.past && perSeason(v.kind));
      } else if (v.tab === 'rank') {
        // 경쟁: its own wins / rate columns
        const h = await hofLoad<HofVs & Tagged & { me?: unknown }>(server, `/hof?mode=${v.mode}&${season}`, me);
        if (my !== seq) return;
        body.innerHTML = hofVsHtml(h as never, me, v.past, v.kind === 'rate' ? 'rate' : 'wins');
      } else {
        const pr = await load<(Profile & Tagged) | null>(server, `/profile?${season}p=${encodeURIComponent(v.pub)}`);
        if (my !== seq) return;
        if (pr && !v.past && v.pub === me) myProfile = pr;
        body.innerHTML = myRecordHtml(pr, v, v.pub === me);
      }
      drawHead(); // (the season row once the first answer told the seasons)
      // 게임 상세: a game of the list, or the game a ranking row points at (one read each, kept for this visit)
      const ssn = seasons ? (v.past ? seasons.prev : seasons.cur) : undefined;
      body.querySelectorAll<HTMLElement>('li[data-at]').forEach((li) => (li.onclick = () => void openGameDetail(server, v.pub, Number(li.dataset.at), ssn)));
      body.querySelectorAll<HTMLAnchorElement>('a[data-game]').forEach((a) => {
        a.onclick = (e) => {
          e.preventDefault();
          const [pub, at] = a.dataset.game!.split(':');
          void openGameDetail(server, pub, Number(at), ssn);
        };
      });
      body.querySelectorAll<HTMLAnchorElement>('a[data-pub]').forEach((a) => {
        a.onclick = (e) => {
          e.preventDefault();
          void go({ tab: 'me', pub: a.dataset.pub! });
        };
      });
      const find = body.querySelector<HTMLInputElement>('#recfind');
      if (find) {
        const run = async () => {
          const n = find.value.trim();
          if (!n) return;
          const pr = await load<(Profile & Tagged) | null>(server, `/find?${season}n=${encodeURIComponent(n)}`).catch(() => null);
          if (pr?.pub) void go({ tab: 'me', pub: pr.pub });
          else find.setCustomValidity(t('그 이름의 기록이 없어요')), find.reportValidity(), find.setCustomValidity('');
        };
        find.onkeydown = (e) => {
          if (e.key === 'Enter' && !e.isComposing) void run();
        };
        body.querySelector<HTMLButtonElement>('#recfindgo')!.onclick = () => void run();
      }
    } catch {
      if (my === seq) body.innerHTML = t('<p class="bad">불러오지 못했어요</p>');
    }
  };
  await go();
}

/** 내 기록 (or a player's): the mode's record on the chosen 난이도. */
function myRecordHtml(pr: Profile | null, v: View, mine: boolean): string {
  const none = (what: string) => tt`<p class="dim">${what}</p><p class="dim small">시작부터 앉아서 플레이한 게임이 모두 기록돼요 (중간 참여한 판은 제외)</p>`;
  if (!pr) return none(mine ? t('이 시즌 기록이 아직 없어요') : t('이 시즌 기록이 없어요'));
  const ti = titleTag((pr as Profile & { ti?: string }).ti);
  const who = `<div class="ptop"><b class="pnick">${esc(pr.nick)}</b>${ti}${mine ? t(' <span class="dim small">(나)</span>') : ''}</div>`;
  if (v.mode === 'vs') {
    const r = v.easy ? pr.vsEasy : pr.vs;
    return who + (r ? vsHtml(r) : none(tt`경쟁 ${v.easy ? t('쉬움') : t('어려움')} 기록이 아직 없어요`));
  }
  const part = v.mode === 4 ? pr.four : v.mode === 1 ? pr.one : v.mode === 3 ? pr.hex : v.mode === 5 ? pr.aug : pr;
  const rec = v.easy ? part?.easy : part;
  if (!rec?.games) return who + none(tt`${MODES.find(([k]) => k === v.mode)![1]} ${v.easy ? t('쉬움') : t('어려움')} 기록이 아직 없어요`);
  return profileHtml(rec, mine, v.mode === 2 && !v.easy ? matchHtml(pr) : '', pr.nick, v.easy, ti);
}

/** 2인 경쟁: wins, losses, draws and the win rate. */
function vsHtml(v: [number, number, number]): string {
  const n = v[0] + v[1] + v[2];
  return tt`<div class="pvs"><i>2인 경쟁</i><b class="good">${v[0]}승</b> <b class="bad">${v[1]}패</b> <b>${v[2]}무</b><span>승률 <b>${pct(v[0], n)}</b> · ${n}판</span></div>`;
}

/** Rounds reached in the last games (oldest left), red = defeat, gold = clear. */
function roundsGraph(last: Profile['last']): string {
  const games = [...last].reverse();
  const w = 26;
  const bars = games
    .map((g, i) => {
      const h = Math.max(2, Math.round((Math.min(g.round, 100) / 100) * 70));
      return tt`<rect x="${i * w + 4}" y="${80 - h}" width="${w - 8}" height="${h}" fill="${g.won ? '#c98a1b' : '#a3170f'}"><title>${g.round}라운드 ${g.won ? t('클리어') : t('패배')}</title></rect>
        <text x="${i * w + w / 2}" y="${76 - h}" text-anchor="middle" font-size="9" fill="#4a2c16">${g.round}</text>`;
    })
    .join('');
  return tt`<svg class="rgraph" viewBox="0 0 ${Math.max(1, games.length) * w} 84" width="${Math.max(1, games.length) * w}" height="84" role="img" aria-label="최근 게임 도달 라운드">
    <line x1="0" y1="80" x2="${games.length * w}" y2="80" stroke="#8a6a46"/>${bars}</svg>`;
}

/** 나와 궁합이 좋은 장수 (every mode together): the best average team damage among generals with 3+ games. */
function matchHtml(pr: Profile): string {
  const m = bestMatch(pr);
  let def: ReturnType<typeof getDef> | undefined;
  try {
    def = m ? getDef(m.key) : undefined;
  } catch {
    /* a general this build does not know */
  }
  if (!m || !def) {
    const left = matchGamesLeft(pr);
    return tt`<div class="pmatch empty"><div class="pmimg"></div><div><i>나와 궁합이 좋은 장수</i><span>${left}판 더 하면 궁합 장수가 나와요</span></div></div>`;
  }
  const url = portraitUrl(def);
  return tt`<div class="pmatch ptier-${def.tier}"><div class="pmimg">${url ? `<img src="${url}" alt="">` : ''}</div>
    <div><i>나와 궁합이 좋은 장수</i><b>${esc(td(def.name))}</b> <small class="pmtier">${TIER_KO[def.tier] ?? ''}</small><span>함께한 판 평균 ${fmtDmg(m.avg)} · ${m.games}판</span></div></div>`;
}

/** A mode's record: the key numbers, the recent games first, then the details. */
function profileHtml(pr: Profile, mine: boolean, match: string, nick: string, easy: boolean, ti = ''): string {
  const avgDmg = pr.games ? pr.dmgSum / pr.games : 0;
  const catTotal = Object.values(pr.cat).reduce((a, b) => a + b, 0);
  const cats = CATEGORIES.map((c) => [c, pr.cat[c] ?? 0] as const)
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);
  const gens = Object.entries(pr.gens)
    .sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1])
    .slice(0, 3);
  const nem = nemesisRound(pr);
  const mate = bestMate(pr);
  const mins = Math.round(pr.playMs / 60000);
  const most = pr.side.reduce((b, v, t) => ((v ?? 0) > (pr.side[b] ?? 0) ? t : b), 0);
  const side = pr.side.length > 2 || (pr.side[2] ?? 0) > 0 ? tt`${TEAM_NAME[most]} ${pr.side[most]}판` : most === 0 ? tt`홍군 (A팀) ${pr.side[0]}판` : tt`청군 (B팀) ${pr.side[1]}판`;
  return tt`
    <div class="ptop"><b class="pnick">${esc(nick)}</b>${ti}${mine ? t(' <span class="dim small">(나)</span>') : ''}${easy ? t(' <span class="easytag">쉬움 · 랭킹 제외</span>') : ''}</div>
    ${match}
    <div class="pstats">
      <div><i>게임</i><b>${pr.games}</b></div>
      <div><i>클리어</i><b>${pr.clears}</b><small>${pct(pr.clears, pr.games)}</small></div>
      <div><i>최고 라운드</i><b>${pr.bestRound}</b></div>
      <div><i>평균 라운드</i><b>${pr.games ? (pr.roundSum / pr.games).toFixed(1) : '-'}</b></div>
      <div><i>게임당 평균 피해량</i><b>${fmtDmg(avgDmg)}</b></div>
      <div><i>최고 팀 피해량</i><b>${fmtDmg(pr.bestDmg)}</b></div>
    </div>
    <h2>최근 ${pr.last.length}게임</h2>
    ${pr.last.length ? roundsGraph(pr.last) : t('<p class="dim">아직 기록이 없어요</p>')}
    <ul class="plast">${pr.last
      .map((g) => tt`<li data-at="${g.at}" title="${t('눌러서 게임 상세 보기')}"><span class="${g.won ? 'good' : 'bad'}">${g.won ? t('클리어') : t('패배')}</span> ${g.round}R · ${TEAM_NAME[g.team]} · 팀 피해량 ${fmtDmg(g.dmg)} · ${esc(genName(g.top))} · <span class="dim">${new Date(g.at).toLocaleDateString('ko-KR')}</span></li>`)
      .join('')}</ul>
    <details class="pmore"><summary>자세히</summary>
    <div class="pstats">
      <div><i>몽고 격퇴</i><b>${pr.mongols ?? 0}</b><small>70라운드 징기스칸</small></div>
      <div><i>완전 정복</i><b>${pr.conquests ?? 0}</b><small>110라운드 염라대왕</small></div>
      <div><i>총 플레이 시간</i><b>${mins >= 60 ? tt`${Math.floor(mins / 60)}시간 ${mins % 60}분` : tt`${mins}분`}</b></div>
      <div><i>팀 처치 (앉아 있던 동안)</i><b>${pr.kills.toLocaleString()}</b></div>
      <div><i>뽑기</i><b>${pr.draws.toLocaleString()}</b></div>
      <div><i>첫 고대 장수 (평균)</i><b>${pr.ancN ? `${(pr.ancSum / pr.ancN).toFixed(1)}R` : '-'}</b></div>
      <div><i>주 진영</i><b>${pr.games ? side : '-'}</b></div>
      <div><i>마의 라운드</i><b>${nem ? `${nem}R${BOSS_NAME[nem] ? ` (${td(BOSS_NAME[nem])})` : ''}` : '-'}</b></div>
    </div>
    <h2>병종 비중 (팀 피해량)</h2>
    <div class="pcats">${cats.map(([c, v]) => `<span class="cat cat-${c}" style="flex:${v}">${CATEGORY_KO[c]} ${pct(v, catTotal)}</span>`).join('') || '<span class="dim">-</span>'}</div>
    <h2>자주 쓴 장수 (팀 상위 3명)</h2>
    <p>${gens.map(([k, [g, c]]) => tt`<b>${esc(genName(k))}</b> ${g}판 · 클리어율 ${pct(c, g)}`).join('<br>') || '-'}</p>
    <h2>보스별 돌파율</h2>
    <p class="pboss">${BOSS_ROUNDS.map((r) => {
      const [n, ok] = pr.boss[r] ?? [0, 0];
      return `<span>${r}R ${td(BOSS_NAME[r])} <b>${n ? pct(ok, n) : '-'}</b>${n ? ` <small>(${ok}/${n})</small>` : ''}</span>`;
    }).join('')}</p>
    <h2>가장 많이 함께한 상대</h2>
    <p>${mate ? tt`<a href="#" data-pub="${mate.pub}">${esc(mate.nick)}</a> · 함께 ${mate.games}판 · 클리어율 ${pct(mate.clears, mate.games)}` : '-'}</p>
    </details>
    <p class="dim small">${validAccount() ? t('기록은 계정에 연결됩니다') : t('기록은 이 기기에 연결됩니다 (회원가입하면 계정으로 옮겨져요)')} · 시작부터 앉아 있던 게임은 모두 기록돼요</p>`;
}

/** A player without a name (무명 / Guest): the name and a short id of their own, so two of them differ. */
const UNNAMED = new Set(['', '무명', 'Guest', t('무명')]);
export function shownNick(nick: string, pub: string): string {
  return UNNAMED.has(nick) && pub ? `${nick || t('무명')} #${String(parseInt(pub.slice(0, 6), 16) % 10000).padStart(4, '0')}` : nick;
}

const shortDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

interface HofCol {
  title: string;
  metric: string; // what the value is (once, in the header)
  rows: HofRow[];
  value: (v: number) => string;
  sub: (r: { v: number; n: number }) => string; // small grey text (never wraps)
  tip: (r: { v: number; n: number }) => string; // the hover text
  empty: string;
  me: MyRank | null | undefined;
  unranked: string; // my line when I have a record but no rank here
  game?: boolean; // each row's `n` is a game's time: a 상세 link to it (최고 도달 라운드, 정복 시간)
}

/** One ranking: every row one line in fixed columns - rank (seals 1-4, rankMark) | name + status | games / date | value |
 *  (상세) - the value right-aligned, never wrapped; my row the same, highlighted, under the list. */
function hofCol(c: HofCol, myPub: string): string {
  const wait = t('검증 대기 중');
  const row = (rank: number, nick: string, pub: string, r: { v: number; n: number; ti?: string }, cls = '') => {
    const name = (pub ? `<a href="#" data-pub="${pub}" class="hnm">${esc(shownNick(nick, pub))}</a>` : `<span class="hnm">${esc(nick)}</span>`) + titleTag(r.ti);
    const st = (r as { p?: 1 }).p ? `<span class="hst" tabindex="0" role="img" aria-label="${esc(wait)}" data-tip="${esc(wait)}">⏳</span>` : '';
    const go = c.game ? `<span class="hgo">${pub && r.n > 0 && r.n < 9e15 ? `<a href="#" class="hgame" data-game="${pub}:${r.n}">${t('상세')}</a>` : ''}</span>` : '';
    return `<div class="hrow ${cls} ${pub && pub === myPub ? 'me' : ''}" title="${esc(c.tip(r))}">${rankMark(rank)}<span class="hwho">${name}${st}</span><small class="hsub">${c.sub(r)}</small><b class="hv">${c.value(r.v)}</b>${go}</div>`;
  };
  const body = c.rows.length ? c.rows.map((r, i) => row(i + 1, r.nick, r.pub, r)).join('') : `<p class="hempty">${c.empty}</p>`;
  const me = c.me;
  const mine = !me ? t(`<div class="hme dim">내 기록이 아직 없어요</div>`) : me.rank ? tt`<div class="hme"><span class="hmelabel">내 순위</span>${row(me.rank, t('나'), '', me, 'mine')}</div>` : `<div class="hme dim">${c.unranked}</div>`;
  const info = document.documentElement.classList.contains('phonecam') ? `<button class="icon recinfo" aria-label="${esc(t('설명'))}">i</button>` : '';
  return `<div class="hcol${c.game ? ' go' : ''}"><h2>${c.title}<small class="hmetric">${c.metric}</small>${info}</h2><div class="htab">${body}</div>${mine}</div>`;
}

// ---------------------------------------------------------------- 오늘의 도전

interface DailyView {
  day: string;
  rows: DailyRow[];
  hist: { day: string; top: DailyRow[] }[];
}
const dailyCol = (title: string, rows: DailyRow[], myPub: string, mine: boolean) => {
  const at = rows.findIndex((r) => r.pub === myPub);
  const mm = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  return hofCol(
    {
      title,
      metric: t('도달 라운드'),
      rows: rows.map((r) => ({ pub: r.pub, nick: r.nick, v: r.round, n: r.ms || r.dmg, ...(r.p ? { p: 1 } : {}), ...(r.ti ? { ti: r.ti } : {}) }) as HofRow),
      value: (v) => tt`${v}R`,
      sub: (r) => (r.v >= BALANCE.rounds.total && r.n < 1e7 ? mm(r.n) : fmtDmg(r.n)),
      tip: (r) => (r.v >= BALANCE.rounds.total && r.n < 1e7 ? tt`정복 시간 ${mm(r.n)}` : tt`피해량 ${fmtDmg(r.n)}`),
      empty: t('아직 도전한 사람이 없어요'),
      me: mine ? (at >= 0 ? { v: rows[at].round, n: rows[at].ms || rows[at].dmg, rank: at + 1 } : null) : undefined,
      unranked: '',
    },
    myPub,
  ).replace(mine ? /^$/ : /<div class="hme[^"]*">.*?<\/div><\/div>$/s, '</div>'); // (a past day: no "my row" line)
};
function dailyHtml(d: DailyView, myPub: string): string {
  const [, mo, dd] = d.day.split('-').map(Number);
  const past = d.hist
    .map((h) => {
      const [, m2, d2] = h.day.split('-').map(Number);
      return `<details class="dlypast"><summary>${esc(tt`${m2}/${d2} 상위 10명`)}</summary>${dailyCol('', h.top, myPub, false)}</details>`;
    })
    .join('');
  return `<p class="dim small">${esc(t('개인 · 어려움 · 하루 한 판 · 모두 같은 시드 · 도달 라운드 순 (같으면 빠른 정복 시간, 그다음 높은 피해량) · ⏳ = 검증 대기 중'))}</p>
    <div class="hofcols onecol">${dailyCol(tt`오늘의 도전 · ${mo}/${dd}`, d.rows, myPub, true)}</div>
    ${past ? `<h2>${t('지난 도전')}</h2>${past}` : ''}`;
}

const findBox = t(`<div class="recfind"><input id="recfind" maxlength="13" placeholder="이름으로 찾기" aria-label="이름으로 찾기"><button id="recfindgo" class="wbtn">찾기</button></div>`);
const rule = (past: boolean, extra: string) => tt`<p class="dim small">어려움 게임만 · 평균 피해량은 ${RECORDS.rankMinGames}게임부터 순위 (최고 라운드 · 클리어는 바로) · 클리어 = ${BALANCE.rounds.recordClearRound}라운드 · ${extra}${past ? t(' · 지난 시즌 (읽기 전용)') : ''} · 이름을 누르면 기록</p>`;

/** 경쟁 rankings: 승수 and 승률 (10+ games), my row under each. */
function hofVsHtml(h: HofVs & { me?: { wins: MyRank; rate: MyRank } }, me: string, past: boolean, which: 'wins' | 'rate'): string {
  const cols = [
    hofCol({ title: t('승수'), metric: t('이긴 판 수 · 판 수'), rows: (h.wins ?? []).filter((r) => r.v >= 1), value: (v) => tt`${v}승`, sub: (r) => tt`${r.n}판`, tip: (r) => tt`${r.v}승 · ${r.n}판 · 승률 ${pct(r.v, r.n)}`, empty: t('아직 승리한 장수가 없습니다'), me: h.me?.wins, unranked: t('내 승리: 아직 없어요') }, me),
    hofCol({ title: t('승률'), metric: tt`승률 · 판 수 (${VS.rateMin}판부터)`, rows: h.rate ?? [], value: (v) => `${(v / 10).toFixed(1)}%`, sub: (r) => tt`${r.n}판`, tip: (r) => tt`승률 ${(r.v / 10).toFixed(1)}% · ${r.n}판`, empty: tt`${VS.rateMin}판 이상 한 장수가 아직 없어요`, me: h.me?.rate, unranked: tt`내 승률: ${VS.rateMin}판부터 올라가요` }, me),
  ];
  return `<div class="hofcols onecol">${cols[which === 'rate' ? 1 : 0]}</div>${rule(past, t('협동 랭킹과 따로'))}${findBox}`; // (the chip picks the column: one request for both)
}



/** 정복 시간: h:mm:ss (or m:ss). */
export function fmtClear(ms: number): string {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60));
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm.padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

/** Web: one co-op ranking (the opened tab), my row under it. */
function hofKindHtml(h: { rows: HofRow[]; me?: MyRank }, kind: Kind, mode: 1 | 2 | 3 | 4 | 5, me: string, past: boolean): string {
  const day = (n: number) => (n > 0 && n < 9e15 ? new Date(n).toLocaleDateString('ko-KR') : '');
  const rows = h.rows ?? [];
  let col: string;
  let rule: string;
  if (kind === 'avg') {
    const games = h.me?.n ?? 0;
    const young = games > 0 && games < RECORDS.rankMinGames ? tt`평균 피해량 순위는 ${RECORDS.rankMinGames}게임부터예요 (지금 ${games}게임)` : '';
    col = hofCol({ title: t('평균 피해량'), metric: t('1게임 평균 팀 피해량 · 게임 수'), rows, value: fmtDmg, sub: (r) => tt`${r.n}게임`, tip: (r) => tt`게임당 평균 팀 피해량 ${fmtDmg(r.v)} · ${r.n}게임`, empty: t('아직 기록이 없어요'), me: h.me, unranked: young }, me);
    rule = tt`어려움 게임만 · ${RECORDS.rankMinGames}게임부터 순위 · 팀 피해량 기준`;
  } else if (kind === 'round') {
    col = hofCol({ title: t('최고 도달 라운드'), metric: t('도달한 가장 높은 라운드 · 날짜'), rows, value: (v) => tt`${v}R`, sub: (r) => (day(r.n) ? shortDate(r.n) : ''), tip: (r) => tt`${r.v}라운드${day(r.n) ? tt` · ${day(r.n)} 도달` : ''}`, empty: t('아직 기록이 없어요'), me: h.me, unranked: '', game: true }, me);
    rule = t('어려움 게임만 · 도달한 가장 높은 라운드 · 같으면 먼저 도달한 기록이 위');
  } else if (kind === 'time') {
    col = hofCol({ title: t('정복 시간'), metric: t('110라운드 클리어까지 걸린 시간 · 날짜'), rows, value: fmtClear, sub: (r) => (day(r.n) ? shortDate(r.n) : ''), tip: (r) => tt`110라운드 클리어 ${fmtClear(r.v)}${day(r.n) ? tt` · ${day(r.n)}` : ''}`, empty: t('아직 시간이 기록된 110라운드 클리어가 없어요'), me: h.me, unranked: t('내 정복 시간: 아직 없어요 (110라운드를 클리어하면 기록돼요)'), game: true }, me);
    rule = t('어려움 게임만 · 1라운드 시작부터 110라운드 염라대왕을 물리칠 때까지 실제 걸린 시간 (2배속 그대로, 일시정지 시간 포함) · 같으면 먼저 세운 기록이 위');
  } else if (kind === 'duel') {
    const n = h.me?.n ?? 0;
    col = hofCol({ title: t('일기토 승률'), metric: t('일기토 승률 · 일기토 수'), rows, value: (v) => `${(v / 10).toFixed(1)}%`, sub: (r) => tt`${r.n}번`, tip: (r) => tt`일기토 ${r.n}번 중 ${Math.round((r.v * r.n) / 1000)}번 승리`, empty: t('아직 기록이 없어요'), me: h.me, unranked: n ? '' : tt`일기토 승률 순위는 ${RECORDS.duelMin}번부터예요` }, me);
    rule = tt`개인 플레이의 일기토 · ${RECORDS.duelMin}번부터 순위 · 거절한 일기토는 빼고, 시간 초과는 패배 · 같으면 일기토를 더 많이 한 순`;
  } else {
    col = hofCol({ title: t('110R 클리어 횟수'), metric: t('염라대왕을 물리친 횟수 · 최고 시간'), rows, value: (v) => tt`${v}회`, sub: (r) => (r.n > 0 && r.n < 9e15 ? fmtClear(r.n) : ''), tip: (r) => tt`110라운드 클리어 ${r.v}회${r.n > 0 && r.n < 9e15 ? tt` · 최고 ${fmtClear(r.n)}` : ''}`, empty: t('아직 110라운드를 클리어한 장수가 없습니다'), me: h.me, unranked: t('내 110라운드 클리어: 아직 없어요') }, me);
    rule = t('어려움 게임만 · 110라운드 염라대왕을 물리친 횟수 · 같으면 정복 시간이 빠른 순');
  }
  return `<div class="hofcols onecol">${col}</div><p class="dim small">${rule}${mode === 1 ? t(' · 개인 플레이만') : mode === 3 ? t(' · 축성만') : mode === 5 ? t(' · 증강 개인만') : ''}${past ? t(' · 지난 시즌 (읽기 전용)') : ''} · ${t('이름을 누르면 기록')}</p>${findBox}`;
}

// ---------------------------------------------------------------- the ways in (kept names)

/** A player's record (내 기록 when it is mine). */
export async function showProfile(server: string, pub: string) {
  return openRecords(server, { tab: 'me', pub });
}
/** 랭킹 (a mode's tab first). */
export async function showHallOfFame(server: string, mode?: Mode) {
  return openRecords(server, { tab: 'rank', ...(mode ? { mode } : {}) });
}
/** 기록지 (title screen): the same window. */
export function showRecordBook(server: string) {
  void openRecords(server, { tab: 'rank' });
}
