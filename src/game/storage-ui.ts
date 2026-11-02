// 공동 창고 (4-player map only): the storage panel on the right of the HUD — the gold in it, what I may take (the
// other players' gold, at most BALANCE.coop4.takePerRound a round), deposit / take buttons, the last log lines and the
// whole log. Everything comes from the game state (sim commands, lockstep): no extra requests. Spectators see it all.

import { BALANCE } from '../../config/balance';
import { storageTakeable, type SimState } from '../sim';
import type { Client } from './client';
import { TEAM_NAME, teamCls } from './teams';
import { t, tt } from '../i18n';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A player's name for the log: the seated nick in a room, else 나 (my team) / 봇. */
function nameOf(client: Client, team: number): string {
  const p = client.net?.players.find((x) => x.seat === team + 1);
  if (p) return p.nick;
  if (client.net) return '';
  return team === client.team ? t('나') : t('봇');
}

/** "12R 홍군 동휘 넣음 +10" / "13R 청군 철수 가져감 −5". */
export function storageLine(client: Client, e: { r: number; t: number; n: number }): string {
  const who = nameOf(client, e.t);
  return `<span class="slr">${e.r ? `${e.r}R` : t("준비")}</span> <b class="${teamCls(e.t)}">${TEAM_NAME[e.t]}</b>${who ? ` ${esc(who)}` : ''} ${
    e.n > 0 ? tt`넣음 <b class="sin">+${e.n}</b>` : tt`가져감 <b class="sout">−${-e.n}</b>`
  }`;
}

export function mountStorage(client: Client, hud: HTMLElement) {
  const box = document.createElement('div');
  box.className = 'storebox wood';
  hud.append(box);
  let key = '';
  const send = (t: 'deposit' | 'withdraw', amount: number) => {
    if (amount >= 1) client.send({ t, seat: client.seat, amount });
  };
  box.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    const s = client.sim;
    const mine = s.teams[client.team]?.coins ?? 0;
    if (b.dataset.put) send('deposit', b.dataset.put === 'all' ? mine : Math.min(mine, Number(b.dataset.put)));
    else if (b.dataset.take) send('withdraw', Math.min(storageTakeable(s, client.team), Number(b.dataset.take)));
    else if (b.dataset.log) showLog(client, s);
  });
  const render = () => {
    const s = client.sim;
    const st = s.storage;
    box.style.display = st ? '' : 'none'; // 4-player games only
    if (!st) return;
    const total = st.held.reduce((a, v) => a + v, 0);
    const watching = !!client.net && client.spectating;
    const takeable = storageTakeable(s, client.team);
    const taken = st.round === s.round ? st.taken[client.team] : 0;
    const mine = s.teams[client.team]?.coins ?? 0;
    const lines = st.log.slice(-6).reverse();
    const html = tt`<div class="sthead"><b>공동 창고</b> <span class="sttotal">${total}원</span></div>
      ${
        watching
          ? ''
          : tt`<div class="strow"><i>가져갈 수 있음</i> <b>${takeable}원</b> <small>이번 라운드 ${taken}/${BALANCE.coop4.takePerRound}</small></div>
      <div class="stbtns"><span>넣기</span>${[1, 5, 10].map((n) => `<button class="wbtn sm" data-put="${n}" ${mine < n ? 'disabled' : ''}>+${n}</button>`).join('')}<button class="wbtn sm" data-put="all" ${mine < 1 ? 'disabled' : ''}>전부</button></div>
      <div class="stbtns"><span>가져가기</span>${[1, 5, 10].map((n) => `<button class="wbtn sm" data-take="${n}" ${takeable < 1 ? 'disabled' : ''}>+${n}</button>`).join('')}</div>`
      }
      <div class="stlog">${lines.length ? lines.map((e) => `<div>${storageLine(client, e)}</div>`).join('') : t('<div class="dim">아직 기록이 없어요</div>')}</div>
      <button class="wbtn stall" data-log="1">전체 기록</button>`;
    if (html === key) return;
    key = html;
    box.innerHTML = html;
  };
  setInterval(render, 250);
  render();
}

/** The whole log of the game (newest first) and each player's totals. */
function showLog(client: Client, s: SimState) {
  const st = s.storage;
  if (!st) return;
  const m = document.createElement('div');
  m.className = 'modal creditsmodal storelogmodal';
  m.innerHTML = tt`<div class="win hanji"><div class="winhead wood"><b>공동 창고 기록</b><button class="icon wx">✕</button></div>
    <div class="winbody">
      <p>${s.teams.map((_, t) => tt`<b class="${teamCls(t)}">${TEAM_NAME[t]}</b> 넣음 ${st.put[t]} · 가져감 ${st.took[t]}`).join('<br>')}</p>
      <div class="stfull">${st.log.length ? [...st.log].reverse().map((e) => `<div>${storageLine(client, e)}</div>`).join('') : t('<p class="dim">아직 기록이 없어요</p>')}</div>
    </div></div>`;
  const close = () => m.remove();
  m.addEventListener('click', (e) => {
    if (e.target === m || (e.target as HTMLElement).closest('.wx')) close();
  });
  document.body.append(m);
}
