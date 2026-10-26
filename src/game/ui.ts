// DOM HUD / team panels. Reads sim state, sends commands through the client.

import { BALANCE, CATEGORIES, type Category } from '../../config/balance';
import {
  barracksOf,
  centerCount,
  isCenterCell,
  isLocked,
  cooldownTicks,
  counterIndex,
  getDef,
  isBossRound,
  mergeCandidates,
  mergeTwins,
  ticksLeft,
  TPS,
  unitAttack,
  unitRange,
  upgradeCost,
  type Seat,
  type SimEvent,
  type TeamId,
} from '../sim';
import { NET, SEAT_NAMES } from '../net/protocol';
import type { ChatPanel } from './chat';
import type { Client } from './client';
import { GENERAL_INFO } from './generalInfo';
import { requestMerge } from './merge';
import { prefs, savePrefs } from './prefs';
import { CATEGORY_KO, TIER_KO } from './scene';

const GROUP_KO = ['일반~정예', '희귀~전설', '고대'];
// attacker -> target counter index (BALANCE.counter order) shown as icons
const MATCH_ICON = ['–', '▲▲', '▲', '▼', '▼▼'];
const MATCH_CLS = ['even', 'up2', 'up1', 'down1', 'down2'];
const catSpan = (c: Category) => `<span class="cat cat-${c}">${CATEGORY_KO[c]}</span>`;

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

const ENEMY_TIER_KO: Record<string, string> = { normal: '일반', rare: '희귀', elite: '정예', legend: '전설', boss: '보스' };

/** 곽가 on the team's field: exact composition of the next wave (per spawn gate), from the sim's prebuilt wave. */
function guojiaPreview(s: Client['sim'], team: TeamId): string {
  if (!s.nextWave.length || !s.units.some((u) => u.team === team && u.cell >= 0 && getDef(u.def).skill === 'guojia')) return '';
  const cats = CATEGORIES.map((c) => [c, s.nextWave.filter((w) => w.category === c).length] as const).filter(([, n]) => n > 0);
  const tiers = Object.keys(ENEMY_TIER_KO)
    .map((t) => [t, s.nextWave.filter((w) => w.tier === t).length] as const)
    .filter(([t, n]) => n > 0 && t !== 'normal');
  return (
    `<div class="good">곽가 십승십패: 입구마다 ${s.nextWave.length}명 · ` +
    cats.map(([c, n]) => `${catSpan(c)}${n}`).join(' ') +
    (tiers.length ? ' · ' + tiers.map(([t, n]) => `${ENEMY_TIER_KO[t]} ${n}`).join(' ') : '') +
    '</div>'
  );
}

export function mountUi(client: Client, newGame: () => void, leaveRoom: () => void, chat: ChatPanel) {
  const hud = document.getElementById('hud')!;
  const panel = document.getElementById('panel')!;

  // ---------------- top bar
  const info = el('div', 'info');
  const controls = el('div', 'controls');
  hud.append(info, controls);

  const seatBtns = ([1, 2, 3, 4] as Seat[]).map((seat) => {
    const b = el('button', 'seat', `좌석 ${seat} (${seat <= 2 ? 'A' : 'B'})`);
    b.title = '테스트용: 한 브라우저에서 4좌석을 전환';
    b.onclick = () => {
      client.seat = seat;
      client.selected = null;
    };
    return b;
  });
  const pauseBtn = el('button', '', '일시정지');
  const togglePause = () => {
    if (client.net) client.net.send({ t: 'pause', on: !client.net.paused });
    else client.paused = !client.paused;
  };
  pauseBtn.onclick = togglePause;
  const speedBtns = [1, 2].map((sp) => {
    const b = el('button', 'speed', `x${sp}`);
    // net: speed is a vote; x2 only when every seated player votes for it
    b.onclick = () => (client.net ? client.net.send({ t: 'speed', x2: sp === 2 }) : (client.speed = sp));
    return b;
  });
  const newBtn = el('button', '', '새 게임');
  newBtn.onclick = newGame;
  const botBtns = ([0, 1] as TeamId[]).map((team) => {
    const b = el('button', 'auto', `${team === 0 ? 'A' : 'B'} 봇`);
    b.title = '봇이 이 팀을 대신 플레이 (테스트용)';
    b.onclick = () => (client.auto[team] = !client.auto[team]);
    return b;
  });
  const namesBtn = el('button', 'toggle', '장수 이름 표시');
  namesBtn.title = '장수 칸 아래에 이름 표시 (이 브라우저에만 저장)';
  const syncNames = () => namesBtn.classList.toggle('on', prefs.generalNames);
  namesBtn.onclick = () => {
    prefs.generalNames = !prefs.generalNames;
    savePrefs();
    syncNames();
  };
  syncNames();
  const fxBtn = el('button', 'toggle', '효과 줄이기');
  fxBtn.title = '파티클 절반, 화면 흔들림·번쩍임 없음 (이 브라우저에만 저장)';
  const syncFx = () => fxBtn.classList.toggle('on', prefs.reduceFx);
  fxBtn.onclick = () => {
    prefs.reduceFx = !prefs.reduceFx;
    savePrefs();
    syncFx();
  };
  syncFx();
  // spectators: which team's board to follow, and the queue for the next game
  const viewBtns = ([0, 1] as TeamId[]).map((team) => {
    const b = el('button', 'seat', `${team === 0 ? 'A' : 'B'}팀 보기`);
    b.onclick = () => {
      client.seat = team === 0 ? 1 : 3;
      client.selected = null;
    };
    return b;
  });
  const surrenderBtn = el('button', 'toggle', '항복 투표');
  surrenderBtn.title = '접속한 플레이어 과반수가 찬성하면 패배로 끝나요';
  surrenderBtn.onclick = () => client.net?.send({ t: 'surrender', on: !client.net.surrender.includes(client.net.pid) });
  // banners over the board: AFK warning (player), seat offer at a round start (spectator)
  const banner = el('div', 'catchup banner');
  document.getElementById('game')!.append(banner);
  const queueBtn = el('button', 'toggle', '다음 판 참가');
  queueBtn.onclick = () => client.net?.send({ t: 'queue', on: !client.net.myQueue });
  const specBadge = el('span', 'chip specbadge');
  const catchUp = el('div', 'catchup', '따라잡는 중...');
  document.getElementById('game')!.append(catchUp);
  const leaveBtn = el('button', '', '방 나가기');
  leaveBtn.onclick = leaveRoom;
  controls.append(...seatBtns, el('span', 'sep'), pauseBtn, ...speedBtns, el('span', 'sep'), newBtn, leaveBtn, el('span', 'sep'), ...botBtns, ...viewBtns, queueBtn, surrenderBtn, el('span', 'sep'), namesBtn, fxBtn);

  // ---------------- team panels + selection
  const cols = ([0, 1] as TeamId[]).map((team) => {
    const col = el('div', 'team');
    const title = el('h3', '', team === 0 ? 'A팀 (좌석 1·2)' : 'B팀 (좌석 3·4)');
    const stats = el('div', 'stats');
    const row1 = el('div', 'row');
    const draw = el('button', 'big');
    draw.onclick = () => client.send({ t: 'draw', seat: client.seat });
    const auto = el('button', 'big toggle');
    auto.onclick = () => client.send({ t: 'autoMerge', seat: client.seat, on: !client.sim.teams[team].autoMerge });
    row1.append(draw, auto);
    const ups = [0, 1, 2].map((group) => {
      const b = el('button', 'up');
      b.onclick = () => client.send({ t: 'upgrade', seat: client.seat, group });
      return b;
    });
    const upRow = el('div', 'row');
    upRow.append(...ups);
    const wave = el('div', 'wave');
    col.append(title, stats, row1, upRow, wave);
    return { col, stats, draw, auto, ups, wave };
  });
  const center = el('div', 'center');
  const selBox = el('div', 'sel');
  const selText = el('div');
  const mergeBtn = el('button', '');
  const sellBtn = el('button', '');
  const storeBtn = el('button', '', '병영으로 (B)');
  const keepBtn = el('button', '', '잠금 (L)');
  keepBtn.title = '잠긴 유닛은 합성 재료로 쓰이지 않아요 (수동·자동 모두)';
  const selRow = el('div', 'row');
  selRow.append(mergeBtn, keepBtn, sellBtn, storeBtn);
  selBox.append(selText, selRow);
  const logBox = el('div', 'log');
  center.append(selBox, logBox);
  const help = el(
    'div',
    'help',
    '드래그: 유닛 이동/배치 (병영 칸에 놓으면 보관, 가운데 보라색 칸 = 중앙: 팀당 3명, 들어가면 60초 고정, 통로 적만 공격) · 클릭: 선택 (합성 가능한 유닛이 빛남: 같은 병종 병사 / 같은 등급 무장, 흰색 = 같은 등급) → 한 번 더 클릭하면 합성 · L: 잠금(합성 재료로 안 씀) · 우클릭/길게 누르기: 판매 · 키: 1-4 좌석, D 뽑기, M 합성, S 판매, B 병영으로, Space 일시정지',
  );
  const cmdUnit = (t: 'merge' | 'sell' | 'store' | 'keep') => {
    if (client.selected === null) return;
    if (t === 'merge') return void requestMerge(client, client.selected);
    if (t === 'keep') {
      const u = client.sim.units.find((x) => x.id === client.selected);
      if (u) client.send({ t: 'keep', seat: client.seat, unit: u.id, on: !u.keep });
      return;
    }
    client.send({ t, seat: client.seat, unit: client.selected });
  };
  mergeBtn.onclick = () => cmdUnit('merge');
  keepBtn.onclick = () => cmdUnit('keep');
  sellBtn.onclick = () => cmdUnit('sell');
  storeBtn.onclick = () => cmdUnit('store');
  panel.append(cols[0].col, center, cols[1].col, help);

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '4' && !client.net) {
      client.seat = Number(k) as Seat;
      client.selected = null;
    } else if (k === 'd') client.send({ t: 'draw', seat: client.seat });
    else if (k === 'm') cmdUnit('merge');
    else if (k === 's') cmdUnit('sell');
    else if (k === 'b') cmdUnit('store');
    else if (k === 'l') cmdUnit('keep');
    else if (k === 'escape') client.selected = null;
    else if (k === ' ') {
      togglePause();
      e.preventDefault();
    }
  });

  // ---------------- sim events -> log
  client.onEvents((ev: SimEvent[]) => {
    for (const e of ev) {
      if (e.e === 'round') client.addLog(`라운드 ${e.round} 시작${isBossRound(e.round) ? ' — 보스!' : ''}`, 'round');
      else if (e.e === 'draw' && getDef(e.def).tier >= 3) client.addLog(`${e.team === 0 ? 'A' : 'B'}팀 뽑기: ${TIER_KO[getDef(e.def).tier]} ${getDef(e.def).name}!`, 'good');
      else if (e.e === 'merge') client.addLog(`${e.team === 0 ? 'A' : 'B'}팀 합성: ${getDef(e.from).name} → ${TIER_KO[getDef(e.to).tier]} ${getDef(e.to).name}`, 'good');
      else if (e.e === 'reject') client.addLog(`좌석 ${e.seat}: ${e.reason}`, 'warn');
      else if (e.e === 'leak') client.addLog(`성 피해 -${e.damage}`, 'bad');
    }
  });

  // ---------------- refresh
  function refresh() {
    const s = client.sim;
    const secs = Math.ceil(ticksLeft(s) / TPS);
    const phase =
      s.phase === 'prep' ? `준비 ${secs}초` : s.phase === 'lost' ? '<b class="bad">패배 — 성 함락</b>' : s.phase === 'won' ? '<b class="good">승리!</b>' : `${secs}초`;
    // one chip per value, with spacing, so numbers never run into each other
    const chip = (label: string, value: string, cls = '') => `<span class="chip"><i>${label}</i><b class="${cls}">${value}</b></span>`;
    info.innerHTML =
      chip('라운드', `${s.round}/${BALANCE.rounds.total}`) +
      chip('시간', phase) +
      chip('성 HP', `${s.castleHp}/${BALANCE.castle.hp}`, s.castleHp <= 30 ? 'bad' : '') +
      chip('A팀', `${s.teams[0].coins}원`, 'coin') +
      chip('B팀', `${s.teams[1].coins}원`, 'coin') +
      chip('적', `${s.enemies.length}`) +
      `<span class="chip dim small">seed ${client.seed}</span>`;
    const net = client.net;
    // in game the chat sits in the side panel under the unit info (never over the map)
    if (net && client.netStarted && chat.el.parentElement !== center) chat.mount(center);
    for (const b of [...seatBtns, ...botBtns, newBtn]) b.style.display = net ? 'none' : '';
    leaveBtn.style.display = net ? '' : 'none';
    const spectating = client.spectating && client.netStarted;
    document.body.classList.toggle('spectating', spectating);
    for (const b of [...viewBtns, queueBtn]) b.style.display = spectating ? '' : 'none';
    viewBtns.forEach((b, i) => b.classList.toggle('on', client.team === i));
    queueBtn.classList.toggle('on', !!net?.myQueue);
    queueBtn.textContent = net?.myQueue ? `다음 판 대기 ${net.queue.indexOf(net.myQueue) + 1}번째` : '다음 판 참가';
    for (const b of [pauseBtn, ...speedBtns]) b.style.display = spectating ? 'none' : '';
    const playing = !!net && client.netStarted && !spectating;
    surrenderBtn.style.display = playing ? '' : 'none';
    if (net && playing) {
      const connected = net.players.filter((p) => p.online).length;
      const votes = net.surrender.length;
      const mine = net.surrender.includes(net.pid);
      surrenderBtn.classList.toggle('on', mine);
      surrenderBtn.textContent = `항복 투표 ${votes}/${Math.floor(connected / 2) + 1}${mine ? ' ✓' : ''}`;
    }
    const nowMs = Date.now();
    const afkLeft = net && playing && net.afkUntil > nowMs ? Math.ceil((net.afkUntil - nowMs) / 1000) : 0;
    const offerLeft = net && spectating && net.myQueue && net.myQueue.offerUntil > nowMs ? Math.ceil((net.myQueue.offerUntil - nowMs) / 1000) : 0;
    const bannerKey = afkLeft ? `afk${afkLeft}` : offerLeft ? `offer${offerLeft}` : '';
    if (banner.dataset.key !== bannerKey) {
      banner.dataset.key = bannerKey;
      banner.style.display = bannerKey ? '' : 'none';
      if (afkLeft) {
        banner.innerHTML = `자리 비움 경고: ${afkLeft}초 안에 행동하지 않으면 자리가 비워져요 <button class="big">여기 있어요</button>`;
        banner.querySelector('button')!.onclick = () => {
          net!.afkUntil = 0;
          net!.send({ t: 'afk_ok' });
        };
      } else if (offerLeft) {
        banner.innerHTML = `빈 자리가 났어요! ${offerLeft}초 안에 수락하면 바로 참가 <button class="big">수락</button> <button>거절</button>`;
        const [ok, no] = banner.querySelectorAll('button');
        ok.onclick = () => net!.send({ t: 'accept', on: true });
        no.onclick = () => net!.send({ t: 'accept', on: false });
      }
    }
    const behind = client.behind;
    catchUp.style.display = behind > 40 ? '' : 'none';
    if (behind > 40) catchUp.textContent = `따라잡는 중... (${Math.round((client.sim.tick / Math.max(1, client.upTo)) * 100)}%)`;
    seatBtns.forEach((b, i) => b.classList.toggle('on', client.seat === i + 1));
    botBtns.forEach((b, i) => b.classList.toggle('on', client.auto[i]));
    if (net) {
      const seated = net.players.filter((p) => p.seat > 0 && p.online);
      const votes = seated.filter((p) => p.x2).length;
      speedBtns[0].classList.toggle('on', net.speed === 1);
      speedBtns[1].classList.toggle('on', net.speed === 2);
      speedBtns[1].textContent = `x2 투표 ${votes}/${seated.length}${net.me?.x2 ? ' ✓' : ''}`;
      pauseBtn.classList.toggle('on', net.paused);
      const left = net.me?.pausesLeft ?? NET.pausesPerGame;
      const canResume = net.pausedByPid === net.pid || net.isHost;
      pauseBtn.textContent = net.paused ? `재개 (${net.pausedBy})` : `일시정지 (${left}회 남음)`;
      pauseBtn.disabled = net.paused ? !canResume : left <= 0;
      const who = [1, 2, 3, 4]
        .map((seat) => {
          const p = net.players.find((x) => x.seat === seat);
          return `${SEAT_NAMES[seat]} ${p ? `${p.nick}${p.online ? '' : '(끊김)'}` : '-'}`;
        })
        .join(' · ');
      specBadge.textContent = spectating ? `관전 중 (${net.spectators}/${NET.maxSpectators})` : `관전 ${net.spectators}명`;
      info.append(specBadge);
      info.innerHTML += `<span class="chip wide dim">${spectating ? `관전: ${SEAT_NAMES[client.seat][0]}팀 보기` : `나: ${SEAT_NAMES[client.seat]}${net.isHost ? ' (방장)' : ''}`} · ${net.open ? '연결됨' : '<b class="bad">재접속 중</b>'} · ${who}${client.desyncs ? ` · 동기화 복구 ${client.desyncs}회` : ''}</span>`;
    } else {
      speedBtns[1].textContent = 'x2';
      speedBtns.forEach((b, i) => b.classList.toggle('on', client.speed === [1, 2][i]));
      pauseBtn.classList.toggle('on', client.paused);
      pauseBtn.textContent = '일시정지';
      pauseBtn.disabled = false;
    }

    const nextBoss = isBossRound(s.round + 1);
    const waveHtml =
      (s.round > 0 ? `<div>이번 웨이브: ${catSpan(s.waveCategory)}${isBossRound(s.round) ? ' <b class="bad">보스</b>' : ''} · ${BALANCE.factions[s.faction]}</div>` : '') +
      (s.round < BALANCE.rounds.total
        ? `<div>다음 웨이브: ${catSpan(s.nextCategory)}${nextBoss ? ' <b class="bad">보스</b>' : ''}</div><div class="mus">${matchupHtml(s.nextCategory)}</div>`
        : '<div>마지막 라운드</div>');

    for (const team of [0, 1] as TeamId[]) {
      const C = cols[team];
      const T = s.teams[team];
      const active = client.team === team;
      C.col.classList.toggle('active', active);
      const bar = barracksOf(s, team).filter(Boolean).length;
      const field = s.units.filter((u) => u.team === team && u.cell >= 0 && !isCenterCell(u.cell)).length;
      const center = centerCount(s, team);
      C.stats.innerHTML = `코인 <b class="coin">${T.coins}원</b> · 처치 ${s.kills[team]} · 필드 ${field} · 병영 ${bar}/${BALANCE.team.barracksSlots}<br>중앙 <b class="${center >= BALANCE.center.maxUnitsPerTeam ? 'warn' : ''}">${center}/${BALANCE.center.maxUnitsPerTeam}</b>`;
      C.draw.textContent = `뽑기 ${BALANCE.draw.cost}원 [D]`;
      C.draw.disabled = !active || T.coins < BALANCE.draw.cost || bar >= BALANCE.team.barracksSlots;
      C.auto.textContent = `자동 합성 ${T.autoMerge ? 'ON' : 'OFF'}`;
      C.auto.classList.toggle('on', T.autoMerge);
      C.auto.disabled = !active;
      C.ups.forEach((b, g) => {
        const cost = upgradeCost(s, team, g);
        b.innerHTML = `${GROUP_KO[g]} 강화<br>Lv${T.upgrades[g]} · ${cost}원`;
        b.disabled = !active || T.coins < cost || T.upgrades[g] >= BALANCE.upgrades.maxLevel;
      });
      C.wave.innerHTML = waveHtml + guojiaPreview(s, team);
    }

    const u = client.selected !== null ? s.units.find((x) => x.id === client.selected) : undefined;
    if (u) {
      const d = getDef(u.def);
      const n = mergeCandidates(s, u).length;
      const nSame = mergeTwins(s, u).length;
      const mine = u.team === client.team;
      const locked = isLocked(s, u);
      const lockLeft = locked ? Math.ceil(((u.lockUntil ?? 0) - s.tick) / TPS) : 0;
      const atk = Math.round(unitAttack(s, u, d));
      const cdSec = (cooldownTicks(d) / TPS).toFixed(2);
      selText.innerHTML =
        `<b class="tier-${d.tier}">${TIER_KO[d.tier]} ${d.name}</b> ${catSpan(d.category)} · ${u.team === 0 ? 'A' : 'B'}팀 · 합성 가능 ${n}명 (같은 등급 ${nSame}명)${u.keep ? ' · 🔒 잠김' : ''}<br>` +
        `공격력 ${atk} · 사거리 ${unitRange(d)} · 공격 간격 ${cdSec}s${BALANCE.units.byCategory[d.category].melee ? ' · 근접 (길 옆만)' : ''}` +
        (d.skill && GENERAL_INFO[d.name] ? `<br>스킬: ${GENERAL_INFO[d.name].skill}` : '') +
        (isCenterCell(u.cell) ? `<br><span class="cat-strategist">중앙 배치: 통로의 적만 공격</span>${locked ? ` · <b class="warn">이동/합성/판매 불가 ${lockLeft}초</b>` : ''}` : '') +
        (mine && !locked && !u.keep && n >= BALANCE.merge.count
          ? `<br><span class="good">한 번 더 클릭하면 합성!</span>${nSame < BALANCE.merge.count ? ' <span class="warn">(등급이 섞여요)</span>' : ''}`
          : '');
      mergeBtn.textContent = `합성 ${Math.min(n, BALANCE.merge.count)}/${BALANCE.merge.count} (M)`;
      mergeBtn.disabled = !mine || locked || !!u.keep || n < BALANCE.merge.count;
      keepBtn.textContent = u.keep ? '잠금 해제 (L)' : '잠금 (L)';
      keepBtn.disabled = !mine;
      sellBtn.textContent = `판매 +${BALANCE.units.sellRefundByTier[d.tier]}원 (S)`;
      sellBtn.disabled = !mine || locked;
      storeBtn.disabled = !mine || locked || u.cell < 0;
      selRow.style.visibility = 'visible';
    } else {
      selText.innerHTML =
        '<span class="dim">유닛을 클릭해 선택하세요.<br>상성: 검 → 창 → 기병 → 궁 → 책략 → 검<br>▲▲ +60% · ▲ +25% · – 0 · ▼ -20% · ▼▼ -40%</span>';
      selRow.style.visibility = 'hidden';
    }

    logBox.innerHTML = client.log
      .slice()
      .reverse()
      .map((l) => `<div class="${l.cls}">${l.text}</div>`)
      .join('');
  }
  setInterval(refresh, 100);
  refresh();
}
