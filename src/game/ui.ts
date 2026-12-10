// In-game HUD inside the stage (wood / hanji panels over the map's scenery, never over the boards):
// top bar (round, timer, castle HP, enemies, spectators, menu icons), my team's bar under my board, an info
// card above it (selection / next wave), a compact box for the other team, collapsible chat, settings and
// help windows. Developer controls only with ?dev=1. Reads sim state, sends commands through the client.

import { mountAugUi } from './aug-hud';
import { ITEM_BY_ID } from '../../config/items';
import { noteAvatarEvents } from './avatar';
import { titleTag } from './titles';
import { mountAnnouncer } from './announce';
import { mountRewardFx } from './rewardfx';
import { mountOathFx } from './oathfx';
import { mountInkFx } from './inkfx';
import { mountHudFit } from './hudfit';
import { mountRealmFx } from './realmfx';
import { COMBO_EFFECT, mountComboFx } from './combofx';
import { drawPortrait, ICON, unitCardHtml } from './unitcard';
import { MYTH } from '../../config/mythic';
import { INF } from '../../config/infinite';
import { BALANCE, CATEGORIES, FIRST_GENERAL_TIER, GENERALS, type Category } from '../../config/balance';
import {
  barracksOf,
  bossAhead,
  counterMultiplier,
  countersOf,
  centerCount,
  isCenterCell,
  isLocked,
  counterIndex,
  getDef,
  isBossRound,
  lastRound,
  themeRound,
  mergeCandidates,
  mergePickable,
  mergeSets,
  ticksLeft,
  TPS,
  upgradeCost,
  refundValue,
  type Seat,
  type SimEvent,
  type TeamId,
  mergeOdds,
  activeSynergies,
  hasFallen,
  ownScope,
  vsBacklog,
  vsPaused,
  vsWaveLeft,
  roundSeconds,
  type ActiveSynergy,
  realmCount,
  realmOn,
  sharedUpgrades,
  upgradeBuyers,
  type SimState,
  comboOnUnit,
} from '../sim';
import { NET, SEAT_NAMES } from '../net/protocol';
import { uiArtUrl } from './uiart';
import { kitUrl, mountHudKit } from './hudkit';
import { TEAM_NAME, teamCls, teamLabel } from './teams';
import { flagHtml, kingdomColor } from './kingdoms';
import { mountStorage } from './storage-ui';
import type { ChatPanel } from './chat';
import type { Client } from './client';
import { cancelMerge, confirmMerge, enterMerge, mergeBusy, mergePickReadyNow, requestMerge } from './merge';
import { DIFF_UI, diffBadge } from './difficulty';
import { prefs, savePrefs } from './prefs';
import { CATEGORY_KO, KIND_KO, TIER_KO } from './scene';
import { onPhoneLayout, toggleFullscreen } from './stage';
import { canFullscreen, onFullscreenChange } from './fullscreen';
import { rangeInput, toggleBtn } from './controls';
import { PHONE_CAM } from './res';
import { showCredits } from './credits';
import { fmtDmg } from './records-ui';
import { showVsOutcome } from './vsresult';
import { topGenerals } from '../net/records';
import { audio } from './audio';
import { onBack, sdkInfo } from '../platform/onestore';
import { sheetsChanged } from './backkey';
import { BOSS_NAME } from '../../config/bosses';
import { langSelect, t, td, tt } from '../i18n';
import { GLOBAL } from '../edition';
import { nameModeSelect } from './names';
import { partyBar, partyView } from './partyview';

const GROUP_KO = [t('일반~정예'), t('희귀~전설'), t('고대')];
const CARD_LINES = 4; // info card: wave lines + newest events
const LOG_FADE_MS = 6000;
const LOG_KEEP_MS = 9000;
// attacker -> target counter index (BALANCE.counter order) shown as icons
const MATCH_ICON = ['–', '▲▲', '▲', '▼', '▼▼'];
const MATCH_CLS = ['even', 'up2', 'up1', 'down1', 'down2'];
const TIER_CSS = [0, 1, 2, 3, 4, 5].map((i) => `var(--tier-${i})`); // the shared grade colours (src/style.css GRADE COLOURS)
const catSpan = (c: Category) => `<span class="cat cat-${c}">${CATEGORY_KO[c]}</span>`;
const pct = (m: number) => `${m > 1 ? '+' : ''}${Math.round((m - 1) * 100)}%`;

const escName = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** 을 after a final consonant, else 를 (하후돈을, 허저를). */
const objectParticle = (word: string) => {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return c >= 0 && c < 11172 && c % 28 ? t('을') : t('를');
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** "검 ▲▲ · 창 – · ..." : how each of our categories fares against an enemy category. */
function matchupHtml(enemy: Category): string {
  return CATEGORIES.map((c) => {
    const i = counterIndex(c, enemy);
    return `<span class="mu">${catSpan(c)}<b class="${MATCH_CLS[i]}">${MATCH_ICON[i]}</b></span>`;
  }).join(' ');
}

/** The categories that beat `enemy` (▲▲ / ▲), for the compact wave line: "검▲ 창▲▲". */
function strongHtml(enemy: Category): string {
  return CATEGORIES.map((c) => ({ c, i: counterIndex(c, enemy) }))
    .filter((m) => m.i === 1 || m.i === 2)
    .map((m) => `<span class="mu">${catSpan(m.c)}<b class="${MATCH_CLS[m.i]}">${MATCH_ICON[m.i]}</b></span>`)
    .join(' ');
}

/** The coming boss (round before it) or the live one: name, category and the categories that counter it. */
const BOSS_WARN_ROUNDS = 3; // the boss line and the counter highlight start this many rounds before a boss
/** "3라운드 뒤 보스", "2라운드 뒤 보스", "다음 보스", "보스" (alive). */
const bossLabel = (inRounds: number) => (inRounds === 0 ? t('보스') : inRounds === 1 ? t('다음 보스') : tt`${inRounds}라운드 뒤 보스`);

/** Rewrite a button's content only when it changed: a rewrite between mouse down and up loses the click. */
function setHtml(e: HTMLElement, html: string) {
  if (e.dataset.html !== html) e.innerHTML = e.dataset.html = html;
}

/** "보스 처치 보상 (두 팀 각각 1명): 정예 60% · 희귀 30% · 전설 10%" (tooltip of the boss preview). */
export function bossRewardText(round: number): string {
  const w = BALANCE.bossReward[round];
  if (!w) return t('보스 처치 보상: 없음 (마지막 보스)');
  const names = [t('일반'), t('숙련'), t('정예 병사'), t('희귀 장수'), t('전설 장수'), t('고대 장수')];
  return tt`보스 처치 보상 (두 팀 각각 1명): ${w.map((p, t) => (p ? `${names[t]} ${p}%` : '')).filter(Boolean).join(' · ')}`;
}

function bossLine(s: Client['sim']): string {
  const b = bossAhead(s, BOSS_WARN_ROUNDS);
  if (!b) return '';
  const good = countersOf(b.category).map((c) => `${catSpan(c)} <b class="up2">+${Math.round((counterMultiplier(c, b.category, true) - 1) * 100)}%</b>`);
  return tt`<div class="bossline" title="${bossRewardText(b.round)}">${bossLabel(b.inRounds)}: <b>${td(BOSS_NAME[b.round] ?? '')}</b> (${catSpan(b.category)}) — 유리: ${good.join(', ')}</div>`;
}

const ENEMY_TIER_KO: Record<string, string> = { normal: t('일반'), rare: t('희귀'), elite: t('정예'), legend: t('전설'), boss: t('보스') };

/** 곽가 on the team's field: exact composition of the next wave (per spawn gate), from the sim's prebuilt wave. */
function guojiaPreview(s: Client['sim'], team: TeamId): string {
  if (!s.nextWave.length || !s.units.some((u) => u.team === team && u.cell >= 0 && getDef(u.def).skill === 'guojia')) return '';
  const cats = CATEGORIES.map((c) => [c, s.nextWave.filter((w) => w.category === c).length] as const).filter(([, n]) => n > 0);
  const tiers = Object.keys(ENEMY_TIER_KO)
    .map((t) => [t, s.nextWave.filter((w) => w.tier === t).length] as const)
    .filter(([t, n]) => n > 0 && t !== 'normal');
  return (
    tt`<div class="good">곽가 십승십패: 입구마다 ${s.nextWave.length}명 · ` +
    cats.map(([c, n]) => `${catSpan(c)}${n}`).join(' ') +
    (tiers.length ? ' · ' + tiers.map(([t, n]) => `${ENEMY_TIER_KO[t]} ${n}`).join(' ') : '') +
    '</div>'
  );
}

/** Help window: counters, merging, tiers, controls. */
function helpHtml(): string {
  const order: Category[] = ['sword', 'spear', 'cavalry', 'bow', 'strategist'];
  const cycle = [...order, order[0]].map(catSpan).join(' <b>→</b> ');
  const C = BALANCE.counter;
  const head = CATEGORIES.map((c) => `<th>${catSpan(c)}</th>`).join('');
  const rows = CATEGORIES.map(
    (a) =>
      `<tr><th>${catSpan(a)}</th>${CATEGORIES.map((d) => {
        const i = counterIndex(a, d);
        return `<td class="${MATCH_CLS[i]}">${MATCH_ICON[i]} ${pct(C[i])}</td>`;
      }).join('')}</tr>`,
  ).join('');
  const tiers = TIER_KO.map((t, i) => `<span class="tierchip" style="--c:${TIER_CSS[i]}">${t}</span>`).join(' ');
  return tt`
    <h2>상성</h2>
    <p>${cycle}<br>화살표 방향으로 강해요: 앞의 병종이 다음 병종을 잘 잡아요.</p>
    <p class="legend"><b class="up2">▲▲ ${pct(C[1])}</b> · <b class="up1">▲ ${pct(C[2])}</b> · <b class="even">– 0%</b> · <b class="down1">▼ ${pct(C[3])}</b> · <b class="down2">▼▼ ${pct(C[4])}</b></p>
    <table class="mutable"><tr><th>공격＼적</th>${head}</tr>${rows}</table>
    <h2>합성</h2>
    <p><b>합성 버튼</b>(아래 바, 숫자 = 합칠 수 있는 묶음 수): 등급별 줄을 누르면 그 등급의 묶음을 <b>한 번에 모두</b> 합칩니다.
    묶음 = <b>같은 등급 ${BALANCE.merge.count}명</b>이면 병사든 무장이든, 병종이 달라도 됩니다. 필드 왼쪽 위부터 오른쪽 아래, 그다음 병영 순서로 묶고,
    남는 유닛은 그대로 둡니다. 결과는 묶음의 첫 유닛 자리에 나타나요. 잠금(L)한 유닛과 중앙에서 대기 중인 유닛은 빠집니다. 고대는 합성하지 않아요.</p>
    <p><b>직접 합성</b>: 유닛을 클릭하면 같은 등급의 짝이 빛나고, 정보 카드의 합성 버튼이나 M으로 합성합니다 (같은 유닛을 다시 클릭하면 선택 해제).</p>
    <p>결과 등급 (재료 등급별):<br>${[0, 1, 2, 3, 4].map((t) => `${TIER_KO[t]} → ${mergeOdds(t).map((p, r) => (p > 0 ? `${TIER_KO[r]} ${Math.round(p * 100)}%` : '')).filter(Boolean).join(' · ')}`).join('<br>')}<br>
    결과 병종은 셋 중 <b>가장 많은 병종</b>이고, 셋이 모두 다르면 셋 중 하나가 무작위로 정해집니다.</p>
    <h2>강화 되돌리기</h2>
    <p><b>강화</b>: 단계마다 그 등급 묶음의 기본 공격력 +${Math.round(BALANCE.upgrades.atkPerLevel[0] * 100)}%. 필드에서 강한 유닛이 많은 묶음을 올리면 같은 돈의 뽑기보다 강해집니다.</p>
    <p>강화 버튼 옆 ↩: 그 줄의 가장 높은 단계를 1단계 되돌리고, 그 단계에 쓴 코인의 ${Math.round(BALANCE.upgrades.refundRate * 100)}%(내림)를 돌려받습니다. 팀 전체 유닛이 약해지니 꼭 필요할 때만(예: 후반에 중요한 뽑기를 위해).</p>
    <h2>등급</h2>
    <p>${tiers}</p>
    <h2>조작</h2>
    <p>드래그: 이동 / 배치 (병영 칸 = 보관, 가운데 보라색 칸 = 중앙: 팀당 ${BALANCE.center.maxUnitsPerTeam}명, 들어가면 60초 고정, 통로 적만 공격)<br>
    판매: 유닛을 고른 뒤 정보 카드의 판매 버튼 또는 S (희귀 이상은 확인을 한 번 더 받습니다) · 우클릭: 선택 해제 · 마우스를 올리면 유닛 정보<br>
    키: D 뽑기 · M 합성 · S 판매 · B 병영으로 · L 잠금 · Esc 선택 해제 · Space 일시정지</p>`;
}

const GENERAL_NAME: Record<string, string> = Object.fromEntries(Object.values(GENERALS).flat().map((g) => [g.id, g.name]));

/** 진영 통일 progress (the whole team's fields): a flag and n/realm.need per kingdom that has any; the missing ones on hover. */
function realmLine(s: SimState): string {
  const parts = BALANCE.realm.kingdoms
    .map((k) => {
      const c = realmCount(s, k);
      if (!c.n) return '';
      const on = realmOn(s, k);
      const tip = on ? tt`${td(BALANCE.realm.names[k])} 발동 중` : tt`${td(BALANCE.realm.names[k])}까지 없는 장수: ${c.missing.map((id) => GENERAL_NAME[id] ?? id).join(', ')}`;
      return `<span class="rk ${on ? 'on' : ''}" title="${tip}">${flagHtml(k, 's', tip)}${td(k)} ${Math.min(c.n, BALANCE.realm.need)}/${BALANCE.realm.need}</span>`;
    })
    .filter(Boolean);
  return parts.length ? tt`<div class="realmrow">진영 통일 ${parts.join('')}</div>` : '';
}

export function mountUi(client: Client, newGame: () => void, leaveRoom: () => void, chat: ChatPanel, dev = false) {
  mountHudKit(); // the GPT HUD kit's files, when they exist (frames, buttons, icons)
  // `data-kit`: which kit icon a button / box shows in front (CSS, only when that icon file exists)
  const kit = <T extends HTMLElement>(e: T, icon: string): T => ((e.dataset.kit = icon), e);
  const hud = document.getElementById('hud')!;
  const game = document.getElementById('game')!;
  mountAnnouncer(client, document.getElementById('stage')!, game);
  mountRewardFx(client, document.getElementById('stage')!);
  mountOathFx(client, document.getElementById('stage')!);
  mountInkFx(client, document.getElementById('stage')!);
  mountRealmFx(client, document.getElementById('stage')!);
  mountComboFx(client, document.getElementById('stage')!);
  // the map canvas cannot take focus: clicking it releases a text field (chat), so the hotkeys work again
  game.addEventListener('pointerdown', () => {
    const a = document.activeElement;
    if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement) a.blur();
  });
  if (dev) document.body.classList.add('dev');

  // ---------------- top bar
  const top = el('div', 'topbar wood');
  const chips = el('div', 'chips');
  // 개인 모드 넘겨 보기: a square under the round chip shows that member's game (pointerdown: the chips are redrawn often)
  chips.addEventListener('pointerdown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pv]');
    if (b) (e.preventDefault(), e.stopPropagation(), partyView(Number(b.dataset.pv)));
  });
  const icons = el('div', 'icons');
  // rare actions (항복, 설정, 도움말, 전체 화면, 나가기): a drop-down under ☰ 메뉴
  // each item: a gold line icon + the text
  const MENU_ICON: Record<string, string> = {
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3c-.6.3-.9.7-.9 1.3v.6M12 16.8v.1"/>',
    full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    exit: '<path d="M14 4h5v16h-5"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
    flag: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>',
  };
  // the GPT icons, when present: the title set's (설정, 도움말), the HUD kit's (전체 화면, 나가기)
  const MENU_ART: Record<string, () => string | undefined> = {
    gear: () => uiArtUrl('icon_settings.png'),
    help: () => uiArtUrl('icon_howto.png'),
    full: () => kitUrl('icon_fullscreen'),
    exit: () => kitUrl('icon_exit'),
  };
  const menuItem = (icon: string, label: string, cls = '') => {
    const b = el('button', `wbtn ${cls}`);
    const art = MENU_ART[icon]?.();
    if (art) {
      b.innerHTML = `<i class="art"><img src="${art}" alt=""></i><span>${label}</span>`;
      return b;
    }
    b.innerHTML = `<i><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${MENU_ICON[icon]}</svg></i><span>${label}</span>`;
    return b;
  };
  const gearBtn = menuItem('gear', t('설정'));
  const helpBtn = menuItem('help', t('도움말 (상성 · 합성 · 등급)'));
  const fullBtn = menuItem('full', t('전체 화면'));
  fullBtn.onclick = toggleFullscreen; // (src/game/fullscreen.ts: right inside the tap; a refusal shows a toast)
  // the label says what a tap does: 전체 화면 / 전체 화면 끝내기
  onFullscreenChange((on) => {
    const sp = fullBtn.querySelector('span');
    if (sp) sp.textContent = on ? t('전체 화면 끝내기') : t('전체 화면');
  });
  // (inside the ONE store app the game already has the whole screen, and the page may not go full screen there)
  // (inside the ONE store app the game has the whole screen already; iPhone Safari has no page full screen: the
  // home-screen hint instead, src/game/fullscreen.ts)
  const fullOk = () => (fullBtn.style.display = sdkInfo() || !canFullscreen() ? 'none' : '');
  // 확인 창, drawn by the game (not window.confirm: a browser told to block this site's dialogs answers "cancel" at
  // once, and 항복 / 강화 환불 / 장수 판매 / 나가기 then did nothing)
  const askModal = el('div', 'modal askmodal');
  const ask = (text: string, yes = t('확인')): Promise<boolean> =>
    new Promise((done) => {
      const box = el('div', 'win hanji');
      const body = el('div', 'winbody', text);
      const row = el('div', 'askrow');
      const ok = el('button', 'wbtn primary', yes);
      const no = el('button', 'wbtn', t('취소'));
      const close = (v: boolean) => {
        askModal.style.display = 'none';
        askModal.replaceChildren();
        sheetsChanged();
        window.removeEventListener('keydown', key, true);
        done(v);
      };
      const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' && e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        close(e.key === 'Enter');
      };
      ok.onclick = () => close(true);
      no.onclick = () => close(false);
      askModal.onclick = (e) => e.target === askModal && close(false);
      row.append(no, ok);
      box.append(body, row);
      askModal.replaceChildren(box);
      askModal.style.display = '';
      sheetsChanged();
      window.addEventListener('keydown', key, true);
      ok.focus();
    });
  askModal.style.display = 'none';
  const leaveBtn = menuItem('exit', t('나가기'));
  // players: confirm (the seat is freed for anyone); spectators just go
  leaveBtn.onclick = async () => {
    if (client.net?.seated && !(await ask(t('정말 나갈까요? 자리가 비워집니다'), t('나가기')))) return;
    leaveRoom();
  };
  // round flow: 다음 웨이브 and 항복 (room: every seated player must agree; solo: at once). Spectators: hidden.
  const nextBtn = kit(el('button', 'wbtn flowbtn nextbtn', t('다음 웨이브')), 'wave');
  nextBtn.title = t('다음 라운드를 지금 시작합니다. 이번 웨이브의 남은 적도 계속 나옵니다 (웨이브가 겹침). 앉은 플레이어가 모두 눌러야 합니다');
  nextBtn.onclick = () => {
    if (client.net && !client.leads) client.net.send({ t: 'next', on: !client.net.next.includes(client.net.pid), r: client.sim.round });
    else client.send({ t: 'advance', seat: client.seat }); // (1인 room: my client runs it, the room gets it with its tick)
  };
  const giveUpBtn = menuItem('flag', t('항복'), 'danger');
  giveUpBtn.onclick = async () => {
    const net = client.net;
    const mine = !!net && net.surrender.includes(net.pid);
    if (mine) return void net!.send({ t: 'surrender', on: false }); // take the vote back
    const vs = client.mode === 'vs';
    if (!(await ask(vs ? t('정말 항복할까요? 바로 패배하고 상대가 승리합니다.') : t('정말 항복할까요? 지금까지의 라운드와 피해량으로 패배 처리됩니다.'), t('항복')))) return;
    if (net && !client.leads) net.send({ t: 'surrender', on: true });
    else client.send({ t: 'surrender', seat: client.seat });
  };
  // 4-player map: my zone / the whole map
  const viewBtn = el('button', 'wbtn flowbtn viewbtn4', t('전체 보기'));
  viewBtn.title = t('내 구역 / 맵 전체');
  viewBtn.onclick = () => {
    if (PHONE_CAM) return void client.viewAllSeq++; // (phones: the whole map; the fit icon / a double tap goes back)
    client.view4All = !client.view4All;
    viewBtn.textContent = client.view4All ? t('내 구역') : t('전체 보기');
  };
  viewBtn.style.display = 'none'; // shown while a 4-player game runs (render)
  const menuBtn = kit(el('button', 'wbtn menubtn', t('☰ 메뉴')), 'menu');
  const menu = el('div', 'hmenu wood');
  menu.style.display = 'none';
  // phones: the spectator count lives here (the top bar's line 1 has no room for it)
  const specInfo = el('div', 'hmspec');
  menu.append(giveUpBtn, gearBtn, helpBtn, fullBtn, leaveBtn, specInfo);
  // the drop-down opens below the whole top-right button group (메뉴's row and, on that side, the 2배속 / panel-tab
  // row under it), right-aligned with 메뉴: it never covers those buttons. Placed again every frame while open.
  const placeMenu = () => {
    const h = hud.getBoundingClientRect();
    const k = h.width / (hud.offsetWidth || 1) || 1; // (the stage is scaled)
    const r = menuBtn.getBoundingClientRect();
    const mw = menu.getBoundingClientRect().width || 220 * k;
    let bottom = top.getBoundingClientRect().bottom;
    for (const b of menu.contains(fit.tabs) ? [] : fit.tabs.querySelectorAll<HTMLElement>('button')) {
      const q = b.getBoundingClientRect();
      if (q.width > 0 && q.right > r.right - mw - 4 && q.left < r.right + 4) bottom = Math.max(bottom, q.bottom);
    }
    if (PHONE_CAM) {
      // portrait: a bottom sheet over the bottom bar's top edge, across the width (style.css)
      menu.style.top = 'auto';
      menu.style.right = '';
      return;
    }
    menu.style.bottom = '';
    menu.style.top = `${Math.round((bottom - h.top) / k + 6)}px`;
    menu.style.right = `${Math.max(4, Math.round((h.right - r.right) / k))}px`;
  };
  menuBtn.onclick = () => {
    fullOk();
    menu.style.display = menu.style.display === 'none' ? '' : 'none';
    if (menu.style.display !== 'none') {
      phoneOnly('menu');
      placeMenu();
    }
  };
  menu.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button')) menu.style.display = 'none'; // an item was chosen
  });
  icons.append(viewBtn, nextBtn, menuBtn);
  top.append(chips, icons);

  // ---------------- my team's bar (under my board), info card above it
  const bar = el('div', 'mybar wood');
  const barHead = el('div', 'barhead');
  const coins = kit(el('div', 'coins'), 'coin');
  const stats = el('div', 'stats');
  const left = el('div', 'col');
  left.append(barHead, coins, stats);
  const draw = kit(el('button', 'wbtn draw'), 'draw');
  draw.onclick = () => client.send({ t: 'draw', seat: client.seat });
  // 합성: one button with the number of mergeable sets; a pop-up lists them by tier, a row merges one set
  const mergeAll = kit(el('button', 'wbtn draw mergebtn'), 'merge');
  mergeAll.title = t('합성: 같은 등급 3명을 직접 골라 합성합니다 (다시 누르면 취소)');
  // 합성 by hand: this panel is open while the select mode is on (client.mergePick): the count, 확인 (when 3 are picked),
  // 취소 and, below, the quick 한 번에 합성 rows (every set of a tier at once, as before)
  const mergePop = el('div', 'mergepop hanji');
  mergePop.style.display = 'none';
  // phones: 합성 opens a small pop-up right above it - 골라서 합성 and the 한 번에 합성 rows (bundle counts); the pick
  // mode itself is only a slim strip over the bottom bar (the field stays visible and tappable)
  const phToast = el('div', 'phtoast'); // phones: the latest warning, briefly (render: client.log)
  hud.append(phToast);
  let toastAt = performance.now();
  const mergeMenu = el('div', 'mergemenu');
  mergeMenu.style.display = 'none';
  let mergeMenuKey = '';
  mergeAll.onclick = () => {
    if (PHONE_CAM && !client.mergePick) {
      const open = mergeMenu.style.display === 'none';
      mergeMenu.style.display = open ? '' : 'none';
      mergeMenuKey = '';
      if (open) phoneOnly('mergemenu');
      requestAnimationFrame(placeMergeMenu);
      return;
    }
    if (client.mergePick) cancelMerge(client);
    else enterMerge(client);
    mergeKey = '';
  };
  /** Phones: the 합성 pop-up right above the 합성 button, at most 1.6x its width, centred on it, kept on the screen. */
  function placeMergeMenu() {
    const par = mergeMenu.offsetParent as HTMLElement | null;
    if (!par || mergeMenu.style.display === 'none') return;
    const pr = par.getBoundingClientRect();
    const k = pr.width / (par.offsetWidth || 1); // (css px per stage px)
    const br = mergeAll.getBoundingClientRect();
    const w = (br.width * 1.6) / k;
    const cx = (br.left + br.width / 2 - pr.left) / k;
    const left = Math.max(4, Math.min(par.offsetWidth - w - 4, cx - w / 2));
    mergeMenu.style.width = `${w}px`;
    mergeMenu.style.left = `${left}px`;
    mergeMenu.style.right = 'auto';
  }
  mergeMenu.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    mergeMenu.style.display = 'none';
    if (b.dataset.a === 'pick') enterMerge(client);
    else if (b.dataset.tier) client.send({ t: 'mergeTier', seat: client.seat, tier: Number(b.dataset.tier) });
    mergeKey = '';
  };
  mergePop.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.a === 'ok') confirmMerge(client);
    else if (b.dataset.a === 'no') cancelMerge(client);
    else if (b.dataset.tier) {
      client.send({ t: 'mergeTier', seat: client.seat, tier: Number(b.dataset.tier) });
      client.mergePick = [];
    }
    mergeKey = '';
  };
  let mergeKey = '';
  // 축성: 성벽 (wall mode: a tap on an empty hex builds a wall, a second tap on a wall pulls it down)
  const wallBtn = kit(el('button', 'wbtn draw mergebtn wallbtn'), 'castle');
  wallBtn.onclick = () => {
    client.wallMode = !client.wallMode;
    if (client.wallMode && client.mergePick) cancelMerge(client);
    if (client.wallMode) client.selected = null;
  };
  const mid = el('div', 'col mid');
  const midRow = el('div', 'rowx midrow');
  midRow.append(mergeAll, wallBtn);
  const upToggle = el('button', 'wbtn uptoggle', t('강화'));
  upToggle.onclick = () => {
    // (phones: the 3 강화 lines are a pop-up beside the left column)
    const box = PHONE_CAM ? lcol : bar;
    box.classList.toggle('upsopen');
    if (box.classList.contains('upsopen')) phoneOnly('ups');
  };
  mid.append(draw, midRow, upToggle);
  const ups = [0, 1, 2].map((group) => {
    const b = kit(el('button', 'wbtn up'), 'upgrade');
    b.onclick = () => client.send({ t: 'upgrade', seat: client.seat, group });
    return b;
  });
  // ↩: refund the highest level of a line (shown above level 0; confirm first)
  const refunds = [0, 1, 2].map((group) => {
    const b = el('button', 'wbtn refund', '↩');
    b.onclick = async () => {
      const n = refundValue(client.sim, client.team, group);
      if (n <= 0) return client.addLog(t('되돌릴 강화가 없어요'), 'warn');
      const both = sharedUpgrades(client.sim) ? t(' (공동 강화: 두 플레이어 유닛 모두)') : '';
      if (await ask(tt`강화를 1단계 되돌리고 ${n}원을 돌려받습니다. 팀 전체 유닛이 약해집니다${both}.`, t('되돌리기'))) client.send({ t: 'refund', seat: client.seat, group });
    };
    return b;
  });
  const right = el('div', 'col ups');
  right.append(
    ...ups.map((b, g) => {
      const row = el('div', 'uprow');
      row.append(b, refunds[g]);
      return row;
    }),
  );
  // spectators: 팀 보기 (one button: a small picker of the game's teams, each in its color with its player's name;
  // picking one shows that team's bar and moves the camera to its zone), and the empty seats to join
  const teamViewBtn = el('button', 'wbtn teamviewbtn', t('팀 보기'));
  const teamPick = el('div', 'teampick wood');
  teamPick.style.display = 'none';
  const pickTeam = (team: TeamId) => {
    client.seat = (team + 1) as Seat;
    client.selected = null;
    client.view4All = false; // (4-player map: that team's zone, not the whole map)
    client.teamViewSeq++; // the camera fits that team's zone (src/game/scene.ts)
    viewBtn.textContent = t('전체 보기');
    teamPick.style.display = 'none';
  };
  teamViewBtn.onclick = (e) => {
    e.stopPropagation();
    if (teamPick.style.display !== 'none') return void (teamPick.style.display = 'none');
    const s = client.sim;
    const net = client.net;
    teamPick.innerHTML =
      t(`<div class="tphead"><b>팀 보기</b><button class="icon tpclose" aria-label="닫기">✕</button></div>`) +
      s.teams
        .map((_, ti) => {
          const p = net?.players.find((x) => x.seat === ti + 1);
          const nick = p ? `${escName(p.nick)}${titleTag(p.ti)}${p.online ? '' : t(' (끊김)')}` : client.auto[ti] ? t('봇') : t('빈 자리');
          return `<button class="wbtn tprow ${ti === client.team ? 'cur' : ''}" data-team="${ti}"><b class="${teamCls(ti as TeamId)}">${TEAM_NAME[ti]}</b><span>${nick}</span></button>`;
        })
        .join('');
    teamPick.style.display = '';
  };
  teamPick.onclick = (e) => {
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.classList.contains('tpclose')) return void (teamPick.style.display = 'none');
    if (b.dataset.team) pickTeam(Number(b.dataset.team) as TeamId);
  };
  document.addEventListener('pointerdown', (e) => {
    if (teamPick.style.display !== 'none' && !teamPick.contains(e.target as Node) && e.target !== teamViewBtn) teamPick.style.display = 'none';
  });
  // empty seats: click to join the running game (first click wins; catch-up is already done: spectators are in step)
  const seatRow = el('div', 'rowx seatrow');
  const specCol = el('div', 'col mid spec');
  const viewRow = el('div', 'rowx');
  viewRow.append(teamViewBtn);
  specCol.append(viewRow, seatRow);
  hud.append(teamPick);
  const upInfo = el('div', 'col ups upinfo'); // spectators: upgrade levels as text
  bar.append(left, mid, specCol, right, upInfo);

  const card = el('div', 'infocard hanji');
  // 진영 시너지 in effect: one row of small chips (위 +3% · 촉 +4% ...) in a free margin (src/game/hudfit.ts); hover
  // or tap a chip for its full line
  const synLines = el('div', 'synchips');
  const synRow = el('div', 'synrow');
  const synFull = el('div', 'synfull');
  synLines.append(synRow, synFull);
  synRow.onclick = (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('.synchip');
    synFull.textContent = chip && synFull.textContent !== chip.title ? chip.title : '';
  };
  const cardText = el('div', 'cardtext');
  const selRow = el('div', 'selrow');
  // selected unit: a portrait in the tier color (src/game/unitcard.ts), action buttons with icons and small hotkeys
  const portrait = el('div', 'uportrait');
  const portraitCanvas = el('canvas');
  portraitCanvas.width = portraitCanvas.height = 176; // 2x of the 88 px frame (sharp when the stage scales up)
  portrait.append(portraitCanvas);
  let portraitDef = '';
  const actBtn = (icon: string, key: string) => {
    const b = el('button', 'wbtn ubtn');
    b.dataset.icon = icon;
    b.dataset.key = key;
    return b;
  };
  const setAct = (b: HTMLButtonElement, label: string) => {
    // (setHtml compares with the last string written: the browser re-serializes the icon's SVG, so comparing with
    // innerHTML never matched and the button was rebuilt every update, eating any click held longer than ~0.1 s)
    setHtml(b, `${b.dataset.icon}<span>${label}</span><kbd>${b.dataset.key}</kbd>`);
  };
  const mergeBtn = kit(actBtn(ICON.merge, 'M'), 'merge');
  const keepBtn = kit(actBtn(ICON.lock, 'L'), 'lock');
  keepBtn.title = t('잠긴 유닛은 합성 재료로 쓰이지 않아요 (수동·자동 모두)');
  const sellBtn = kit(actBtn(ICON.sell, 'S'), 'sell');
  const storeBtn = kit(actBtn(ICON.store, 'B'), 'barracks');
  setAct(storeBtn, t('병영으로'));
  selRow.append(mergeBtn, keepBtn, sellBtn, storeBtn);
  // collapsible (the wave / event lines): a small tab stays; a selected unit always shows
  const cardToggle = el('button', 'icon cardtoggle');
  cardToggle.title = t('정보 접기 / 펼치기');
  cardToggle.onclick = () => {
    noteTab();
    // a selected unit: its full card opens / closes here (a plain click on a unit never opens it)
    if (client.selected !== null) client.detail = !client.detail;
    // no room above my bar (folded to its 정보 tab): the tab opens the card over the map, and closes it again
    else if (cardPeek || card.classList.contains('nofit')) cardPeek = !cardPeek;
    else toggleWave();
  };
  let cardPeek = false;
  let cardOpen = false; // phones: the card is open (over the field), not the one-line tab in the top bar
  let tabAnchor = -1; // phones: the centre of the one-line tab, read when it is tapped (one layout read per tap)
  const noteTab = () => {
    if (PHONE_CAM && !cardOpen) tabAnchor = card.offsetLeft + card.offsetWidth / 2;
  };
  // the wave lines: one compact line by default ("다음: 기병 · 검▲ 창▲▲"); a tap on the card opens / closes them
  const toggleWave = () => {
    prefs.waveOpen = !prefs.waveOpen;
    if (prefs.waveOpen) phoneOnly('wave');
    savePrefs();
  };
  cardText.onclick = () => {
    if (card.classList.contains('unitmode')) return;
    noteTab();
    toggleWave();
  };
  card.append(cardToggle, portrait, cardText, selRow);

  // ---------------- other team: compact box; chat above it
  const other = el('div', 'otherbox wood');
  const chatDock = el('div', 'chatdock wood');
  const chatHead = el('button', 'tile chathead');
  const chatBody = el('div', 'chatbody');
  chatDock.append(chatHead, chatBody);
  chatHead.onclick = () => {
    prefs.chatOpen = !prefs.chatOpen;
    savePrefs();
    seenChat = client.chat.length;
  };
  let seenChat = 0;

  // ---------------- team damage meter (top right, under the top bar): 홍군 / 청군, no per-player credit
  // 2배속 in the top bar, left of 다음 웨이브: in a room a vote (x2 once every seated player votes), solo a toggle
  const x2Btn = el('button', 'wbtn x2btn');
  icons.insertBefore(x2Btn, nextBtn);
  x2Btn.title = t('게임 속도 2배: 앉은 플레이어가 모두 누르면 2배속이 됩니다 (다시 누르면 취소)');
  x2Btn.onclick = () => {
    const net = client.net;
    if (net) net.send({ t: 'speed', x2: !net.me?.x2 });
    else client.speed = client.speed === 2 * NET.speedBase ? NET.speedBase : 2 * NET.speedBase;
  };
  const meter = el('div', 'meter wood');
  const meterHead = el('div', 'mhead');
  const meterBody = el('div', 'mbody');
  meter.append(meterHead, meterBody);
  meterHead.onclick = (e) => {
    const tab = (e.target as HTMLElement).dataset.tab;
    if (tab) prefs.meterAll = tab === 'all';
    else prefs.meterOpen = !prefs.meterOpen;
    savePrefs();
    meterKey = '';
  };
  // 피해량 and the other team's line (코인 / 처치 / 필드) in one panel (src/game/hudfit.ts places it as one)
  const sidebox = el('div', 'sidebox wood');
  sidebox.append(meter, other);
  let meterKey = '';
  let meterAt = 0;
  const hist: { tick: number; d: number[] }[] = []; // totals over the last 10 s (DPS)
  function renderMeter() {
    const s = client.sim;
    const now = performance.now();
    if (now - meterAt < 250) return; // at most 4 updates a second
    meterAt = now;
    if (hist.length && hist[hist.length - 1].tick > s.tick) hist.length = 0; // new game
    hist.push({ tick: s.tick, d: [...s.dmg.total] });
    while (hist.length > 2 && s.tick - hist[1].tick >= 10 * TPS) hist.shift();
    const old = hist[0];
    const secs = Math.max(1, (s.tick - old.tick) / TPS);
    const dps = s.dmg.total.map((v, t) => (v - (old.d[t] ?? 0)) / secs);
    const val = prefs.meterAll ? s.dmg.total : s.dmg.round;
    const max = Math.max(1, ...val);
    const head = tt`<b>피해량</b>${prefs.meterOpen ? tt`<span class="mtabs"><button class="wbtn sm ${prefs.meterAll ? '' : 'on'}" data-tab="round">이번 라운드</button><button class="wbtn sm ${prefs.meterAll ? 'on' : ''}" data-tab="all">전체</button></span>` : ''}<span class="mtog">${prefs.meterOpen ? '▾' : '▴'}</span>`;
    const body = prefs.meterOpen
      ? s.dmg.total
          .map((_, t) => {
            const top = topGenerals(s.dmg.byDef[t], 1)[0];
            return `<div class="mrow t${t}"><span class="mname">${TEAM_NAME[t]}</span><span class="mbar"><span style="width:${(val[t] / max) * 100}%"></span></span><b>${fmtDmg(val[t])}</b><small>${fmtDmg(dps[t])}/s</small></div>${
              s.phase === 'won' || s.phase === 'lost' ? tt`<div class="mtop">${TEAM_NAME[t]} 최고: ${top ? td(getDef(top).name) : '-'}</div>` : ''
            }`;
          })
          .join('')
      : '';
    const key = head + body;
    if (key === meterKey) return;
    meterKey = key;
    meterHead.innerHTML = head;
    meterBody.innerHTML = body;
    meter.classList.toggle('closed', !prefs.meterOpen);
  }

  // ---------------- overlays: AFK / seat offer banner, catch-up
  const banner = el('div', 'catchup banner hanji');
  const catchUp = el('div', 'catchup hanji', t('따라잡는 중...'));
  // a spectator who came in without a click (a link, a reload): the browser holds the sound back until one
  const soundOn = el('button', 'wbtn soundon', t('🔇 소리 켜기'));
  soundOn.style.display = 'none';
  soundOn.addEventListener('click', () => audio.unlock());

  // ---------------- settings / help windows
  const modal = el('div', 'modal');
  const win = el('div', 'win hanji');
  const winHead = el('div', 'winhead wood');
  const winTitle = el('b');
  const winClose = el('button', 'icon', '✕');
  winHead.append(winTitle, winClose);
  const winBody = el('div', 'winbody');
  win.append(winHead, winBody);
  modal.append(win);
  let openWin: '' | 'settings' | 'help' = '';
  const show = (w: typeof openWin) => {
    openWin = openWin === w ? '' : w;
    modal.style.display = openWin ? '' : 'none';
    sheetsChanged(); // (the browser's back gesture closes it: src/game/backkey.ts)
    if (openWin === 'help') {
      winTitle.textContent = t('도움말');
      winBody.innerHTML = helpHtml();
    } else if (openWin === 'settings') {
      winTitle.textContent = t('설정');
      buildSettings();
    }
  };
  winClose.onclick = () => show('');
  modal.onclick = (e) => e.target === modal && show('');
  gearBtn.onclick = () => show('settings');
  helpBtn.onclick = () => show('help');
  modal.style.display = 'none';
  // the phone's back key (the ONE store app): the in-game menu, the settings / help window, the 합성 list, a general's
  // card or selection close, newest first (the dialogs and windows over these: src/game/backkey.ts)
  onBack(() => {
    if (menu.style.display !== 'none') return (menu.style.display = 'none'), true;
    if (openWin) return show(''), true;
    if (client.mergePick) return cancelMerge(client), true;
    if (client.detail) return (client.detail = false), true;
    if (client.selected !== null) return (client.selected = null), true;
    return false;
  });

  const togglePause = () => {
    if (client.net) client.net.send({ t: 'pause', on: !client.net.paused });
    else client.paused = !client.paused;
  };
  // settings: display toggles, volume (for later), and game speed / pause / surrender where this viewer may
  const setRow = (label: string, ...ctl: HTMLElement[]) => {
    const r = el('div', 'setrow');
    r.append(el('span', '', label), ...ctl);
    winBody.append(r);
  };
  // the shared controls (src/game/controls.ts): one toggle, one slider, everywhere
  const prefToggle = (key: 'reduceFx' | 'lowSpec' | 'reduceFlash' | 'reveal' | 'revealShort', title: string) =>
    toggleBtn(() => prefs[key], (on) => ((prefs[key] = on), savePrefs()), title);
  const slider = (key: 'sfx' | 'music') => {
    const i = rangeInput(prefs[key], (v) => {
      prefs[key] = v;
      savePrefs();
      audio.applyVolumes();
    });
    i.onchange = () => key === 'sfx' && audio.play('coin');
    return i;
  };
  // 효과음 / 배경음: 켜짐 = sound on (the stored flag is the mute)
  const muteBtn = (key: 'sfxMute' | 'musicMute') =>
    toggleBtn(() => !prefs[key], (on) => ((prefs[key] = !on), savePrefs(), audio.applyVolumes()));
  let speedBtns: HTMLButtonElement[] = [];
  let pauseBtn: HTMLButtonElement | null = null;
  let surrenderBtn: HTMLButtonElement | null = null;
  function buildSettings() {
    winBody.innerHTML = '';
    if (GLOBAL) setRow(t('언어'), langSelect(() => ask(t('언어를 바꾸면 화면을 다시 불러옵니다. 진행 중인 게임에서 나가게 돼요. 바꿀까요?'), t('바꾸기'))));
    setRow(t('이름 표시'), nameModeSelect());
    setRow(t('효과 줄이기'), prefToggle('reduceFx', t('파티클 절반, 화면 흔들림·번쩍임 없음 (이 브라우저에만 저장)')));
    setRow(t('저사양 모드'), prefToggle('lowSpec', t('효과를 줄이고 장수 테두리 빛을 끄며 휴대폰에선 화면 해상도를 낮춰, 느린 기기에서도 부드럽게 (이 브라우저에만 저장)')));
    setRow(t('화면 번쩍임 줄이기'), prefToggle('reduceFlash', t('화면 전체가 번쩍이거나 흔들리는 효과를 모두 끕니다 (기본 켜짐, 이 브라우저에만 저장)')));
    setRow(t('장수 등장 연출'), prefToggle('reveal', t('누군가 희귀 이상 장수를 얻으면 대사와 함께 알림 (이 브라우저에만 저장)')));
    setRow(t('장수 등장 연출 짧게'), prefToggle('revealShort', t('켜면 장수 등장 연출 시간을 줄입니다')));
    setRow(t('효과음'), slider('sfx'), muteBtn('sfxMute'));
    setRow(t('배경음'), slider('music'), muteBtn('musicMute'));
    const creditsBtn = el('button', 'wbtn act', t('보기'));
    creditsBtn.onclick = () => {
      show('');
      showCredits();
    };
    setRow(t('크레딧 (사용한 소리·음악)'), creditsBtn);
    speedBtns = [];
    pauseBtn = surrenderBtn = null;
    const net = client.net;
    const player = !net || !client.spectating;
    if (player) {
      speedBtns = [1, 2].map((sp) => {
        const b = el('button', 'wbtn', `x${sp}`);
        // net: speed is a vote; x2 only when every seated player votes for it
        b.onclick = () => (client.net ? client.net.send({ t: 'speed', x2: sp === 2 }) : (client.speed = sp * NET.speedBase));
        return b;
      });
      setRow(net ? t('게임 속도 (투표)') : t('게임 속도'), ...speedBtns);
      pauseBtn = el('button', 'wbtn');
      pauseBtn.onclick = togglePause;
      setRow(t('일시정지 (Space)'), pauseBtn);
    }
    refreshSettings();
  }
  function refreshSettings() {
    const net = client.net;
    if (net) {
      const seated = net.players.filter((p) => p.seat > 0 && p.online);
      const votes = seated.filter((p) => p.x2).length;
      speedBtns[0]?.classList.toggle('on', net.speed === NET.speedBase);
      speedBtns[1]?.classList.toggle('on', net.speed === 2 * NET.speedBase);
      if (speedBtns[1]) speedBtns[1].textContent = tt`x2 투표 ${votes}/${seated.length}${net.me?.x2 ? ' ✓' : ''}`;
      if (pauseBtn) {
        const left = net.me?.pausesLeft ?? NET.pausesPerGame;
        const canResume = net.pausedByPid === net.pid || net.isHost;
        pauseBtn.classList.toggle('on', net.paused);
        pauseBtn.textContent = net.paused ? tt`재개 (${net.pausedBy})` : tt`일시정지 (${left}회 남음)`;
        pauseBtn.disabled = net.paused ? !canResume : left <= 0;
      }
      if (surrenderBtn) {
        const voters = net.players.filter((p) => p.seat > 0 && p.online).length;
        const mine = net.surrender.includes(net.pid);
        surrenderBtn.classList.toggle('on', mine);
        surrenderBtn.textContent = tt`항복 투표 ${net.surrender.length}/${voters}${mine ? ' ✓' : ''}`;
      }
    } else {
      speedBtns.forEach((b, i) => b.classList.toggle('on', client.speed === [1, 2][i] * NET.speedBase));
      if (pauseBtn) {
        pauseBtn.classList.toggle('on', client.paused);
        pauseBtn.textContent = client.paused ? t('재개') : t('일시정지');
        pauseBtn.disabled = false;
      }
    }
  }

  // ---------------- developer strip (?dev=1): seat switch, bots, new game, seed, test speed
  const devBox = el('div', 'devstrip');
  const seatBtns = ([1, 2] as Seat[]).map((seat) => {
    const b = el('button', 'wbtn sm', tt`좌석${seat}`);
    b.onclick = () => {
      client.seat = seat;
      client.selected = null;
    };
    return b;
  });
  const botBtns = client.sim.teams.map((_, team) => {
    const b = el('button', 'wbtn sm', tt`${client.mode === 4 ? TEAM_NAME[team].slice(0, 1) : team === 0 ? 'A' : 'B'}봇`);
    b.onclick = () => (client.auto[team] = !client.auto[team]);
    return b;
  });
  const newBtn = el('button', 'wbtn sm', t('새 게임'));
  newBtn.onclick = newGame;
  const testSpeed = [1, 2, 4].map((sp) => {
    const b = el('button', 'wbtn sm', `x${sp}`);
    b.onclick = () => (client.speed = sp * NET.speedBase);
    return b;
  });
  const seedChip = el('span', 'dim');
  devBox.append(...seatBtns, ...botBtns, newBtn, ...testSpeed, seedChip);

  // who is playing (everyone, players and spectators): from the seat list the room already pushes
  const namebar = el('div', 'namebar');
  hud.append(top, namebar, sidebox, card, synLines, bar, mergePop, chatDock, menu, modal, askModal);
  // (a phone held upright: src/game/stage.ts shows the full-screen rotate overlay on every screen)
  mountStorage(client, hud); // 4-player map: 공동 창고
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    if (menu.style.display !== 'none' && !menu.contains(t) && !menuBtn.contains(t)) menu.style.display = 'none';
    if (bar.classList.contains('upsopen') && !bar.contains(t)) bar.classList.remove('upsopen');
    if (lcol.classList.contains('upsopen') && !lcol.contains(t)) lcol.classList.remove('upsopen');
    if (mergeMenu.style.display !== 'none' && !mergeMenu.contains(t) && !mergeAll.contains(t)) mergeMenu.style.display = 'none';
    if (synSheet.style.display !== 'none' && !synSheet.contains(t) && !synStrip.contains(t)) synSheet.style.display = 'none';
  });
  if (dev) hud.append(devBox);
  // no panel covers a board cell, barracks slot, shared cell or road (src/game/hudfit.ts); 2배속 in the top strip
  const fit = mountHudFit(hud, {
    card,
    far: () => (client.mode !== 4 && client.team === 1 ? 'left' : 'right'),
    fixed: () => [top, bar, dev ? devBox : null],
    foldAll: () => PHONE_CAM, // phones: every panel is a toggle in the top bar, open over the field only when tapped
    cardPeek: () => cardPeek,
    onPeek: () => phoneOnly('panel'),
    panels: [
      { el: () => synLines, tab: t('시너지') },
      { el: () => chatDock, tab: t('채팅') },
      { el: () => sidebox, tab: t('피해량') },
      { el: () => hud.querySelector<HTMLElement>('.storebox'), tab: t('공동 창고') },
    ],
  });
  // phones held sideways (src/game/stage.ts): nothing over the boards - the field is drawn in the space left of a
  // full-width top bar and a left column (src/game/scene.ts framePhone). Left column, flush left: gold, 뽑기, 합성,
  // the 3 강화 lines. Top bar: the chips, the one-line wave card, the panel toggles (the panels open over the field
  // only when tapped), 2배속, 다음 웨이브, 메뉴. Back into their bars on any other screen.
  const lcol = el('div', 'phcol l wood');
  hud.append(lcol);
  // phones: a slim strip over the bottom bar with my field's kingdom counts (active bright, inactive dim, none hidden);
  // a tap opens a compact sheet with the details (the synergies and the combos in effect)
  const synStrip = el('div', 'synstrip'); // (a slim display strip; the whole of it is the tap target)
  synStrip.setAttribute('role', 'button');
  synStrip.style.display = 'none';
  const synSheet = el('div', 'synsheet');
  synSheet.style.display = 'none';
  hud.append(synStrip, synSheet);
  synStrip.onclick = () => {
    const open = synSheet.style.display === 'none';
    synSheet.style.display = open ? '' : 'none';
    if (open) {
      phoneOnly('syn');
      synSheetHtml();
    }
  };
  synSheet.onclick = () => (synSheet.style.display = 'none');
  // phones: the gold (a pop + flash on change) leads the bottom bar
  const goldChip = kit(el('div', 'goldchip'), 'coin');
  // phones, 2인 / 4인 rooms: the other players at the right end of line 2 (name; 2인 경쟁: their castle)
  const teamChip = el('div', 'teamchip');
  top.append(teamChip);
  top.prepend(goldChip);
  onPhoneLayout((l) => {
    if (l.on) {
      // portrait: the bottom bar is one row - gold, 뽑기, 합성 (성벽), 강화 (spectators: 팀 보기, the free seats, the
      // levels); 2배속 and ☰ at the right of the top bar's first line; 다음 웨이브, 전체 보기 and the panels in the menu
      lcol.append(goldChip, left, draw, midRow, upToggle, right, specCol, upInfo, mergeMenu);
      menu.prepend(nextBtn, viewBtn, fit.tabs);
      icons.append(x2Btn, menuBtn);
      menuBtn.setAttribute('aria-label', t('메뉴'));
      top.insertBefore(card, icons);
    } else if (lcol.childElementCount) {
      hud.append(fit.tabs);
      top.prepend(goldChip);
      icons.append(viewBtn, x2Btn, nextBtn, menuBtn);
      hud.insertBefore(card, synLines);
      bar.prepend(left);
      mid.prepend(draw);
      mid.append(midRow, upToggle);
      bar.append(specCol, right, upInfo);
      lcol.classList.remove('upsopen');
    }
  });
  /**
   * Phones: one panel / card / pop-up at a time - opening one (the menu, the 강화 pop-up, a panel from the menu, a
   * unit's card, the open wave card, 합성 by hand) closes the others, so none ever covers another.
   */
  function phoneOnly(which: 'menu' | 'ups' | 'panel' | 'unit' | 'wave' | 'merge' | 'mergemenu' | 'syn') {
    if (!PHONE_CAM) return;
    if (which !== 'mergemenu') mergeMenu.style.display = 'none';
    if (which !== 'syn') synSheet.style.display = 'none';
    if (which !== 'panel') fit.closePeek();
    if (which !== 'ups') lcol.classList.remove('upsopen');
    if (which !== 'menu') menu.style.display = 'none';
    if (which === 'merge') return;
    if (which === 'panel' && client.mergePick) cancelMerge(client);
    if (which !== 'unit' && client.selected !== null) ((client.selected = null), (client.detail = false));
    if (which !== 'wave' && prefs.waveOpen) prefs.waveOpen = false; // (not saved: the PC keeps its choice)
  }
  let lastSel: number | null = null;
  let wasMerging = false;
  let fitAt = 0;
  // 성 피해: a red "-N" that rises from the top bar's castle chip (summed while one is still showing)
  const hpDelta = el('div', 'hpdelta');
  top.append(hpDelta);
  let dropSum = 0;
  let dropAt = 0;
  const hpDrop = (n: number) => {
    const chip = top.querySelector<HTMLElement>('.chip.hp');
    if (!chip) return;
    const now = performance.now();
    dropSum = now - dropAt < 1200 ? dropSum + n : n;
    dropAt = now;
    hpDelta.textContent = tt`성 -${dropSum}`;
    hpDelta.style.left = `${chip.offsetLeft + chip.offsetWidth - 10}px`;
    hpDelta.classList.remove('on');
    void hpDelta.offsetWidth;
    hpDelta.classList.add('on');
    chip.classList.remove('hit');
    void chip.offsetWidth;
    chip.classList.add('hit');
  };
  game.append(banner, catchUp, soundOn);

  const cmdUnit = async (kind: 'merge' | 'sell' | 'store' | 'keep') => {
    const unit = client.selected; // (the selection may change while the 확인 창 is open)
    if (unit === null) return;
    if (kind === 'merge') return void requestMerge(client, unit);
    if (kind === 'keep') {
      const u = client.sim.units.find((x) => x.id === client.selected);
      if (u) client.send({ t: 'keep', seat: client.seat, unit: u.id, on: !u.keep });
      return;
    }
    if (kind === 'sell') {
      // rare and higher: confirm first (a general is hard to get back)
      const u = client.sim.units.find((x) => x.id === client.selected);
      if (!u) return;
      const d = getDef(u.def);
      const coins = BALANCE.units.sellRefundByTier[d.tier] * (u.myth ? MYTH.sellMult : 1);
      // (일기토 item: it goes with the general; said in the question)
      const it = u.item ? ITEM_BY_ID[u.item] : undefined;
      const q = it ? tt`${td(d.name)}${objectParticle(td(d.name))} 팔고 ${coins}원을 받을까요? 장비 ${td(it.name)}도 함께 사라져요.` : tt`${td(d.name)}${objectParticle(td(d.name))} 팔고 ${coins}원을 받을까요?`;
      if ((d.tier >= FIRST_GENERAL_TIER || it) && !(await ask(q, t('팔기')))) return;
    }
    client.send({ t: kind, seat: client.seat, unit });
  };
  mergeBtn.onclick = () => cmdUnit('merge');
  keepBtn.onclick = () => cmdUnit('keep');
  sellBtn.onclick = () => cmdUnit('sell');
  storeBtn.onclick = () => cmdUnit('store');

  window.addEventListener('keydown', (e) => {
    // typing in any field (sign-up, login, chat, name search) never reaches the hotkeys
    const t = e.target as HTMLElement | null;
    if (e.isComposing || (t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable))) return;
    // no hotkeys while a dialog (title / account / records / result) is open, except Esc
    const dialog = document.getElementById('title') || [...document.querySelectorAll<HTMLElement>('.modal')].some((m) => m !== modal && m.getClientRects().length > 0);
    if (dialog && e.key !== 'Escape') return;
    const k = e.key.toLowerCase();
    // a hotkey presses its button visibly too
    const btn = k === 'd' ? draw : k === 'm' ? mergeBtn : k === 's' ? sellBtn : k === 'b' ? storeBtn : k === 'l' ? keepBtn : null;
    if (btn && !btn.disabled) {
      btn.classList.remove('kpress');
      void btn.offsetWidth;
      btn.classList.add('kpress');
    }
    if (dev && k >= '1' && k <= '4' && !client.net) {
      client.seat = Number(k) as Seat;
      client.selected = null;
    } else if (k === 'd') client.send({ t: 'draw', seat: client.seat });
    else if (k === 'm') cmdUnit('merge');
    else if (k === 's') cmdUnit('sell');
    else if (k === 'b') cmdUnit('store');
    else if (k === 'l') cmdUnit('keep');
    else if (k === 'escape') {
      if (openWin) show('');
      else if (client.mergePick) cancelMerge(client);
      else client.selected = null;
    } else if ((k === 'enter' || k === 'c') && client.mergePick) {
      if (confirmMerge(client)) e.preventDefault();
    } else if (k === ' ') {
      togglePause();
      e.preventDefault();
    }
  });

  // ---------------- sim events -> log
  client.onEvents((ev: SimEvent[]) => {
    if (!client.spectating) noteAvatarEvents(client.sim, client.team, ev); // (lobby avatars: generals used, bosses beaten)
    // a 합성 row reports one summary line; its single merges are not listed again
    const batched = new Set(ev.filter((e) => e.e === 'mergeBatch').map((e) => (e.e === 'mergeBatch' ? e.team : -1)));
    // 2인 경쟁: a player's log says nothing about the opponent's draws, merges or rewards (spectators see both)
    const hidden = (t: number) => client.mode === 'vs' && !client.spectating && t !== client.team;
    for (const e of ev) {
      if (e.e === 'merge' && batched.has(e.team)) continue;
      if ((e.e === 'draw' || e.e === 'merge' || e.e === 'mergeBatch' || e.e === 'reward') && hidden(e.team)) continue;
      if (e.e === 'round')
        client.addLog(
          e.round > BALANCE.rounds.total
            ? tt`무한도전 ${e.round}라운드 시작 — ${td(BALANCE.factions[client.sim.faction])}${isBossRound(e.round, client.sim) ? tt` · 보스 ${td(BOSS_NAME[themeRound(client.sim, e.round)] ?? '')}!` : ''} (적 체력 ×${(INF.hpStep ** (e.round - BALANCE.rounds.total)).toFixed(1)})`
            : e.round === BALANCE.mongol.from
            ? tt`라운드 ${e.round} 시작 — 몽고군 침입! (빠르고 단단합니다)`
            : e.round === BALANCE.terracotta.from
              ? tt`라운드 ${e.round} 시작 — 진시황의 병마용이 깨어납니다! (쓰러져도 한 번 다시 일어섭니다)`
              : e.round === BALANCE.wukong.from
                ? tt`라운드 ${e.round} 시작 — 제천대성 손오공의 요괴들이 몰려옵니다! (둔갑 요괴는 쓰러지면 작은 요괴 둘로 갈라집니다)`
                : e.round === BALANCE.shanhai.from
                  ? tt`라운드 ${e.round} 시작 — 산해경의 신수들이 깨어납니다! (필방은 쓰러지면 불씨 둘로 흩어지고, 상류는 상처가 다시 아뭅니다)`
                  : BALANCE.shanhai.fiends[e.round]
                    ? tt`라운드 ${e.round} 시작 — ${KIND_KO[BALANCE.shanhai.fiends[e.round]]} 등장! (흉수: 체력이 매우 높습니다)`
                    : e.round === BALANCE.yokai.from
                      ? tt`라운드 ${e.round} 시작 — 백귀야행! 도깨비 · 강시 · 오니가 몰려오고, 끝에 ${KIND_KO[BALANCE.yokai.bosses[e.round]]}이(가) 나타납니다 (강시는 쓰러져도 한 번 다시 일어섭니다)`
                      : BALANCE.yokai.bosses[e.round]
                        ? tt`라운드 ${e.round} 시작 — 이번 라운드 끝에 ${KIND_KO[BALANCE.yokai.bosses[e.round]]} 등장! (요괴 우두머리: 체력이 매우 높습니다)`
                        : e.round === BALANCE.rounds.total
                          ? tt`라운드 ${e.round} 시작 — 최종 보스 ${td(BOSS_NAME[e.round] ?? '')}! 저승의 심판이 시작됩니다`
              : tt`라운드 ${e.round} 시작${isBossRound(e.round) ? tt` — 보스 ${td(BOSS_NAME[e.round] ?? '')}!` : ''}`,
          'round',
        );
      else if (e.e === 'cleared') client.addLog(t('추악 격파! 천하를 지켰습니다 — 몽고군이 몰려옵니다 (클리어는 90라운드)'), 'good');
      else if (e.e === 'raceClear') {
        // 2인 경쟁: a player cleared the wave first: the next round comes for both
        const msg = e.team < 0 ? t('둘 다 정리! 다음 웨이브') : tt`${TEAM_NAME[e.team]}이 먼저 정리! 다음 웨이브`;
        client.addLog(msg, 'round');
        if (!client.catchingUp) {
          const t = el('div', `syntoast race t${Math.max(0, e.team)}`, msg);
          synToast.append(t);
          setTimeout(() => t.remove(), 3200);
        }
      }
      else if (e.e === 'mongolBeaten') client.addLog(t('징기스칸 격파! 몽고 격퇴 — 이제 진시황의 병마용이 옵니다'), 'good');
      else if (e.e === 'qinBeaten') client.addLog(t('진시황 격파! — 이제 제천대성 손오공의 요괴들이 옵니다'), 'good');
      else if (e.e === 'wukongBeaten') client.addLog(t('손오공 격파! 90라운드를 버티면 클리어 — 이제 산해경의 신수들과 치우천왕이 옵니다'), 'good');
      else if (e.e === 'chiyouBeaten') client.addLog(t('치우천왕 격파! — 이제 백귀야행의 요괴들과 최종 보스 염라대왕이 옵니다'), 'good');
      else if (e.e === 'draw' && getDef(e.def).tier >= 3) client.addLog(tt`${teamLabel(e.team, client.mode === 4)} 뽑기: ${TIER_KO[getDef(e.def).tier]} ${td(getDef(e.def).name)}!`, 'good');
      else if (e.e === 'startGold' && e.team === client.team && !client.spectating && !client.catchingUp) {
        // the start gold's part for this round: a small "+N" rising from my gold
        const r = coins.getBoundingClientRect();
        const pop = el('div', 'goldpop', `+${e.coins}`);
        pop.style.left = `${Math.round(r.left + r.width / 2)}px`;
        pop.style.top = `${Math.round(r.top)}px`;
        document.body.append(pop);
        setTimeout(() => pop.remove(), 1300);
      } else if (e.e === 'refund' && e.team === client.team) {
        const who = client.net?.players.find((p) => p.seat === e.seat)?.nick ?? td(SEAT_NAMES[e.seat]);
        client.addLog(tt`${who}: ${GROUP_KO[e.group]} 강화 되돌림 Lv${e.level + 1}→${e.level} (+${e.coins}원)`, 'warn');
      } else if (e.e === 'upgraded' && e.shared && e.team !== client.team && !client.spectating) {
        // the partner bought a level of our shared line: a toast and a log line
        const msg = tt`${TEAM_NAME[e.team]}이 ${GROUP_KO[e.group]} 강화 Lv${e.level}`;
        client.addLog(msg, 'good');
        const t = el('div', 'syntoast', `⬆ ${msg}`);
        synToast.append(t);
        setTimeout(() => t.remove(), 3200);
      } else if (e.e === 'mergeBatch' && e.team === client.team) {
        // "일반 합성: 3쌍 → 숙련 2, 정예 1"
        const n = new Map<number, number>();
        for (const d of e.results) n.set(getDef(d).tier, (n.get(getDef(d).tier) ?? 0) + 1);
        const out = [...n].sort((a, b) => a[0] - b[0]).map(([t, k]) => `${TIER_KO[t]} ${k}`).join(', ');
        client.addLog(tt`${TIER_KO[e.tier]} 합성: ${e.results.length}쌍 → ${out}`, 'good');
      } else if (e.e === 'merge') client.addLog(tt`${teamLabel(e.team, client.mode === 4)} 합성: ${td(getDef(e.from).name)} → ${TIER_KO[getDef(e.to).tier]} ${td(getDef(e.to).name)}`, 'good');
      else if (e.e === 'reject') client.addLog(e.reason === '일기토 중' && e.seat === client.seat ? t('일기토 중에는 장수를 옮기거나 뽑을 수 없어요') : tt`좌석 ${e.seat}: ${td(e.reason)}`, 'warn');
      else if (e.e === 'leak') {
        client.addLog(tt`성 피해 -${e.damage}`, 'bad');
        // the change beside the castle chip in the top bar (2인 경쟁: my own castle)
        if (client.mode !== 'vs' || e.side === client.team) hpDrop(e.damage);
      }
    }
  });

  // ---------------- refresh
  const chip = (label: string, value: string, cls = '', box = '') => `<span class="chip ${box}" title="${label}"><i>${label}</i><b class="${cls}">${value}</b></span>`;
  /** A castle's HP chip (2인 경쟁: one per player, in their color). */
  const castleChip = (label: string, hp: number, cls: string) => {
    const f = Math.max(0, hp) / BALANCE.castle.hp;
    return `<span class="chip key hp ${cls}" title="${label}"><i>${label}</i><span class="hpbar"><span class="${f > 0.5 ? 'hpok' : f > 0.25 ? 'hpmid' : 'hplow'}" style="width:${f * 100}%"></span></span><b>${hp > 0 ? `${hp}<small class="hpmax">/${BALANCE.castle.hp}</small>` : t('함락')}</b></span>`;
  };
  // 진영 시너지 in effect (BALANCE.synergy.from+ generals of one kingdom on a player's field, 이순신 counting in every
  // kingdom; the same kingdom twice: the higher): every unit on the map gets it (mine too). Shown as colored lines
  // above the info card; a toast and a log line when one switches on or off
  const SYN_KO: Record<string, string> = { 위: t('위'), 촉: t('촉'), 오: t('오'), 군웅: t('군'), 조선: t('조'), 일본: t('일') }; // (the flags' letters, src/game/kingdoms.ts)
  const SYN_WHAT: Record<string, string> = { atk: t('공격력'), speed: t('공격 속도'), skill: t('스킬 쿨다운·발동률'), crit: t('치명타 확률'), range: t('사거리'), hunt: t('희귀 이상 적 피해') };
  const synWhat = (a: ActiveSynergy) => `${SYN_WHAT[a.effect]} ${a.effect === 'crit' ? '' : '+'}${Math.round(a.value * 100)}%`;
  /** Phones: my field's generals per kingdom (the synergy strip, the sheet). */
  const myKingdoms = (s: SimState) => {
    const c = new Map<string, number>();
    for (const u of s.units) {
      if (u.team !== client.team || u.cell < 0) continue;
      const f = getDef(u.def).faction;
      if (f) c.set(f, (c.get(f) ?? 0) + 1);
    }
    return c;
  };
  let synStripKey = '';
  function synStripRender(s: SimState) {
    const c = myKingdoms(s);
    const on = new Set(activeSynergies(s, s.mode === 'vs' ? client.team : undefined).map((a) => a.kingdom));
    const html = BALANCE.synergy.kingdoms
      .filter((k) => c.get(k))
      .map((k) => `<span class="sschip${on.has(k) ? ' on' : ''}" style="--kc:${kingdomColor(k)}">${SYN_KO[k] ?? td(k)} <b>${c.get(k)}</b></span>`)
      .join('');
    if (html === synStripKey) return;
    synStripKey = html;
    synStrip.innerHTML = html;
    synStrip.style.display = html && !client.spectating ? '' : 'none';
    if (synSheet.style.display !== 'none') synSheetHtml();
  }
  function synSheetHtml() {
    const s = client.sim;
    const c = myKingdoms(s);
    const act = new Map(activeSynergies(s, s.mode === 'vs' ? client.team : undefined).map((a) => [a.kingdom, a]));
    const rows = BALANCE.synergy.kingdoms
      .filter((k) => c.get(k) || act.has(k))
      .map((k) => {
        const a = act.get(k);
        return `<div class="ssrow${a ? ' on' : ''}"><span class="sschip${a ? ' on' : ''}" style="--kc:${kingdomColor(k)}">${SYN_KO[k] ?? td(k)} <b>${c.get(k) ?? 0}</b></span><span>${a ? synWhat(a) : `${c.get(k) ?? 0} / ${BALANCE.synergy.from}`}</span></div>`;
      })
      .join('');
    const combos = Object.keys(BALANCE.combos)
      .filter((id) => s.units.some((u) => u.team === client.team && comboOnUnit(s, u, id as never)))
      .map((id) => `<div class="ssrow on"><b>${td((BALANCE.combos as Record<string, { name: string }>)[id].name)}</b><span>${COMBO_EFFECT[id] ?? ''}</span></div>`)
      .join('');
    synSheet.innerHTML = `<div class="sshead">${t('진영 시너지')}</div>${rows}${combos ? `<div class="sshead">${t('조합 이벤트')}</div>${combos}` : ''}`;
  }
  const synToast = el('div', 'syntoasts');
  document.getElementById('stage')!.append(synToast);
  let synSeen: Map<string, ActiveSynergy> | null = null; // kingdom -> the last refresh's synergy in effect
  let synTick = 0;
  const synToasted = new Set<string>(); // kingdoms toasted this game: the toast only the first time (신화 조조 turns 위 on and off)
  function synergyNews(s: Client['sim']) {
    const now = new Map(activeSynergies(s).map((a) => [a.kingdom, a]));
    if (s.tick < synTick) synToasted.clear(); // (a new game)
    const fresh = !synSeen || s.tick < synTick || client.catchingUp; // a new game / catching up: no news (a spectator's buffer is not)
    synTick = s.tick;
    if (!fresh) {
      const four = client.mode === 4;
      // the log always; the toast over the map only the first time a kingdom switches on in a game
      const show = (text: string, on: boolean, kingdom: string) => {
        client.addLog(text, on ? 'good' : 'warn');
        if (!on || synToasted.has(kingdom)) return;
        synToasted.add(kingdom);
        const t = el('div', `syntoast ${on ? 'on' : 'off'}`, text);
        synToast.append(t);
        setTimeout(() => t.remove(), 3200);
      };
      for (const [key, a] of now)
        if (!synSeen!.has(key)) show(tt`✦ ${td(a.kingdom)} 시너지 발동! 내 유닛 포함 모든 유닛 ${synWhat(a)} (${teamLabel(a.team, four)} ${td(a.kingdom)} ${a.n}명)`, true, key);
      for (const [key, a] of synSeen!) if (!now.has(key)) show(tt`${td(a.kingdom)} 시너지 해제`, false, key);
    }
    synSeen = now;
  }
  // 2인 경쟁: the first castle fell -> 승리! / 패배 / 무승부 for the players (a note for spectators), once per game.
  // The winner plays on or leaves; the loser watches (a room game: their seat frees at once) or leaves.
  let vsShown = -1; // the seed it was shown for
  function vsOutcome(s: Client['sim'], team: number, spectating: boolean, playing: boolean) {
    if (s.mode !== 'vs' || s.vsWinner === undefined || vsShown === client.seed || client.catchingUp) return;
    vsShown = client.seed;
    const w = s.vsWinner;
    const net = client.net;
    const name = (t: number) => net?.players.find((p) => p.seat === t + 1)?.nick ?? TEAM_NAME[t];
    if (spectating || (net && !playing)) {
      client.addLog(w === -1 ? t('무승부! 두 성이 동시에 무너졌습니다') : tt`${TEAM_NAME[w]} ${escName(name(w))} 승리!`, 'good');
      return;
    }
    const won = w === team;
    client.vsMe = team;
    if (!won && net) net.send({ t: 'seat', seat: 0 }); // the loser: a spectator now (the game goes on for the winner)
    showVsOutcome(w === -1 ? 'draw' : won ? 'win' : 'lose', s.round, {
      stay: () => {},
      leave: () => leaveRoom(),
    });
  }

  let lastCard = '';
  function refresh() {
    const s = client.sim;
    const net = client.net;
    const spectating = client.spectating && client.netStarted;
    const playing = !!net && client.netStarted && !spectating;
    const team = client.team;
    const T = s.teams[team];
    document.body.classList.toggle('spectating', spectating);
    hud.classList.toggle('teamB', client.mode !== 4 && team === 1); // my bar under my board: A left, B right
    leaveBtn.style.display = net ? '' : 'none';
    {
      const canVote = playing || (!net && s.phase === 'running');
      const seatedOn = net ? net.players.filter((p) => p.seat > 0 && p.online).length : 1;
      nextBtn.style.display = giveUpBtn.style.display = canVote ? '' : 'none';
      // (phones: also a spectator of a 2-player game - the whole map from the menu; the default view is one zone)
      viewBtn.style.display = client.mode === 4 && !PHONE_CAM ? '' : 'none'; // (phones: no whole-map view - pan and 내 진영)
      viewBtn.classList.toggle('on', client.view4All); // (맵 전체: ON)
      teamViewBtn.classList.toggle('on', teamPick.style.display !== 'none');
      const myNext = !!net && net.next.includes(net.pid);
      const nextTxt = net ? tt`다음 웨이브${net.next.length ? ` ${net.next.length}/${seatedOn}` : ''}` : t('다음 웨이브');
      if (nextBtn.textContent !== nextTxt) nextBtn.textContent = nextTxt;
      nextBtn.classList.toggle('on', myNext);
      nextBtn.disabled = s.phase !== 'running' || s.round >= lastRound(s);
      const mySur = !!net && net.surrender.includes(net.pid);
      const surTxt = net && net.surrender.length ? tt`항복 ${net.surrender.length}/${seatedOn}` : t('항복');
      setHtml(giveUpBtn, `<i>⚑</i>${surTxt}`);
      giveUpBtn.classList.toggle('on', mySur);
      giveUpBtn.title = client.mode === 'vs' ? t('바로 패배합니다 (상대 승리)') : mySur ? t('다시 누르면 항복 투표를 취소합니다') : t('패배로 끝냅니다 (앉은 플레이어 모두 동의해야 함, 15초 안에)');
      // 2인 경쟁: a fallen player has nothing to vote on or give up
      if (s.mode === 'vs' && hasFallen(s, team)) nextBtn.style.display = giveUpBtn.style.display = 'none';
      if (s.mode === 'vs') nextBtn.style.display = 'none'; // 2인 경쟁: the rounds follow the race (no 다음 웨이브 vote)
      // the other side asked to surrender: tell this player
      const asker = net && !mySur ? net.players.find((p) => p.seat > 0 && net.surrender.includes(p.pid)) : undefined;
      client.notice = asker ? { text: tt`${asker.seat === 1 ? t('홍군') : t('청군')}이 항복을 원합니다 (${net!.surrender.length}/${seatedOn}) — ☰ 메뉴의 항복으로 동의`, until: Date.now() + 500 } : client.notice?.text.includes('항복을 원합니다') ? null : client.notice;
      // (phones: the ☰ icon alone in the top bar)
      setHtml(menuBtn, PHONE_CAM ? `☰${asker ? '<b class="badge">!</b>' : ''}` : tt`☰ 메뉴${asker ? '<b class="badge">!</b>' : ''}`);
    }

    // phones: a unit picked / 합성 by hand started closes the other pop-ups (phoneOnly)
    if (client.selected !== lastSel) {
      lastSel = client.selected;
      if (lastSel !== null) phoneOnly('unit');
    }
    if (!!client.mergePick !== wasMerging) {
      wasMerging = !!client.mergePick;
      if (wasMerging) phoneOnly('merge');
    }
    // top bar
    const secs = Math.ceil(ticksLeft(s) / TPS / ((net ? net.speed : client.speed) || NET.speedBase)); // real seconds (stopped: game seconds)
    const phase =
      s.phase === 'prep'
        ? tt`준비 ${secs}초`
        : s.phase === 'lost'
          ? t('<span class="bad">패배</span>')
          : s.phase === 'won'
            ? t('<span class="good">승리!</span>')
            : s.mode === 'vs' && vsPaused(s) && (s.advanceAt >= 0 || s.roundTick >= roundSeconds(s) * TPS)
              ? // 2인 경쟁: a player has two waves on the road: no round until they are down to one
                `<span class="warn">${!spectating && vsBacklog(s, team) >= BALANCE.rounds.vsMaxBacklog ? t('밀린 웨이브 정리') : t('상대 정리 대기')}</span>`
              : s.advanceAt >= 0
                ? tt`<span class="good">다음 웨이브 ${secs}</span>`
                : tt`${secs}초`;
    const hpFrac = s.castleHp / BALANCE.castle.hp;
    const hpCls = hpFrac > 0.5 ? 'hpok' : hpFrac > 0.25 ? 'hpmid' : 'hplow';
    const paused = net ? net.paused : client.paused;
    const speed = (net ? net.speed : client.speed) / NET.speedBase; // x1 = the normal speed
    synergyNews(s);
    if (PHONE_CAM) synStripRender(s);
    {
      x2Btn.style.display = spectating || s.phase === 'lost' || s.phase === 'won' ? 'none' : '';
      const seated = net ? net.players.filter((p) => p.seat > 0 && p.online) : [];
      const votes = seated.filter((p) => p.x2).length;
      const fast = (net ? net.speed : client.speed) === 2 * NET.speedBase;
      const mine = net ? !!net.me?.x2 : fast;
      // ON: the same button glowing, its x2 badge lit (the label stays: no '끄기'; the badge is always there, unlit when
      // off, so the button never changes size)
      const lit = `<b class="x2lit${fast ? ' lit' : ''}">×2</b>`;
      // (phones: the short "2배속 0/1" - it shares line 1 of the top bar with the chips)
      setHtml(x2Btn, net ? `${PHONE_CAM ? t('2배속') : t('2배속 투표')} <b>${votes}/${seated.length}</b>${mine ? ' ✓' : ''}${lit}` : `${t('2배속')}${lit}`);
      x2Btn.classList.toggle('on', mine);
    }
    const syns = activeSynergies(s, s.mode === 'vs' ? ownScope(s, team) : undefined);
    setHtml(
      synRow,
      syns
        .map((a) => tt`<span class="synchip" style="--kc:${kingdomColor(a.kingdom)}" title="${td(a.kingdom)} 시너지: ${synWhat(a)} (모든 유닛)">${SYN_KO[a.kingdom] ?? a.kingdom} ${a.effect === 'crit' ? '' : '+'}${Math.round(a.value * 100)}%</span>`)
        .join(''),
    );
    synLines.style.display = syns.length ? '' : 'none';
    if (!syns.length) synFull.textContent = '';
    {
      const others = PHONE_CAM && net && client.mode !== 'solo' && client.mode !== 'hex' ? net.players.filter((p) => p.seat > 0 && p.seat - 1 !== team) : [];
      const th = others
        .map((p) => {
          const ot = p.seat - 1;
          const hp = s.castles ? ` ${s.castles[ot] ?? 0}` : '';
          return `<span class="${teamCls(ot as TeamId)}${p.online ? '' : ' off'}">${escName(p.nick || t('무명'))}${hp}</span>`;
        })
        .join('');
      if (teamChip.dataset.k !== th) ((teamChip.dataset.k = th), (teamChip.innerHTML = th));
      const sp = PHONE_CAM && net ? `${t('관전')} ${tt`${net.spectators}명`}` : '';
      if (specInfo.textContent !== sp) specInfo.textContent = sp;
    }
    chips.innerHTML =
      chip(t('라운드'), `${s.round > BALANCE.rounds.total ? tt`∞ ${s.round}` : `${s.round}/${BALANCE.rounds.total}`}${DIFF_UI ? ` ${diffBadge(s.easy)}` : s.easy ? t(' <small class="easytag">쉬움</small>') : ''}${partyBar()}`, '', 'key c-round') +
      chip(isBossRound(s.round, s) && s.phase === 'running' ? t('보스') : t('시간'), phase, '', 'key c-time') +
      (s.castles
        ? s.castles.map((hp, t) => castleChip(tt`${TEAM_NAME[t].slice(0, 1)} 성`, hp, teamCls(t))).join('')
        : tt`<span class="chip key hp c-castle" title="성"><i>성</i><span class="hpbar"><span class="${hpCls}" style="width:${Math.max(0, hpFrac) * 100}%"></span></span><b>${s.castleHp}<small class="hpmax">/${BALANCE.castle.hp}</small></b></span>`) +
      (s.mode === 'vs'
        ? tt`<span class="chip c-left" title="이번 웨이브에서 각자 길에 남은 적 (먼저 다 정리한 쪽이 나오면 두 사람 모두 다음 웨이브)"><i>남은 적</i>${s.teams
            .map((_, t) => `<b class="${teamCls(t)}">${TEAM_NAME[t].slice(0, 1)} ${hasFallen(s, t) ? '-' : vsWaveLeft(s, t)}</b>`)
            .join(' ')}</span>`
        : chip(t('남은 적'), `${s.enemies.length}`, '', 'c-left')) +
      (s.round < lastRound(s) && !isBossRound(s.round + 1, s)
        ? PHONE_CAM
          ? tt`<span class="chip nextchip"><i>다음</i>${catSpan(s.nextCategory)}</span>`
          : `<span class="chip nextchip" title="${t('다음 웨이브')}"><i>${t('다음:')}</i>${catSpan(s.nextCategory)} · ${strongHtml(s.nextCategory)}</span>` // (desktop: the whole next wave, the bar's centre)
        : '') +
      ((b) =>
        b && b.inRounds > 0
          ? tt`<span class="chip bosschip"><i>${bossLabel(b.inRounds)}</i>${td(BOSS_NAME[b.round] ?? '')} ${catSpan(b.category)}<i>유리</i>${countersOf(b.category).map(catSpan).join(' ')}</span>`
          : '')(bossAhead(s, BOSS_WARN_ROUNDS)) +
      (net && !PHONE_CAM ? chip(t('관전'), tt`${net.spectators}명`) : '') + // (phones: in the menu)
      (paused ? t('<span class="chip warnchip">일시정지 · 이동 불가</span>') : '') +
      (speed > 0 && speed !== 1 ? `<span class="chip">x${+speed.toFixed(1)}</span>` : '') +
      (net && !net.open ? t('<span class="chip warnchip">재접속 중</span>') : '') +
      (spectating ? tt`<span class="chip specchip">관전 중 · ${teamLabel(team, client.mode === 4)}</span>` : '');

    // my (or the watched) team's bar
    const barN = barracksOf(s, team).filter(Boolean).length;
    const field = s.units.filter((u) => u.team === team && u.cell >= 0 && !isCenterCell(u.cell)).length;
    const center = centerCount(s, team);
    const who = net
      ? net.players
          .filter((p) => p.seat === team + 1)
          .map((p) => `${p.nick}${p.online ? '' : t('(끊김)')}`)
          .join(' · ')
      : '';
    barHead.innerHTML = `<b class="${teamCls(team)}">${teamLabel(team, client.mode === 4)}</b> <span class="dim">${who || (spectating ? '' : t('내 팀'))}</span>`;
    coins.innerHTML = tt`<b class="coin">${T.coins}</b><i>원</i>`;
    coins.title = tt`적을 처치하면 골드 획득 (다음 1원까지 ${100 - (T.coinFrac ?? 0)}%)`;
    const waiting = T.rewards ?? [];
    stats.innerHTML =
      (s.mode === 'hex'
        ? tt`<span title="지금 서 있는 성벽 (쌓은 수 ${s.wallsBuilt ?? 0})">성벽 <b>${s.walls?.length ?? 0}</b></span>`
        : s.mode === 4
        ? tt`<span title="공유 통로에 둔 이 팀 유닛 (4인용은 팀당 제한 없이 먼저 두는 사람이 차지)">공유 통로 <b>${center}</b></span>`
        : tt`중앙 <b class="${center >= BALANCE.center.maxUnitsPerTeam ? 'warn' : ''}">${center}/${BALANCE.center.maxUnitsPerTeam}</b>`) +
      tt` · 병영 ${barN}/${BALANCE.team.barracksSlots}<br>처치 ${s.kills[team]} · 필드 ${field}` +
      (waiting.length ? tt`<br><span class="good" title="병영에 빈 칸이 생기면 저절로 들어옵니다">보상 보관함: ${waiting.map((d) => td(getDef(d).name)).join(', ')}</span>` : '');
    // a draw on its way to the room: "뽑는 중" pulse until it has run (view only)
    const drawing = client.pendingCmds.some((p) => p.cmd.t === 'draw');
    draw.classList.toggle('pending', drawing);
    // (no price on the button: everyone knows it, and the room is the shortcut badge's; the price is in the tooltip)
    // (phones: the price on the button - "뽑기 · 5원"; greyed when the gold is short)
    const drawHtml = drawing ? t(`뽑는 중… <kbd>D</kbd>`) : PHONE_CAM ? tt`뽑기 · ${BALANCE.draw.cost}원` : t('뽑기<kbd>D</kbd>');
    // phones: the gold in the top bar, a small pop and a flash when it changes (+ green, - red)
    if (goldChip.dataset.v !== String(T.coins)) {
      const before = Number(goldChip.dataset.v ?? T.coins);
      goldChip.dataset.v = String(T.coins);
      goldChip.innerHTML = tt`<b class="coin">${T.coins}</b><i>원</i>`;
      if (T.coins !== before && goldChip.dataset.v !== undefined) {
        goldChip.classList.remove('up', 'down');
        void goldChip.offsetWidth;
        goldChip.classList.add(T.coins > before ? 'up' : 'down');
      }
    }
    setHtml(draw, drawHtml);
    const drawTip = tt`뽑기 ${BALANCE.draw.cost}원 (D)`;
    if (draw.title !== drawTip) draw.title = drawTip;
    draw.disabled = T.coins < BALANCE.draw.cost || barN >= BALANCE.team.barracksSlots;
    // 합성 button: total sets (badge hidden at 0); pop-up rows per tier with sets (never ancient)
    const groups = spectating ? new Map<number, unknown[][]>() : mergeSets(s, team);
    const total = [...groups.values()].reduce((n, g) => n + g.length, 0);
    // 합성 by hand: leave the mode when there is nothing to merge (and nothing picked), a spectator, or the game ended; drop picks
    // that are no longer valid (a unit sold / locked / already in a merge on its way)
    if (client.mergePick && (spectating || s.phase === 'lost' || s.phase === 'won' || (total === 0 && !client.mergePick.length))) cancelMerge(client);
    if (client.mergePick?.length) {
      const first = s.units.find((u) => u.id === client.mergePick![0]);
      const ok = first ? mergePickable(s, team, [first.id], mergeBusy(client)) : new Set<number>();
      if (!client.mergePick.every((id) => ok.has(id))) client.mergePick = [];
    }
    const picking = !!client.mergePick;
    // 축성: the wall button (free walls left as a badge, else the price), lit while wall mode is on
    const hexMode = s.mode === 'hex' && !spectating;
    wallBtn.style.display = hexMode ? '' : 'none';
    if (hexMode) {
      if (picking) client.wallMode = false;
      const free = Math.max(0, BALANCE.hex.freeWalls - (s.wallsBuilt ?? 0));
      setHtml(wallBtn, client.wallMode ? t('성벽 ✕') : free ? tt`성벽<b class="badge">${free}</b>` : tt`성벽 <small>${BALANCE.hex.wallCost}원</small>`);
      wallBtn.classList.toggle('on', client.wallMode);
      const tip = free ? tt`성벽: 빈 칸을 누르면 성벽을 쌓아요 (무료 ${free}개 남음). 성벽을 두 번 누르면 허물어요` : tt`성벽: 빈 칸을 누르면 ${BALANCE.hex.wallCost}원에 성벽을 쌓아요. 성벽을 두 번 누르면 허물어요`;
      if (wallBtn.title !== tip) wallBtn.title = tip;
    } else client.wallMode = false;
    setHtml(mergeAll, picking ? t('합성 ✕') : tt`합성${total ? `<b class="badge">${total}</b>` : ''}`);
    mergeAll.disabled = total === 0 && !picking;
    mergeAll.classList.toggle('merging', picking); // (the shared ON glow, kept on the red 합성 button)
    mergePop.style.display = picking ? '' : 'none';
    mergePop.classList.toggle('mpstrip', PHONE_CAM);
    // phones: the log is not on screen - a new warning (일기토 중, 일시정지 중, 코인 부족 ...) shows as a short toast over
    // the bottom bar, so a refused move is never silent
    if (PHONE_CAM) {
      const w = client.log[client.log.length - 1];
      if (w && w.cls === 'warn' && w.at > toastAt) {
        toastAt = w.at;
        const text = w.text.replace(/<[^>]+>/g, '').replace(/^좌석 \d+: /, '');
        if (text !== phToast.textContent || !phToast.classList.contains('on')) {
          phToast.textContent = text;
          phToast.classList.remove('on');
          void phToast.offsetWidth;
          phToast.classList.add('on');
        }
      }
    }
    // phones: a pop-up, sheet or card open - the floating 내 진영 button steps aside (src/style.css)
    if (PHONE_CAM) {
      const pop = picking || mergeMenu.style.display !== 'none' || synSheet.style.display !== 'none' || lcol.classList.contains('upsopen') || menu.style.display !== 'none' || client.selected !== null;
      if (document.body.classList.contains('popopen') !== pop) document.body.classList.toggle('popopen', pop);
    }
    if (mergeMenu.style.display !== 'none') {
      // the 합성 pop-up's rows (phones)
      const mk = [...groups].map(([tr, g]) => `${tr}:${g.length}`).join(',');
      if (!groups.size || picking) mergeMenu.style.display = 'none';
      else if (mk !== mergeMenuKey) {
        mergeMenuKey = mk;
        mergeMenu.innerHTML =
          `<button class="wbtn mmpick" data-a="pick">${t('골라서 합성')}</button><div class="mmsub">${t('한 번에 합성')}</div>` +
          [...groups]
            .sort((a, b) => a[0] - b[0])
            .map(([tier, sets]) => `<button class="wbtn mprow" data-tier="${tier}" title="${TIER_KO[tier]}: ${t('한 번에 합성')}"><span class="mptier mt-${tier}">${TIER_KO[tier]}</span><b>×${sets.length}</b></button>`)
            .join('');
      }
      placeMergeMenu();
    }
    if (picking && PHONE_CAM) {
      // phones: the slim strip "합성 1/3 · 같은 등급을 눌러 고르세요 · 취소"; it merges as soon as the count is reached
      const pick = client.mergePick!;
      if (mergePickReadyNow(client) && !client.mergeAsk) {
        confirmMerge(client);
        mergeKey = '';
      } else if (mergePickReadyNow(client)) {
        // (a sweep's 3 picks: no auto merge - 확인 / 취소)
        const key = `strip-ask|${pick.join(',')}`;
        if (key !== mergeKey) {
          mergeKey = key;
          mergePop.innerHTML = tt`<span class="mphead">합성 <b>${pick.length}/${BALANCE.merge.count}</b></span><button class="wbtn mpgo" data-a="ok">확인</button><button class="wbtn mpno" data-a="no">취소</button>`;
        }
      } else {
        const firstDef = pick.length ? getDef(s.units.find((u) => u.id === pick[0])!.def) : null;
        const key = `strip|${pick.join(',')}`;
        if (key !== mergeKey) {
          mergeKey = key;
          const hint = firstDef ? tt`${TIER_KO[firstDef.tier]} 등급 ${BALANCE.merge.count - pick.length}명 더 골라 주세요` : t('같은 등급을 눌러 고르세요');
          mergePop.innerHTML = tt`<span class="mphead">합성 <b>${pick.length}/${BALANCE.merge.count}</b></span><span class="mphint">${hint}</span><button class="wbtn mpno" data-a="no">취소</button>`;
        }
      }
    } else if (picking) {
      const pick = client.mergePick!;
      const ready = mergePickReadyNow(client);
      const firstDef = pick.length ? getDef(s.units.find((u) => u.id === pick[0])!.def) : null;
      const key = `${pick.join(',')}|${ready}|` + [...groups].map(([t, g]) => `${t}:${g.length}`).join(',');
      if (key !== mergeKey) {
        mergeKey = key;
        const hint = ready ? t('C 또는 확인을 누르면 합성돼요') : firstDef ? tt`${TIER_KO[firstDef.tier]} 등급 ${BALANCE.merge.count - pick.length}명 더 골라 주세요` : tt`같은 등급 ${BALANCE.merge.count}명을 눌러 고르세요 (흐린 유닛은 고를 수 없어요)`;
        mergePop.innerHTML =
          tt`<div class="mphead">합성 <b>${pick.length}/${BALANCE.merge.count}</b></div><p class="mphint">${hint}</p>` +
          tt`<div class="mpbtns">${ready ? t('<button class="wbtn mpgo" data-a="ok">확인</button>') : ''}<button class="wbtn mpno" data-a="no">취소</button></div>` +
          (groups.size ? t('<div class="mpsub">한 번에 합성</div>') : '') +
          [...groups]
            .sort((a, b) => a[0] - b[0])
            .map(([tier, sets]) => tt`<button class="wbtn mprow" data-tier="${tier}" title="${TIER_KO[tier]} 묶음을 모두 합성 (한 번에)"><span class="mptier mt-${tier}">${TIER_KO[tier]}</span><b>${tt`${sets.length}묶음`}</b></button>`)
            .join('');
      }
    } else mergeKey = '';
    const shared = sharedUpgrades(s);
    ups.forEach((b, g) => {
      const cost = upgradeCost(s, team, g);
      const max = T.upgrades[g] >= BALANCE.upgrades.maxLevel;
      // 2-player: the team's line - who bought how many levels ("Lv3 · 홍군 2 / 청군 1")
      const buyers = upgradeBuyers(s, g);
      // two lines: the name (+ 공동 tag), then the level and the NEXT price; the buyers only as a tiny tail and in the tooltip
      const counts = s.teams.map((_, t) => buyers.filter((x) => x === t).length);
      const by = shared && buyers.length ? `<i class="upby">${counts.map((n, t) => `${TEAM_NAME[t].slice(0, 1)}${n}`).join(' ')}</i>` : '';
      setHtml(
        b,
        tt`<span class="upname">${GROUP_KO[g]} 강화${shared ? t('<em class="uptag">공동</em>') : ''}</span>` +
          `<small class="upcost">Lv${T.upgrades[g]} ${max ? t('최대') : tt`→ <b>${cost}원</b>`}${by}</small>`,
      );
      b.title =
        tt`${GROUP_KO[g]} 강화 Lv${T.upgrades[g]}${max ? t(' (최대)') : tt` · 다음 단계 ${cost}원`}` +
        (shared ? tt`${buyers.length ? ` · ${s.teams.map((_, t) => `${TEAM_NAME[t]} ${counts[t]}`).join(' / ')}` : ''}
두 플레이어 공동 강화: 내 금으로 다음 단계를 사면 두 사람 유닛 모두 강해집니다` : '');
      b.disabled = T.coins < cost || max;
      // refund: the top level, only by its buyer (shared)
      const back = refundValue(s, team, g);
      const solo = !net || net.players.filter((p) => p.seat > 0).length === 1; // alone: every level is theirs
      const mineTop = !shared || solo || buyers[buyers.length - 1] === team;
      // (hidden, its slot kept: the three 강화 buttons stay the same width and line up)
      refunds[g].style.display = spectating ? 'none' : '';
      refunds[g].style.visibility = back > 0 && mineTop ? '' : 'hidden';
      refunds[g].title = tt`강화 1단계 되돌리기 (+${back}원)${shared ? t(' · 내가 산 맨 위 단계') : ''}`;
    });
    upInfo.innerHTML = ups.map((_, g) => `<div>${GROUP_KO[g]} Lv${T.upgrades[g]}</div>`).join('');
    if (!spectating && teamPick.style.display !== 'none') teamPick.style.display = 'none';
    const free = net && spectating && client.mode !== 'vs' ? net.freeSeats() : []; // 2인 경쟁: no joining a running game
    const seatKey = free.join(',');
    if (seatRow.dataset.key !== seatKey) {
      seatRow.dataset.key = seatKey;
      seatRow.innerHTML = free.length ? '' : `<span class="dim small">${client.mode === 'vs' ? t('경쟁 게임은 관전만 할 수 있어요') : t('빈 자리 없음')}</span>`;
      for (const seat of free) {
        const b = el('button', 'wbtn draw', tt`${td(SEAT_NAMES[seat])} 앉기`);
        b.title = t('빈 자리에 앉아 바로 합류 (먼저 누른 사람)');
        b.onclick = () => net!.send({ t: 'seat', seat });
        seatRow.append(b);
      }
    }

    // the other team(s): coins, kills, field only; 2인 경쟁: the opponent's name, castle HP, field, damage; 1인: none
    if (s.mode === 'vs') {
      other.innerHTML = s.teams
        .map((_, ot) => ot)
        .filter((ot) => ot !== team || spectating)
        .map((ot) => {
          const oField = s.units.filter((u) => u.team === ot && u.cell >= 0).length;
          const nick = net?.players.find((p) => p.seat === ot + 1)?.nick ?? (client.auto[ot] ? t('봇') : '');
          const hp = s.castles?.[ot] ?? 0;
          return tt`<div><b class="${teamCls(ot)}">${TEAM_NAME[ot]}</b>${nick ? `<span class="vsnick">${escName(nick)}</span>` : ''}<span><i>성</i> <b class="${hp > 50 ? '' : 'bad'}">${hp > 0 ? hp : t('함락')}</b></span><span><i>필드</i> ${oField}</span><span><i>피해량</i> ${fmtDmg(s.dmg.total[ot])}</span></div>`;
        })
        .join('');
    } else other.innerHTML = s.teams
      .map((_, ot) => ot)
      .filter((ot) => ot !== team)
      .map((ot) => {
        const oField = s.units.filter((u) => u.team === ot && u.cell >= 0).length;
        return tt`<div><b class="${teamCls(ot)}">${teamLabel(ot, client.mode === 4)}</b><span><i>코인</i> <b class="coin">${s.teams[ot].coins}</b></span><span><i>처치</i> ${s.kills[ot]}</span><span><i>필드</i> ${oField}</span></div>`;
      })
      .join('');
    other.style.display = other.innerHTML ? '' : 'none'; // (1인: no other team)

    // chat (net only), collapsible
    chatDock.style.display = net ? '' : 'none';
    if (net) {
      if (client.netStarted && chat.el.parentElement !== chatBody) chat.mount(chatBody); // before a game the lobby shows it
      if (prefs.chatOpen) seenChat = client.chat.length;
      const unread = client.chat.length - seenChat;
      setHtml(chatHead, tt`채팅 ${prefs.chatOpen ? '▾' : '▴'}${!prefs.chatOpen && unread > 0 ? ` <b class="unread">${unread}</b>` : ''}`);
      chatDock.classList.toggle('closed', !prefs.chatOpen);
    }

    // info card: the selected unit when its card was asked for (정보 button, right-click, long press), else next wave +
    // recent events. A selected unit without its card: the card and the chips fade and let the pointer through.
    const selU = client.selected !== null ? s.units.find((x) => x.id === client.selected) : undefined;
    if (!selU) client.detail = false;
    const u = client.detail ? selU : undefined;
    document.body.classList.toggle('unitsel', !!selU && !client.detail);
    let html: string;
    if (u) {
      const d = getDef(u.def);
      const n = mergeCandidates(s, u).length;
      const mine = u.team === client.team && !spectating;
      const locked = isLocked(s, u);
      const lockLeft = locked ? Math.ceil(((u.lockUntil ?? 0) - s.tick) / TPS / (net ? net.speed : client.speed)) : 0; // real seconds
      html = unitCardHtml(s, u, { mergeable: n, locked, lockLeft, mine });
      if (portraitDef !== u.def + (u.myth ? '*' : '')) {
        portraitDef = u.def + (u.myth ? '*' : '');
        portrait.className = `uportrait ptier-${u.myth ? 6 : d.tier}`;
        drawPortrait(portraitCanvas, d, !!u.myth);
      }
      setAct(mergeBtn, tt`합성 ${Math.min(n, BALANCE.merge.count)}/${BALANCE.merge.count}`);
      mergeBtn.disabled = !mine || locked || !!u.keep || n < BALANCE.merge.count;
      mergeBtn.classList.toggle('ready', !mergeBtn.disabled); // a merge is possible: the button glows
      mergeBtn.title = mergeBtn.disabled ? '' : t('이 유닛과 같은 등급 유닛 2명을 합성합니다 (M)');
      setAct(keepBtn, u.keep ? t('잠금 해제') : t('잠금'));
      keepBtn.disabled = !mine;
      setAct(sellBtn, tt`판매 +${BALANCE.units.sellRefundByTier[d.tier] * (u.myth ? MYTH.sellMult : 1)}원`);
      sellBtn.disabled = !mine || locked;
      storeBtn.disabled = !mine || locked || u.cell < 0;
      selRow.style.display = mine ? '' : 'none';
    } else if (!prefs.waveOpen && !cardPeek) {
      // one compact line: the next wave and the categories that beat it ("다음: 기병 · 검▲ 창▲▲")
      html =
        s.round < BALANCE.rounds.total
          ? PHONE_CAM
            ? `<div class="waveline">${t('다음 웨이브')}&nbsp; ${catSpan(s.nextCategory)}${isBossRound(s.round + 1, s) ? t(' <b class="bad">보스</b>') : ''} · ${strongHtml(s.nextCategory)}</div>` // (phones: its own line under the bar)
            : tt`<div class="waveline">다음: ${catSpan(s.nextCategory)}${isBossRound(s.round + 1, s) ? t(' <b class="bad">보스</b>') : ''} · ${strongHtml(s.nextCategory)}</div>`
          : t('<div class="waveline">마지막 라운드</div>');
      selRow.style.display = 'none';
    } else {
      const nextBoss = isBossRound(s.round + 1, s);
      // at most CARD_LINES lines: wave info first, then the newest events (fade after LOG_FADE_MS, gone after LOG_KEEP_MS)
      const lines = [
        bossLine(s),
        s.round > 0 ? tt`<div>이번 웨이브 ${catSpan(s.waveCategory)}${isBossRound(s.round, s) ? t(' <b class="bad">보스</b>') : ''} · ${td(BALANCE.factions[s.faction])}${s.faction === BALANCE.terracotta.faction ? t(' <span title="병마용은 처음 쓰러지면 흙인형으로 다시 일어섭니다. 흙인형 = 마지막 목숨">(흙인형 = 마지막 목숨)</span>') : ''}</div>` : '',
        s.round < BALANCE.rounds.total
          ? tt`<div>다음 웨이브 ${catSpan(s.nextCategory)}${nextBoss ? t(' <b class="bad">보스</b>') : ''} · ${matchupHtml(s.nextCategory)}</div>`
          : t('<div>마지막 라운드</div>'),
        guojiaPreview(s, team),
        realmLine(s),
      ].filter(Boolean);
      const now = performance.now();
      const events = client.log
        .filter((l) => now - l.at < LOG_KEEP_MS)
        .slice(-Math.max(0, CARD_LINES - lines.length))
        .reverse()
        .map((l) => `<div class="${l.cls} logline${now - l.at > LOG_FADE_MS ? ' old' : ''}">${l.text}</div>`);
      html = [...lines, ...events].join('');
      selRow.style.display = 'none';
    }
    if (html !== lastCard) cardText.innerHTML = lastCard = html;
    const compact = !prefs.waveOpen && !cardPeek && !u;
    // phones: the card opens under the place of its one-line tab, centred on it (inside the field): the tab's place as
    // it was tapped (opened another way, e.g. a long press on a unit: as it is now); no layout read on other refreshes
    const open = !compact || !!u;
    const anchor = PHONE_CAM && open && !cardOpen ? (tabAnchor >= 0 ? tabAnchor : card.offsetLeft + card.offsetWidth / 2) : -1;
    card.classList.remove('collapsed');
    card.classList.toggle('compact', compact);
    card.classList.toggle('unitmode', !!u);
    const folded = card.classList.contains('nofit');
    if (!folded && !card.classList.contains('peek')) cardPeek = false; // room again: the card is back in place
    // a labelled tab (정보 ▴ / 유닛 정보 ▴) is a shared small button; the plain ▴ / ▾ / ✕ stays an icon
    const label = !u && (!!selU || folded);
    const togCls = label ? 'wbtn sm cardtoggle lbl' : 'icon cardtoggle';
    if (cardToggle.className !== togCls) cardToggle.className = togCls;
    cardToggle.textContent = u ? '✕' : selU ? t('유닛 정보 ▴') : folded ? t('정보 ▴') : compact ? (PHONE_CAM ? '▴' : t('정보 ▴')) : '▾';
    if (PHONE_CAM && open !== cardOpen) {
      cardOpen = open;
      card.style.left = '';
      if (open && card.offsetParent) {
        const lo = lcol.offsetWidth + 6;
        const hi = (card.offsetParent as HTMLElement).offsetWidth - card.offsetWidth - 6;
        card.style.left = `${Math.round(Math.max(lo, Math.min(hi, anchor - card.offsetWidth / 2)))}px`;
      }
    }

    // name bar: 홍군: name · 청군: name ("(나)", 빈 자리, (연결 끊김))
    let names = '';
    if (net && client.netStarted) {
      const who = (seat: number) => {
        const p = net.players.find((x) => x.seat === seat);
        if (!p) return t('<span class="nb-empty">빈 자리</span>');
        const me = p.pid === net.pid ? t(' <small>(나)</small>') : '';
        return p.online ? `<b>${escName(p.nick)}</b>${titleTag(p.ti)}${me}` : tt`<span class="nb-gone">${escName(p.nick)}${me} (연결 끊김)</span>`;
      };
      names = s.teams.map((_, t) => `<span class="${teamCls(t)}">${td(SEAT_NAMES[t + 1])}: ${who(t + 1)}</span>`).join('<i>·</i>');
    }
    setHtml(namebar, names);
    namebar.style.display = names ? '' : 'none';

    // banner over the board: AFK warning (player)
    const nowMs = Date.now();
    const afkLeft = net && playing && net.afkUntil > nowMs ? Math.ceil((net.afkUntil - nowMs) / 1000) : 0;
    const notice = client.notice && client.notice.until > nowMs ? client.notice.text : '';
    const bannerKey = afkLeft ? 'afk' : notice ? `notice:${notice}` : '';
    if (banner.dataset.key !== bannerKey) {
      banner.dataset.key = bannerKey;
      banner.style.display = bannerKey ? '' : 'none';
      if (!afkLeft && notice) banner.textContent = `📢 ${notice}`;
      if (afkLeft) {
        // built once per warning: only the seconds change below, so the button stays under the pointer
        banner.innerHTML = t(`자리 비움 경고: <b class="afkleft"></b>초 안에 행동하지 않으면 자리가 비워져요 <button class="wbtn draw">여기 있어요</button>`);
        banner.querySelector('button')!.onclick = () => {
          net!.afkUntil = 0;
          net!.send({ t: 'afk_ok' });
        };
      }
    }
    if (afkLeft) {
      const left = banner.querySelector<HTMLElement>('.afkleft')!;
      if (left.textContent !== String(afkLeft)) left.textContent = String(afkLeft);
    }
    const showCatchUp = client.catchUpShown; // (a spectator inside its playback buffer is live, not catching up)
    catchUp.style.display = showCatchUp ? '' : 'none';
    const wantSound = spectating && audio.blocked && !(prefs.musicMute && prefs.sfxMute);
    if ((soundOn.style.display !== 'none') !== wantSound) soundOn.style.display = wantSound ? '' : 'none';
    if (showCatchUp) catchUp.textContent = tt`따라잡는 중... (${Math.round(client.catchUpProgress * 100)}%)`;

    renderMeter();
    vsOutcome(s, team, spectating, playing);
    const nowFit = performance.now();
    if (nowFit - fitAt > (PHONE_CAM ? 600 : 200)) {
      fitAt = nowFit;
      fit.run();
    }
    if (openWin === 'settings') refreshSettings();
    if (menu.style.display !== 'none') placeMenu();
    if (dev) {
      for (const b of [...seatBtns, ...botBtns, newBtn, ...testSpeed]) b.style.display = net ? 'none' : '';
      seatBtns.forEach((b, i) => b.classList.toggle('on', client.seat === i + 1));
      botBtns.forEach((b, i) => b.classList.toggle('on', client.auto[i]));
      testSpeed.forEach((b, i) => b.classList.toggle('on', client.speed === [1, 2, 4][i] * NET.speedBase));
      seedChip.textContent = `seed ${client.seed}${net ? ` · ${td(SEAT_NAMES[client.seat])}${net.isHost ? t(' (방장)') : ''}${client.desyncs ? tt` · 동기화 복구 ${client.desyncs}회` : ''}` : ''}`;
    }
  }
  setInterval(refresh, 100);
  mountAugUi(client); // 증강 개인: its own HUD, pick screen and card panel (only when the game has s.ag)
  refresh();
}
