// DOM HUD / side panel. Reads sim state, sends commands through the client.

import { BALANCE, type Category } from '../../config/balance';
import {
  barracksOf,
  cooldownTicks,
  getDef,
  isBossRound,
  mergeCandidates,
  ticksLeft,
  TPS,
  unitAttack,
  unitRange,
  upgradeCost,
  type Seat,
  type SimEvent,
  type TeamId,
} from '../sim';
import type { Client } from './client';
import { CATEGORY_KO } from './scene';

const TIER_KO = ['일반', '숙련', '정예', '희귀', '전설', '고대'];
const GROUP_KO = ['일반~정예', '희귀~전설', '고대'];
const TRAIT_KO: Record<string, (v: number) => string> = {
  atk: (v) => `공격력 +${Math.round(v * 100)}%`,
  speed: (v) => `공격 속도 +${Math.round(v * 100)}%`,
  range: (v) => `사거리 +${v}`,
  crit: (v) => `${Math.round(v * 100)}% 확률 치명타 x${BALANCE.units.critMult}`,
  splash: (v) => `반경 ${v} 범위 피해 ${BALANCE.units.traitSplashDamage * 100}%`,
  slow: (v) => `적중 시 ${Math.round(v * 100)}% 감속`,
  gold: (v) => `처치 시 코인 +${v}`,
  aura: (v) => `주변 아군 공격력 +${Math.round(v * 100)}%`,
};
const catSpan = (c: Category) => `<span class="cat cat-${c}">${CATEGORY_KO[c]}</span>`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export function mountUi(client: Client, newGame: () => void) {
  const hud = document.getElementById('hud')!;
  const panel = document.getElementById('panel')!;

  // ---------------- HUD
  const info = el('div', 'info');
  const controls = el('div', 'controls');
  hud.append(info, controls);

  const seatBtns = ([1, 2, 3, 4] as Seat[]).map((seat) => {
    const b = el('button', 'seat', `좌석 ${seat} (${seat <= 2 ? 'A' : 'B'})`);
    b.onclick = () => {
      client.seat = seat;
      client.selected = null;
    };
    return b;
  });
  const pauseBtn = el('button', '', '일시정지');
  pauseBtn.onclick = () => (client.paused = !client.paused);
  const speedBtns = [1, 2, 4].map((sp) => {
    const b = el('button', 'speed', `x${sp}`);
    b.onclick = () => (client.speed = sp);
    return b;
  });
  const autoBtns = ([0, 1] as TeamId[]).map((team) => {
    const b = el('button', 'auto', `${team === 0 ? 'A' : 'B'} 자동`);
    b.title = '봇이 이 팀을 대신 플레이 (테스트용)';
    b.onclick = () => (client.auto[team] = !client.auto[team]);
    return b;
  });
  const newBtn = el('button', '', '새 게임');
  newBtn.onclick = newGame;
  controls.append(...seatBtns, el('span', 'sep'), pauseBtn, ...speedBtns, el('span', 'sep'), ...autoBtns, newBtn);

  // ---------------- panel: two team columns + selection + log
  const cols = ([0, 1] as TeamId[]).map((team) => {
    const col = el('div', 'team');
    const title = el('h3', '', team === 0 ? 'A팀 (좌석 1·2)' : 'B팀 (좌석 3·4)');
    const stats = el('div', 'stats');
    const draw = el('button', 'big');
    draw.onclick = () => client.send({ t: 'draw', seat: client.seat });
    const ups = [0, 1, 2].map((group) => {
      const b = el('button', 'up');
      b.onclick = () => client.send({ t: 'upgrade', seat: client.seat, group });
      return b;
    });
    const upRow = el('div', 'row');
    upRow.append(...ups);
    col.append(title, stats, draw, upRow);
    return { col, stats, draw, ups };
  });
  const selBox = el('div', 'sel');
  const selText = el('div');
  const mergeBtn = el('button', '');
  const sellBtn = el('button', '');
  const storeBtn = el('button', '', '병영으로 (B)');
  const selRow = el('div', 'row');
  selRow.append(mergeBtn, sellBtn, storeBtn);
  selBox.append(selText, selRow);
  const logBox = el('div', 'log');
  const help = el(
    'div',
    'help',
    '클릭: 유닛 선택 → 빈 칸 클릭: 배치/이동 (Shift+클릭: 맞교환) · 우클릭: 선택 해제 · 키: 1-4 좌석, D 뽑기, M 합성, S 판매, B 병영으로, Space 일시정지',
  );
  const cmdUnit = (t: 'merge' | 'sell' | 'store') => {
    if (client.selected !== null) client.send({ t, seat: client.seat, unit: client.selected });
  };
  mergeBtn.onclick = () => cmdUnit('merge');
  sellBtn.onclick = () => cmdUnit('sell');
  storeBtn.onclick = () => cmdUnit('store');
  panel.append(cols[0].col, selBox, cols[1].col, logBox, help);

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '4') {
      client.seat = Number(k) as Seat;
      client.selected = null;
    } else if (k === 'd') client.send({ t: 'draw', seat: client.seat });
    else if (k === 'm') cmdUnit('merge');
    else if (k === 's') cmdUnit('sell');
    else if (k === 'b') cmdUnit('store');
    else if (k === 'escape') client.selected = null;
    else if (k === ' ') {
      client.paused = !client.paused;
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
      s.phase === 'prep' ? `준비 ${secs}s` : s.phase === 'lost' ? '<b class="bad">패배 — 성 함락</b>' : s.phase === 'won' ? '<b class="good">승리!</b>' : `남은 시간 ${secs}s`;
    const next = s.round < BALANCE.rounds.total ? `다음 웨이브: ${catSpan(s.nextCategory)}${isBossRound(s.round + 1) ? ' (보스)' : ''}` : '마지막 라운드';
    const cur = s.round > 0 ? `이번 웨이브: ${catSpan(s.waveCategory)} · ${BALANCE.factions[s.faction]}${isBossRound(s.round) ? ' (보스)' : ''}` : '';
    info.innerHTML = `<b>라운드 ${s.round}/${BALANCE.rounds.total}</b> · ${phase} · ${cur} · ${next} · 성 HP <b>${s.castleHp}</b>/${BALANCE.castle.hp} · 적 ${s.enemies.length} · seed ${client.seed}`;
    seatBtns.forEach((b, i) => b.classList.toggle('on', client.seat === i + 1));
    speedBtns.forEach((b, i) => b.classList.toggle('on', client.speed === [1, 2, 4][i]));
    autoBtns.forEach((b, i) => b.classList.toggle('on', client.auto[i]));
    pauseBtn.classList.toggle('on', client.paused);

    for (const team of [0, 1] as TeamId[]) {
      const C = cols[team];
      const T = s.teams[team];
      const active = client.team === team;
      C.col.classList.toggle('active', active);
      const bar = barracksOf(s, team).filter(Boolean).length;
      const field = s.units.filter((u) => u.team === team && u.cell >= 0).length;
      C.stats.innerHTML = `코인 <b class="coin">${T.coins}</b> · 처치 ${s.kills[team]} · 필드 ${field} · 병영 ${bar}/${BALANCE.team.barracksSlots}`;
      C.draw.textContent = `뽑기 (${BALANCE.draw.cost}코인) [D]`;
      C.draw.disabled = !active || T.coins < BALANCE.draw.cost || bar >= BALANCE.team.barracksSlots;
      C.ups.forEach((b, g) => {
        const cost = upgradeCost(s, team, g);
        b.innerHTML = `${GROUP_KO[g]} 강화<br>Lv${T.upgrades[g]} · ${cost}코인`;
        b.disabled = !active || T.coins < cost || T.upgrades[g] >= BALANCE.upgrades.maxLevel;
      });
    }

    const u = client.selected !== null ? s.units.find((x) => x.id === client.selected) : undefined;
    if (u) {
      const d = getDef(u.def);
      const n = mergeCandidates(s, u).length;
      const mine = u.team === client.team;
      const atk = Math.round(unitAttack(s, u, d));
      const cdSec = (cooldownTicks(d) / TPS).toFixed(2);
      selText.innerHTML =
        `<b class="tier-${d.tier}">${TIER_KO[d.tier]} ${d.name}</b> ${catSpan(d.category)} · ${u.team === 0 ? 'A' : 'B'}팀<br>` +
        `공격력 ${atk} · 사거리 ${unitRange(d)} · 공격 간격 ${cdSec}s${BALANCE.units.byCategory[d.category].melee ? ' · 근접' : ''}` +
        (d.trait ? `<br>특성 「${d.trait.name}」: ${TRAIT_KO[d.trait.kind](d.trait.value)}` : '');
      mergeBtn.textContent = `합성 ${Math.min(n, BALANCE.merge.count)}/${BALANCE.merge.count} (M)`;
      mergeBtn.disabled = !mine || n < BALANCE.merge.count;
      sellBtn.textContent = `판매 +${BALANCE.units.sellRefundByTier[d.tier]} (S)`;
      sellBtn.disabled = !mine;
      storeBtn.disabled = !mine || u.cell < 0;
      selRow.style.visibility = 'visible';
    } else {
      selText.innerHTML = '<span class="dim">유닛을 클릭해 선택하세요.<br>상성: 검 → 창 → 기병 → 궁 → 책략 → 검 (화살표 방향으로 +60%)</span>';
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

