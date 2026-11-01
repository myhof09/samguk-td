// "내 기록" / a player's profile, "명예의 전당" and the 기록지 (title screen: both plus a name search). One GET each
// from the room server (one or two storage reads), no automatic refresh. Identity: the account when signed in,
// else a random id kept in this browser; only its hash is public.

import { TEAM_NAME } from './teams';
import { seasonLabel, seasonNo, setSeason } from '../net/season';
import SEASON1 from '../data/season1.json';
import { ONESTORE } from '../edition';
import { sdkInfo } from '../platform/onestore';
import { account } from './auth';
import { BOSS_NAME, BOSS_ROUNDS } from '../../config/bosses';
import { CATEGORIES } from '../../config/balance';
import { bestMate, bestMatch, matchGamesLeft, nemesisRound, pubId, RECORDS, type Hof, type HofRow, type HofVs, VS, type MyRank, type MyRanks, type PastSeason, type Profile } from '../net/records';
import { getDef } from '../sim';
import { CATEGORY_KO, TIER_KO } from './scene';
import { portraitUrl } from './unitcard';
import { validAccount } from './auth';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export { fmtDmg } from './fmt';
import { fmtDmg } from './fmt';

const genName = (k: string) => (k ? (getDef(k)?.name ?? k.replace(/^g:/, '')) : '-');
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
let myProfile: Profile | null = null; // my own profile as last loaded this visit (장수 도감's "써 봄" marks)
/** My profile if it was loaded this visit (no request of its own). */
export const myProfileCache = () => myProfile;
/** My profile id: the account's when signed in, else this browser's. */
export async function myPub(): Promise<string> {
  return validAccount()?.pub ?? (myPubCache ||= await pubId(myUid()));
}

function modal(title: string, body: string): HTMLDivElement {
  const m = document.createElement('div');
  m.className = 'modal creditsmodal recmodal';
  m.innerHTML = `<div class="win hanji"><div class="winhead wood"><b>${title}</b><button class="icon">✕</button></div><div class="winbody">${body}</div></div>`;
  const close = () => m.remove();
  m.querySelector('button')!.onclick = close;
  m.onclick = (e) => {
    if (e.target === m) close(); // block body: returning false would cancel clicks inside the window
  };
  document.body.append(m);
  return m;
}

const httpBase = (ws: string) => ws.replace(/^ws/, 'http');

/** Rounds reached in the last games (oldest left), red = defeat, gold = clear. */
function roundsGraph(last: Profile['last']): string {
  const games = [...last].reverse();
  const w = 26;
  const bars = games
    .map((g, i) => {
      const h = Math.max(2, Math.round((g.round / 60) * 70));
      return `<rect x="${i * w + 4}" y="${80 - h}" width="${w - 8}" height="${h}" fill="${g.won ? '#c98a1b' : '#a3170f'}"><title>${g.round}라운드 ${g.won ? '클리어' : '패배'}</title></rect>
        <text x="${i * w + w / 2}" y="${76 - h}" text-anchor="middle" font-size="9" fill="#4a2c16">${g.round}</text>`;
    })
    .join('');
  return `<svg class="rgraph" viewBox="0 0 ${Math.max(1, games.length) * w} 84" width="${Math.max(1, games.length) * w}" height="84" role="img" aria-label="최근 게임 도달 라운드">
    <line x1="0" y1="80" x2="${games.length * w}" y2="80" stroke="#8a6a46"/>${bars}</svg>`;
}

/** A profile with its 2인 / 4인 records as tabs (the 4인 tab when there is a 4-player record). */
/** 2인 경쟁: wins, losses, draws and the win rate (never mixed into the co-op numbers). */
function vsHtml(pr: Profile): string {
  const v = pr.vs;
  if (!v) return '';
  const n = v[0] + v[1] + v[2];
  return `<div class="pvs"><i>2인 경쟁</i><b class="good">${v[0]}승</b> <b class="bad">${v[1]}패</b> <b>${v[2]}무</b><span>승률 <b>${pct(v[0], n)}</b> · ${n}판</span></div>`;
}

function profileTabs(pr: Profile, mine: boolean): string {
  return (mine ? s1Line(pr.nick) : '') + profileTabsInner(pr, mine);
}
function profileTabsInner(pr: Profile, mine: boolean): string {
  const four = pr.four;
  const one = pr.one;
  if (!four && !one) return vsHtml(pr) + (pr.games || !pr.vs ? profileHtml(pr, mine, matchHtml(pr)) : `<div class="ptop"><b class="pnick">${esc(pr.nick)}</b></div><p class="dim">협동 기록이 아직 없어요</p>`);
  return `${vsHtml(pr)}${matchHtml(pr)}<div class="modetabs"><button class="wbtn on" data-pm="2">2인</button>${four ? '<button class="wbtn" data-pm="4">4인</button>' : ''}${one ? '<button class="wbtn" data-pm="1">1인</button>' : ''}</div>
    <div data-pp="2">${pr.games ? profileHtml(pr, mine) : `<div class="ptop"><b class="pnick">${esc(pr.nick)}</b></div><p class="dim">2인 기록이 아직 없어요</p>`}</div>
    ${four ? `<div data-pp="4" hidden>${profileHtml(four, mine)}</div>` : ''}
    ${one ? `<div data-pp="1" hidden>${profileHtml(one, mine)}</div>` : ''}`;
}

/** Wire the 2인 / 4인 / 1인 tabs of a profile shown in `root`. */
function wireProfileTabs(root: HTMLElement) {
  root.querySelectorAll<HTMLButtonElement>('[data-pm]').forEach((b) => {
    b.onclick = () => {
      root.querySelectorAll<HTMLButtonElement>('[data-pm]').forEach((x) => x.classList.toggle('on', x === b));
      root.querySelectorAll<HTMLElement>('[data-pp]').forEach((x) => (x.hidden = x.dataset.pp !== b.dataset.pm));
    };
  });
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
    return `<div class="pmatch empty"><div class="pmimg"></div><div><i>나와 궁합이 좋은 장수</i><span>${left}판 더 하면 궁합 장수가 나와요</span></div></div>`;
  }
  const url = portraitUrl(def);
  return `<div class="pmatch ptier-${def.tier}"><div class="pmimg">${url ? `<img src="${url}" alt="">` : ''}</div>
    <div><i>나와 궁합이 좋은 장수</i><b>${esc(def.name)}</b> <small class="pmtier">${TIER_KO[def.tier] ?? ''}</small><span>함께한 판 평균 ${fmtDmg(m.avg)} · ${m.games}판</span></div></div>`;
}

function profileHtml(pr: Profile, mine: boolean, match = ''): string {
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
  const side = pr.side.length > 2 || (pr.side[2] ?? 0) > 0 ? `${TEAM_NAME[most]} ${pr.side[most]}판` : most === 0 ? `홍군 (A팀) ${pr.side[0]}판` : `청군 (B팀) ${pr.side[1]}판`;
  return `
    <div class="ptop"><b class="pnick">${esc(pr.nick)}</b>${mine ? ' <span class="dim small">(나)</span>' : ''}${seasonLabel() ? ` <span class="seasonchip">${seasonLabel()}</span>` : ''}</div>
    ${match}
    <div class="pstats">
      <div><i>게임</i><b>${pr.games}</b></div>
      <div><i>클리어</i><b>${pr.clears}</b><small>${pct(pr.clears, pr.games)}</small></div>
      <div><i>몽고 격퇴</i><b>${pr.mongols ?? 0}</b><small>70라운드 징기스칸</small></div>
      <div><i>완전 정복</i><b>${pr.conquests ?? 0}</b><small>100라운드 치우천왕</small></div>
      <div><i>최고 라운드</i><b>${pr.bestRound}</b></div>
      <div><i>평균 라운드</i><b>${pr.games ? (pr.roundSum / pr.games).toFixed(1) : '-'}</b></div>
      <div><i>최고 팀 피해량</i><b>${fmtDmg(pr.bestDmg)}</b></div>
      <div><i>게임당 평균 피해량</i><b>${fmtDmg(avgDmg)}</b></div>
      <div><i>총 플레이 시간</i><b>${mins >= 60 ? `${Math.floor(mins / 60)}시간 ${mins % 60}분` : `${mins}분`}</b></div>
      <div><i>팀 처치 (앉아 있던 동안)</i><b>${pr.kills.toLocaleString()}</b></div>
      <div><i>뽑기</i><b>${pr.draws.toLocaleString()}</b></div>
      <div><i>첫 고대 장수 (평균)</i><b>${pr.ancN ? `${(pr.ancSum / pr.ancN).toFixed(1)}R` : '-'}</b></div>
      <div><i>주 진영</i><b>${pr.games ? side : '-'}</b></div>
      <div><i>마의 라운드</i><b>${nem ? `${nem}R${BOSS_NAME[nem] ? ` (${BOSS_NAME[nem]})` : ''}` : '-'}</b></div>
    </div>
    <h2>최근 ${pr.last.length}게임 (도달 라운드)</h2>
    ${pr.last.length ? roundsGraph(pr.last) : '<p class="dim">아직 기록이 없어요</p>'}
    <ul class="plast">${pr.last
      .map((g) => `<li><span class="${g.won ? 'good' : 'bad'}">${g.won ? '클리어' : '패배'}</span> ${g.round}R · ${TEAM_NAME[g.team]} · 팀 피해량 ${fmtDmg(g.dmg)} · ${esc(genName(g.top))} · <span class="dim">${new Date(g.at).toLocaleDateString('ko-KR')}</span></li>`)
      .join('')}</ul>
    <h2>병종 비중 (팀 피해량)</h2>
    <div class="pcats">${cats.map(([c, v]) => `<span class="cat cat-${c}" style="flex:${v}">${CATEGORY_KO[c]} ${pct(v, catTotal)}</span>`).join('') || '<span class="dim">-</span>'}</div>
    <h2>자주 쓴 장수 (팀 상위 3명)</h2>
    <p>${gens.map(([k, [g, c]]) => `<b>${esc(genName(k))}</b> ${g}판 · 클리어율 ${pct(c, g)}`).join('<br>') || '-'}</p>
    <h2>보스별 돌파율</h2>
    <p class="pboss">${BOSS_ROUNDS.map((r) => {
      const [n, ok] = pr.boss[r] ?? [0, 0];
      return `<span>${r}R ${BOSS_NAME[r]} <b>${n ? pct(ok, n) : '-'}</b>${n ? ` <small>(${ok}/${n})</small>` : ''}</span>`;
    }).join('')}</p>
    <h2>가장 많이 함께한 상대</h2>
    <p>${mate ? `<a href="#" data-pub="${mate.pub}">${esc(mate.nick)}</a> · 함께 ${mate.games}판 · 클리어율 ${pct(mate.clears, mate.games)}` : '-'}</p>
    <p class="dim small">${validAccount() ? '기록은 계정에 연결됩니다' : '기록은 이 브라우저에 연결됩니다 (회원가입하면 계정으로 옮겨져요)'} · 시작부터 앉아 있던 게임은 모두 기록돼요 (중간에 나가도 도달한 라운드가 남아요) · 랭킹은 10게임부터</p>`;
}

export async function showProfile(server: string, pub: string) {
  const mine = pub === (await myPub());
  const m = modal(mine ? '내 기록' : '기록', '<p class="dim">불러오는 중…</p>');
  const body = m.querySelector<HTMLDivElement>('.winbody')!;
  try {
    const pr = (await (await fetch(`${httpBase(server)}/profile?p=${encodeURIComponent(pub)}`)).json()) as (Profile & { season?: number }) | null;
    if (pr?.season) setSeason(pr.season);
    if (mine && pr) myProfile = pr;
    body.innerHTML = pr ? profileTabs(pr, mine) : `<p>${seasonLabel() ? `${seasonLabel()} ` : ''}기록이 아직 없어요.</p><p class="dim small">시작부터 앉아서 플레이한 게임이 모두 기록됩니다 (중간 참여한 판은 제외). 기록은 이 브라우저에 연결됩니다.</p>`;
    wireProfileTabs(body);
    body.querySelectorAll<HTMLAnchorElement>('a[data-pub]').forEach((a) => {
      a.onclick = (e) => {
        e.preventDefault();
        m.remove();
        void showProfile(server, a.dataset.pub!);
      };
    });
  } catch {
    body.innerHTML = '<p class="bad">기록을 불러오지 못했어요</p>';
  }
}

/** Tap a ranking row (not its name) for its details: the hover text on a phone. */
function wireTips(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.hrow[data-tip]').forEach((r) => {
    r.onclick = (e) => {
      if (!(e.target as Element).closest('a')) r.classList.toggle('tipon');
    };
  });
}

/** /hof: this season's rankings, its number, the ended seasons' top 3 and my own row in each ranking. */
type SeasonHof = Hof & { season?: number; past?: PastSeason[]; me?: MyRanks };

const shortDate = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

interface HofCol {
  title: string;
  rows: HofRow[];
  value: (v: number) => string;
  sub: (r: { v: number; n: number }) => string; // small grey text (never wraps)
  tip: (r: { v: number; n: number }) => string; // the hover / tap text
  empty: string;
  me: MyRank | null | undefined;
  unranked: string; // my line when I have a record but no rank here
  noMe?: boolean; // a frozen season: no "my rank" line
}

function hofCol(c: HofCol, myPub: string): string {
  const row = (rank: number, nick: string, pub: string, r: { v: number; n: number }, cls = '') =>
    `<div class="hrow ${cls} ${pub && pub === myPub ? 'me' : ''}" title="${esc(c.tip(r))}" data-tip="${esc(c.tip(r))}">
      <span class="hrk ${rank <= 3 ? `medal m${rank}` : ''}">${rank}</span>
      ${pub ? `<a href="#" data-pub="${pub}" class="hnm">${esc(nick)}</a>` : `<span class="hnm">${esc(nick)}</span>`}
      <small class="hsub">${c.sub(r)}</small><b class="hv">${c.value(r.v)}</b></div>`;
  const body = c.rows.length ? c.rows.map((r, i) => row(i + 1, r.nick, r.pub, r)).join('') : `<p class="hempty">${c.empty}</p>`;
  const me = c.me;
  const mine = c.noMe
    ? ''
    : !me
    ? `<div class="hme dim">내 기록이 아직 없어요</div>`
    : me.rank
      ? `<div class="hme"><span class="hmelabel">내 순위</span>${row(me.rank, '나', '', me, 'mine')}</div>`
      : `<div class="hme dim">${c.unranked}</div>`;
  return `<div class="hcol"><h2>${c.title}</h2><div class="htab">${body}</div>${mine}</div>`;
}

function pastHtml(past: PastSeason[] | undefined): string {
  if (!past?.length) return '';
  const top = (rows: Hof['avg'], v: (r: Hof['avg'][number]) => string) => rows.map((r, i) => `${i + 1}. <a href="#" data-pub="${r.pub}">${esc(r.nick)}</a> ${v(r)}`).join(' · ') || '-';
  return `<details class="pastseasons"><summary>지난 시즌</summary>${[...past]
    .reverse()
    .map(
      (s) => `<div class="pastseason"><b>시즌 ${s.no}</b> <span class="dim small">${new Date(s.startedAt).toLocaleDateString('ko-KR')} ~ ${new Date(s.endedAt).toLocaleDateString('ko-KR')}</span>
        <p>평균 피해량: ${top(s.top.avg, (r) => fmtDmg(r.v))}</p>
        <p>최고 도달 라운드: ${top(s.top.round, (r) => `${r.v}R`)}</p>
        <p>클리어 횟수: ${top(s.top.clears, (r) => `${r.v}회`)}</p></div>`,
    )
    .join('')}</details>`;
}

type HofMode = 2 | 4 | 'vs' | 1;

// ---------------------------------------------------------------- 시즌 1 (frozen: src/data/season1.json, no request)
type S1Row = { nick: string; v: number; n: number };
type S1Player = { games: number; clears: number; best: number; games4?: number; best4?: number; vs?: [number, number, number]; awk?: string[] };
// (onestore: its own server and records from the start: no season 1)
const S1 = (ONESTORE ? { no: 1, startedAt: 0, endedAt: 0, hof: null, hof4: null, hofvs: null, players: {} } : SEASON1) as unknown as { no: number; startedAt: number; endedAt: number; hof: Record<string, S1Row[]> | null; hof4: Record<string, S1Row[]> | null; hofvs: Record<string, S1Row[]> | null; players: Record<string, S1Player> };
/** A player's season-1 summary (by nickname), if they played then. */
export const season1Of = (nick: string | undefined): S1Player | undefined => (nick ? S1.players[nick] : undefined);
/** 시즌 N (live) / 시즌 1 tabs, once a later season runs. */
const seasonTabs = (on: 'live' | 's1', live = seasonNo()) =>
  live > 1 && !ONESTORE ? `<div class="modetabs seasontabs"><button class="wbtn ${on === 'live' ? 'on' : ''}" data-hs="live">시즌 ${live}</button><button class="wbtn ${on === 's1' ? 'on' : ''}" data-hs="1">시즌 1</button></div>` : '';
/** The frozen season-1 rankings (read-only: no links, no "my rank"). */
function s1Html(mode: HofMode): string {
  const rows = (r: S1Row[] | undefined) => (r ?? []).map((x) => ({ ...x, pub: '' })) as unknown as HofRow[];
  const head = `${seasonTabs('s1')}${hofTabs(mode)}<p class="seasonhead"><span class="seasonchip">시즌 1</span> ${mode === 'vs' ? '2인 경쟁' : mode === 4 ? '4인' : mode === 1 ? '1인' : '2인'} 최종 랭킹 <span class="dim small">${new Date(S1.startedAt).toLocaleDateString('ko-KR')} ~ ${new Date(S1.endedAt).toLocaleDateString('ko-KR')} · 읽기 전용</span></p>`;
  if (mode === 'vs') {
    const h = S1.hofvs;
    return `${head}<div class="hofcols vscols">${[
      hofCol({ title: '승수', rows: rows(h?.wins).filter((r) => r.v >= 1), value: (v) => `${v}승`, sub: (r) => `${r.n}판`, tip: (r) => `${r.v}승 · ${r.n}판`, empty: '기록 없음', me: null, unranked: '', noMe: true }, ''),
      hofCol({ title: '승률', rows: rows(h?.rate), value: (v) => `${(v / 10).toFixed(1)}%`, sub: (r) => `${r.n}판`, tip: (r) => `승률 ${(v => (v / 10).toFixed(1))(r.v)}% · ${r.n}판`, empty: '기록 없음', me: null, unranked: '', noMe: true }, ''),
    ].join('')}</div>`;
  }
  const h = mode === 4 ? S1.hof4 : mode === 1 ? null : S1.hof; // (1인 began after season 1)
  return `${head}<div class="hofcols">${[
    hofCol({ title: '평균 피해량', rows: rows(h?.avg), value: fmtDmg, sub: (r) => `${r.n}게임`, tip: (r) => `게임당 평균 팀 피해량 ${fmtDmg(r.v)} · ${r.n}게임`, empty: '기록 없음', me: null, unranked: '', noMe: true }, ''),
    hofCol({ title: '최고 도달 라운드', rows: rows(h?.round), value: (v) => `${v}R`, sub: (r) => (r.n > 0 && r.n < 9e15 ? shortDate(r.n) : ''), tip: (r) => `${r.v}라운드`, empty: '기록 없음', me: null, unranked: '', noMe: true }, ''),
    hofCol({ title: '클리어 횟수', rows: rows(h?.clears).filter((r) => r.v >= 1), value: (v) => `${v}회`, sub: (r) => `${r.n}게임`, tip: (r) => `${r.v}/${r.n}게임`, empty: '기록 없음', me: null, unranked: '', noMe: true }, ''),
  ].join('')}</div>`;
}
/** The season tabs inside `body`: 시즌 1 shows the frozen rankings (its own mode tabs), the live tab goes back. */
function wireSeasonTabs(body: HTMLElement, live: (mode: HofMode) => void) {
  const s1 = (mode: HofMode) => {
    body.innerHTML = s1Html(mode);
    wireTips(body);
    body.querySelectorAll<HTMLButtonElement>('[data-hm]').forEach((b) => (b.onclick = () => s1(hofModeOf(b.dataset.hm))));
    body.querySelector<HTMLButtonElement>('[data-hs="live"]')!.onclick = () => live(mode);
  };
  const cur = () => hofModeOf(body.querySelector<HTMLButtonElement>('.modetabs:not(.seasontabs) .on')?.dataset.hm);
  body.querySelector<HTMLButtonElement>('[data-hs="1"]')?.addEventListener('click', () => s1(cur()));
}
/** 내 기록: a one-line season-1 summary (the frozen file), when the player had records then. */
function s1Line(nick: string | undefined): string {
  const p = season1Of(nick);
  if (!p || seasonNo() <= 1) return '';
  const parts = [p.games ? `2인 ${p.games}게임 · 클리어 ${p.clears} · 최고 ${p.best}라운드` : '', p.games4 ? `4인 ${p.games4}게임 · 최고 ${p.best4}라운드` : '', p.vs ? `경쟁 ${p.vs[0]}승 ${p.vs[1]}패` : ''].filter(Boolean);
  return `<p class="s1line"><span class="seasonchip">시즌 1</span> ${parts.join(' / ')}</p>`;
}
const hofTabs = (mode: HofMode) =>
  `<div class="modetabs">${([[2, '2인'], [4, '4인'], ['vs', '경쟁'], [1, '1인']] as const).map(([m, t]) => `<button class="wbtn ${mode === m ? 'on' : ''}" data-hm="${m}">${t}</button>`).join('')}</div>`;
const hofPath = (m: string | undefined) => (m === '4' ? '/hof?mode=4' : m === 'vs' ? '/hof?mode=vs' : m === '1' ? '/hof?mode=1' : '/hof');
const hofModeOf = (m: string | undefined): HofMode => (m === '4' ? 4 : m === 'vs' ? 'vs' : m === '1' ? 1 : 2);

/** 경쟁 rankings: 승수 and 승률 (10+ games), my row under each. */
function hofVsHtml(h: HofVs & { season?: number; me?: { wins: MyRank; rate: MyRank } }, me: string): string {
  const cols = [
    hofCol({ title: '승수', rows: (h.wins ?? []).filter((r) => r.v >= 1), value: (v) => `${v}승`, sub: (r) => `${r.n}판`, tip: (r) => `${r.v}승 · ${r.n}판 · 승률 ${pct(r.v, r.n)}`, empty: '아직 승리한 장수가 없습니다 — 첫 승리에 도전!', me: h.me?.wins, unranked: '내 승리: 아직 없어요' }, me),
    hofCol({ title: '승률', rows: h.rate ?? [], value: (v) => `${(v / 10).toFixed(1)}%`, sub: (r) => `${r.n}판`, tip: (r) => `승률 ${(r.v / 10).toFixed(1)}% · ${r.n}판`, empty: `${VS.rateMin}판 이상 한 장수가 아직 없어요`, me: h.me?.rate, unranked: `내 승률: ${VS.rateMin}판부터 올라가요` }, me),
  ];
  return `
    ${seasonTabs('live', h.season)}
    ${hofTabs('vs')}
    ${h.season ? `<p class="seasonhead"><span class="seasonchip">시즌 ${h.season}</span> 2인 경쟁 랭킹</p>` : ''}
    <div class="hofcols vscols">${cols.join('')}</div>
    <p class="dim small">2인 경쟁 승패만 · 협동 랭킹과 따로 · 승률은 ${VS.rateMin}판 이상 · 이름을 누르면 기록</p>`;
}

function hofHtml(h: SeasonHof, mode: HofMode = 2, me = ''): string {
  if (mode === 'vs') return hofVsHtml(h as unknown as HofVs, me);
  const reached = (n: number) => (n < 9e15 && n > 0 ? new Date(n).toLocaleDateString('ko-KR') : '');
  // fewer than RECORDS.rankMinGames recorded games: on record, not ranked yet
  const games = h.me?.avg?.n ?? 0;
  const young = games > 0 && games < RECORDS.rankMinGames ? `순위는 ${RECORDS.rankMinGames}게임부터예요 (지금 ${games}게임)` : '';
  const cols = [
    hofCol({ title: '평균 피해량', rows: h.avg ?? [], value: fmtDmg, sub: (r) => `${r.n}게임`, tip: (r) => `게임당 평균 팀 피해량 ${fmtDmg(r.v)} · ${r.n}게임`, empty: '아직 기록이 없어요', me: h.me?.avg, unranked: young }, me),
    hofCol({ title: '최고 도달 라운드', rows: h.round ?? [], value: (v) => `${v}R`, sub: (r) => (reached(r.n) ? shortDate(r.n) : ''), tip: (r) => `${r.v}라운드${reached(r.n) ? ` · ${reached(r.n)} 도달` : ''}`, empty: '아직 기록이 없어요', me: h.me?.round, unranked: young }, me),
    hofCol({ title: '클리어 횟수', rows: (h.clears ?? []).filter((r) => r.v >= 1), value: (v) => `${v}회`, sub: (r) => `${r.n}게임`, tip: (r) => `클리어율 ${pct(r.v, r.n)} · ${r.v}/${r.n}게임`, empty: '아직 클리어한 장수가 없습니다 — 첫 클리어에 도전!', me: h.me?.clears, unranked: young || '내 클리어: 아직 없어요' }, me),
  ];
  return `
    ${seasonTabs('live', h.season)}
    ${hofTabs(mode)}
    ${h.season ? `<p class="seasonhead"><span class="seasonchip">시즌 ${h.season}</span> ${mode === 4 ? '4인' : mode === 1 ? '1인' : '2인'} 랭킹</p>` : ''}
    <div class="hofcols">${cols.join('')}</div>
    <p class="dim small">${mode === 1 ? '1인 플레이만 · 협동 랭킹과 따로 · 10게임부터 순위 · 게임이 끝나거나 나갈 때 한 번 기록' : '팀 피해량 기준 · 시작부터 앉아 있던 게임은 모두 기록 · 10게임부터 순위 · 게임이 끝날 때 갱신'} · 이름을 누르면 기록 · 기록과 랭킹은 시즌마다 새로 시작</p>
    ${mode === 2 ? pastHtml(h.past) : ''}`;
}

/**
 * 기록지 (title screen): 명예의 전당 / 내 기록 / a name search, as tabs of one window. Each tab or search is one GET
 * (one or two storage reads); nothing refreshes by itself.
 */
export function showRecordBook(server: string) {
  const m = modal('기록지', `
    <div class="rbtabs"><button data-tab="hof" class="wbtn on">명예의 전당</button><button data-tab="me" class="wbtn">내 기록</button>
      <span class="rbsearch"><input id="rbname" maxlength="13" placeholder="이름으로 찾기"><button id="rbfind" class="wbtn">검색</button></span></div>
    <div class="rbbody"><p class="dim">불러오는 중…</p></div>`);
  const body = m.querySelector<HTMLDivElement>('.rbbody')!;
  const tabs = [...m.querySelectorAll<HTMLButtonElement>('.rbtabs [data-tab]')];
  const links = () =>
    body.querySelectorAll<HTMLAnchorElement>('a[data-pub]').forEach((a) => {
      a.onclick = (e) => {
        e.preventDefault();
        void open(`/profile?p=${encodeURIComponent(a.dataset.pub!)}`, a.dataset.pub!);
      };
    });
  const open = async (path: string, pub = '') => {
    tabs.forEach((t) => t.classList.toggle('on', (t.dataset.tab === 'hof' && path.startsWith('/hof')) || (t.dataset.tab === 'me' && pub === 'me')));
    body.innerHTML = '<p class="dim">불러오는 중…</p>';
    try {
      const me = await myPub();
      const mine = pub === 'me' || pub === me;
      const url = pub === 'me' ? `/profile?p=${encodeURIComponent(me)}` : path.startsWith('/hof') ? `${path}${path.includes('?') ? '&' : '?'}me=${me}` : path;
      const data = await (await fetch(`${httpBase(server)}${url}`)).json();
      if (data?.season) setSeason(data.season);
      if (path.startsWith('/hof')) body.innerHTML = hofHtml(data as SeasonHof, path.includes('mode=4') ? 4 : path.includes('mode=vs') ? 'vs' : path.includes('mode=1') ? 1 : 2, me);
      else if (mine && data) myProfile = data as Profile;
      if (!path.startsWith('/hof')) body.innerHTML = data ? profileTabs(data as Profile, mine) : `${mine ? s1Line(account()?.nick) : ''}<p>${seasonLabel() ? `${seasonLabel()} ` : ''}${path.startsWith('/find') ? '그 이름의 기록이 없어요.' : '기록이 아직 없어요.'}</p><p class="dim small">시작부터 앉아서 플레이한 게임이 모두 기록됩니다 (중간 참여한 판은 제외).</p>`;
      if (path.startsWith('/hof')) wireSeasonTabs(body, (mode) => void open(hofPath(mode === 2 ? undefined : String(mode))));
      links();
      wireProfileTabs(body);
      wireTips(body);
      body.querySelectorAll<HTMLButtonElement>('[data-hm]').forEach((b) => (b.onclick = () => void open(hofPath(b.dataset.hm))));
    } catch {
      body.innerHTML = '<p class="bad">불러오지 못했어요</p>';
    }
  };
  tabs[0].onclick = () => void open('/hof');
  tabs[1].onclick = () => void open('/profile', 'me');
  const name = m.querySelector<HTMLInputElement>('#rbname')!;
  const find = () => name.value.trim() && void open(`/find?n=${encodeURIComponent(name.value.trim())}`);
  m.querySelector<HTMLButtonElement>('#rbfind')!.onclick = find;
  name.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) find(); // block body: returning false would cancel the key
  };
  void open('/hof');
}

export async function showHallOfFame(server: string, mode: HofMode = 2, into?: HTMLElement) {
  const m = into ? null : modal('명예의 전당', '<p class="dim">불러오는 중…</p>');
  const body = into ?? m!.querySelector<HTMLDivElement>('.winbody')!;
  try {
    const me = await myPub();
    const h = (await (await fetch(`${httpBase(server)}/hof?${mode === 4 ? 'mode=4&' : mode === 'vs' ? 'mode=vs&' : mode === 1 ? 'mode=1&' : ''}me=${me}`)).json()) as SeasonHof;
    if (h.season) setSeason(h.season);
    body.innerHTML = hofHtml(h, mode, me);
    wireSeasonTabs(body, (md) => void showHallOfFame(server, md, body));
    wireTips(body);
    body.querySelectorAll<HTMLButtonElement>('[data-hm]').forEach((b) => (b.onclick = () => void showHallOfFame(server, hofModeOf(b.dataset.hm), body)));
    body.querySelectorAll<HTMLAnchorElement>('a[data-pub]').forEach((a) => {
      a.onclick = (e) => {
        e.preventDefault();
        (m ?? body.closest('.modal'))?.remove();
        void showProfile(server, a.dataset.pub!);
      };
    });
  } catch {
    body.innerHTML = '<p class="bad">불러오지 못했어요</p>';
  }
}
