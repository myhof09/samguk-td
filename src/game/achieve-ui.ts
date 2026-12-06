// 업적 window (대문의 업적): every achievement by group with its tier, condition, title and progress (hidden ones stay
// "???" until unlocked), and the 칭호 picker (the one shown next to the nickname everywhere). Titles render with
// titleTag(id) in the room list, the room lobby, the rankings, the 기록지, spectating and the game details. After a game
// one request looks for new achievements and shows them (nothing before this update counts; src/net/achieve.ts).

import { ACH_BY_ID, ACHS, achProgress, augCombosFound, augGensOf, GROUPS, SEASON_TITLES, TIER_NAME, type AchState } from '../net/achieve';
import { AUG_GENERALS } from '../../config/augment';
import { titleBadge, titleText } from './titles';
import { noteItems } from './items-ui';
import { noteMyths } from './mythic-ui';
import { validAccount } from './auth';
import { myPub, myUid } from './records-ui';
import { t, td, tt } from '../i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
const httpBase = (ws: string) => ws.replace(/^ws/, 'http');
interface AchView {
  st: AchState | null;
  titles: string[];
  ti: string;
  season: number;
}

let lastAch: AchView | null = null; // the last achievements read (the 증강 개인 도감 uses it: no request of its own)
async function loadAch(server: string): Promise<AchView> {
  const r = await fetch(`${httpBase(server)}/ach?p=${await myPub()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  const v = (await r.json()) as AchView;
  lastAch = v;
  noteItems(v.st?.items, v.st?.itemSeen); // (일기토 도감)
  noteMyths(v.st?.myth); // (신화 도감)
  return v;
}

function who() {
  const a = validAccount();
  let nick = '';
  try {
    nick = (localStorage.getItem('samguk-nick') || '').trim().slice(0, 12);
  } catch {
    /* blocked */
  }
  return { pid: myUid(), u: myUid(), ...(a ? { t: a.token } : {}), nick: a?.nick ?? (nick || t('무명')) };
}

/** 증강 개인's 장수 achievements: the 20 archer generals' faces, the ones done in colour (portraits as in aug-pick.ts). */
const AUG_GEN_ACH: Record<string, 'g30' | 'g50'> = { augGen5: 'g30', augGenAll: 'g30', augGen50All: 'g50' };
type Face = (name: string) => string;
function augFaces(st: AchState | null, key: 'g30' | 'g50', face: Face): string {
  const done = new Set(augGensOf(st?.aug?.[key] ?? 0));
  return `<span class="achfaces">${AUG_GENERALS.map((g) => {
    const url = face(g.name);
    return `<i class="${done.has(g.name) ? 'on' : ''}" title="${esc(td(g.name))}">${url ? `<img src="${url}" alt="" draggable="false">` : esc(td(g.name).slice(0, 1))}</i>`;
  }).join('')}</span>`;
}

const tierBadge = (tier: number) => `<span class="achtier at${tier}">${td(TIER_NAME[tier])}</span>`;

function listHtml(v: AchView, face: Face = () => ''): string {
  const st = v.st;
  const got = Object.keys(st?.got ?? {}).length;
  const head = `<p class="achsum">${esc(tt`${got} / ${ACHS.length} 달성`)}${st ? '' : ` · ${esc(t('이번 업데이트 이후의 게임부터 기록돼요'))}`}</p>`;
  return (
    head +
    GROUPS.map((g) => {
      const rows = ACHS.filter((a) => a.group === g)
        .map((a) => {
          const at = st?.got[a.id];
          const secret = a.hidden && !at;
          const p = achProgress(a, st);
          const prog = !at && p && p[1] > 1 ? `<span class="achprog"><i style="width:${((p[0] / p[1]) * 100).toFixed(0)}%"></i><small>${p[0].toLocaleString()} / ${p[1].toLocaleString()}</small></span>` : '';
          const ttl = a.title ? titleBadge(secret ? '???' : td(a.title), a.red ? 'red' : a.tier) : '';
          return `<div class="achrow${at ? ' got' : ''}">${tierBadge(a.tier)}<div class="achmain"><b>${secret ? '???' : esc(td(a.name))}</b><small>${secret ? t('숨은 업적') : esc(td(a.cond))}</small>${prog}${AUG_GEN_ACH[a.id] && !at ? augFaces(st, AUG_GEN_ACH[a.id], face) : ''}</div><div class="achside">${ttl}${at ? `<small class="achat">${new Date(at).toLocaleDateString()}</small>` : ''}</div></div>`;
        })
        .join('');
      return `<h2>${td(g)}</h2><div class="achlist">${rows}</div>`;
    }).join('') +
    `<h2>${t('시즌 칭호')}</h2><p class="dim small">${t('이번 시즌 랭킹에 있는 동안만 달 수 있어요. 시즌이 끝나면 사라져요.')}</p><div class="achlist">${SEASON_TITLES.map((s) => `<div class="achrow${v.titles.includes(s.id) ? ' got' : ''}"><span class="achtier at4">${t('시즌')}</span><div class="achmain"><b>${esc(titleText(s.id))}</b><small>${esc(seasonCond(s.kind))}</small></div></div>`).join('')}</div>`
  );
}

function seasonCond(kind: string): string {
  return kind === 'time1' ? t('정복 시간 랭킹 1위') : kind === 'time10' ? t('정복 시간 랭킹 10위 안') : kind === 'round1' ? t('최고 라운드 랭킹 1위') : t('경쟁 승수 랭킹 1위');
}

function pickerHtml(v: AchView): string {
  const opts = [`<option value="">${t('칭호 없음')}</option>`, ...v.titles.map((id) => `<option value="${esc(id)}"${id === v.ti ? ' selected' : ''}>${esc(titleText(id))}</option>`)].join('');
  return `<div class="achpick"><label>${t('내 칭호')} <select id="achsel" class="uisel">${opts}</select></label><span id="achmsg" class="dim small" role="status"></span></div>
    <p class="dim small">${t('닉네임 옆에 보여요 (로비, 방 목록, 랭킹, 관전, 게임 상세) · 난이도 쉬움 게임은 업적에 들어가지 않아요')}</p>`;
}

/** Open the 업적 window. */
export async function showAchievements(server: string) {
  const m = document.createElement('div');
  m.className = 'modal creditsmodal recmodal achmodal';
  m.innerHTML = `<div class="win hanji"><div class="winhead wood"><b>${t('업적')}</b><button class="icon">✕</button></div><div class="winbody"><p class="dim">${t('불러오는 중...')}</p></div></div>`;
  const close = () => m.remove();
  m.querySelector<HTMLButtonElement>('.icon')!.onclick = close;
  m.onclick = (e) => e.target === m && close();
  document.body.append(m);
  const body = m.querySelector<HTMLDivElement>('.winbody')!;
  let v: AchView;
  try {
    v = await loadAch(server);
  } catch {
    body.innerHTML = `<p class="bad">${t('불러오지 못했어요')}</p>`;
    return;
  }
  markSeen(v.st);
  let face: Face = () => '';
  try {
    const [{ portraitUrl }, { getDef }] = await Promise.all([import('./unitcard'), import('../sim')]);
    face = (name) => portraitUrl(getDef(`g:${name}`));
  } catch {
    /* no faces: the names' first letters */
  }
  body.innerHTML = pickerHtml(v) + listHtml(v, face);
  const sel = body.querySelector<HTMLSelectElement>('#achsel')!;
  const msg = body.querySelector<HTMLSpanElement>('#achmsg')!;
  sel.onchange = async () => {
    sel.disabled = true;
    msg.textContent = '';
    try {
      const r = await fetch(`${httpBase(server)}/title`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...who(), title: sel.value }) });
      const d = (await r.json()) as { ok?: boolean; error?: string };
      msg.textContent = d.ok ? t('저장했어요') : td(d.error ?? '실패했어요');
    } catch {
      msg.textContent = t('실패했어요');
    }
    sel.disabled = false;
  };
}

// ---------------------------------------------------------------- new achievements after a game

const SEEN = 'samguk-ach-seen';
function seenSet(): Set<string> | null {
  try {
    const v = localStorage.getItem(SEEN);
    return v === null ? null : new Set(JSON.parse(v) as string[]);
  } catch {
    return null;
  }
}
function markSeen(st: AchState | null) {
  try {
    localStorage.setItem(SEEN, JSON.stringify(Object.keys(st?.got ?? {})));
  } catch {
    /* blocked */
  }
}

/** After a game: the server records it a moment after the end, then one request; new achievements pop up. */
export function checkNewAchievements(server: string, delayMs = 6000) {
  setTimeout(async () => {
    try {
      const v = await loadAch(server);
      const seen = seenSet() ?? new Set<string>();
      const fresh = Object.keys(v.st?.got ?? {}).filter((id) => !seen.has(id) && ACH_BY_ID[id]);
      markSeen(v.st);
      fresh.forEach((id, i) => setTimeout(() => popup(id), i * 3500));
    } catch {
      /* offline: shown in the 업적 window later */
    }
  }, delayMs);
}

function popup(id: string) {
  const a = ACH_BY_ID[id];
  const el = document.createElement('div');
  el.className = 'achpop';
  el.innerHTML = `${tierBadge(a.tier)}<div><small>${t('업적 달성')}</small><b>${esc(td(a.name))}</b>${a.title ? `<span>${esc(tt`칭호 「${td(a.title)}」`)}</span>` : ''}</div>`;
  document.body.append(el);
  setTimeout(() => el.classList.add('out'), 3000);
  setTimeout(() => el.remove(), 3600);
}

/** 증강 개인's combo 도감: the named combos this player has ever found (the titles system; [] when offline / not loaded). */
/** The named combos this player found in earlier games: from the achievements already read (after a game / the 업적
 *  window), never a request of its own. */
export async function fetchAugCombos(_server: string): Promise<string[]> {
  return augCombosFound(lastAch?.st?.aug);
}
