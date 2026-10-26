// Start screen and room screen (DOM). Single room: the start screen shows its live status
// (waiting with free seats / playing, spectators, queue; push-only). "입장" joins it: before a
// game you pick a seat (or wait); during a game you spectate. Room screen: seats, ready, host
// starts, seat offers for the queue after a game. Also "혼자 연습" (solo, one browser, 4 seats).

import { showCredits } from './credits';
import { LobbyFeed } from '../net/lobbyfeed';
import { NET, SEAT_NAMES } from '../net/protocol';
import { Session } from '../net/session';
import { ChatPanel } from './chat';
import type { Client } from './client';

const ROOM_SERVER: string =
  (import.meta.env.VITE_ROOM_URL as string | undefined) ??
  (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'ws://127.0.0.1:8787' : 'wss://samguk-td-room.samguk-td.workers.dev');

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

const store = {
  get(k: string, s: Storage = localStorage) {
    try {
      return s.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string | null, s: Storage = localStorage) {
    try {
      if (v === null) s.removeItem(k);
      else s.setItem(k, v);
    } catch {
      /* storage blocked */
    }
  },
};

function myPid(): string {
  // per tab, survives reload (reconnect) but differs between tabs (testing several people in one browser)
  let pid = store.get('samguk-pid', sessionStorage);
  if (!pid) {
    pid = Math.random().toString(36).slice(2) + Date.now().toString(36);
    store.set('samguk-pid', pid, sessionStorage);
  }
  return pid;
}

export function mountLobby(client: Client, onSolo: () => void): { session: () => Session | null; leave: () => void; chat: ChatPanel; showRoom: () => void } {
  const root = document.getElementById('lobby')!;
  const chat = new ChatPanel(client);
  let session: Session | null = null;
  let error = '';
  let note = ''; // e.g. the last game's result on the room screen
  let outdated = false; // the room runs a newer build: reload
  let menuMounted = false;
  // room status: one push-only socket while the start screen is shown, closed when idle
  const feed = new LobbyFeed(ROOM_SERVER);
  let lastInput = Date.now();
  let idleStopped = false;
  feed.onChange = () => renderStatus();
  const touch = () => {
    lastInput = Date.now();
  };
  root.addEventListener('pointerdown', touch);
  root.addEventListener('keydown', touch);
  setInterval(() => {
    if (!session && feed.open && Date.now() - lastInput > NET.lobbyIdleMs) {
      idleStopped = true;
      feed.close();
    }
  }, 10_000);
  // countdown of a pending seat offer (local timer only, nothing is sent)
  setInterval(() => {
    if (session && !client.netStarted && (session.link.myQueue?.offerUntil || session.link.autoStartAt)) render();
  }, 1000);
  const openFeed = () => {
    idleStopped = false;
    lastInput = Date.now();
    feed.connect();
  };

  const show = (on: boolean) => {
    root.style.display = on ? 'flex' : 'none';
    document.body.classList.toggle('in-lobby', on);
  };

  function enter() {
    const nick = (root.querySelector<HTMLInputElement>('#nick')?.value || store.get('samguk-nick') || '').trim().slice(0, 12) || '무명';
    store.set('samguk-nick', nick);
    error = '';
    note = '';
    session?.leave();
    feed.close(); // in the room: the status socket is not needed any more
    menuMounted = false;
    session = new Session(
      client,
      { server: ROOM_SERVER, nick, pid: myPid() },
      {
        onChat: () => chat.render(),
        onLog: (text, cls) => {
          if (cls === 'warn' && session && !client.netStarted) {
            error = text;
            render();
          }
        },
        onLobby: render,
        onStart: () => {
          note = '';
          client.start();
          show(false);
        },
        onEnded: (won, round, reason) => {
          const why: Record<string, string> = { abandoned: '플레이어가 모두 나가 종료', surrender: `항복 (라운드 ${round})`, timeout: '70분 초과로 종료', stuck: '서버 문제로 종료' };
          note = `지난 판: ${reason ? why[reason] : won ? '승리!' : `패배 (라운드 ${round})`}`;
          show(true);
          render();
        },
        onError: (code, msg) => {
          error = msg;
          outdated = code === 'version';
          store.set('samguk-room', null, sessionStorage);
          session = null;
          client.net = null;
          openFeed();
          render();
        },
        onConnection: () => render(),
      },
    );
    store.set('samguk-room', '1', sessionStorage);
    render();
  }

  function leave() {
    session?.leave();
    session = null;
    client.net = null;
    client.netStarted = false;
    store.set('samguk-room', null, sessionStorage);
    show(true);
    openFeed();
    render();
  }

  function renderStatus() {
    const box = root.querySelector<HTMLDivElement>('#roomstatus');
    const status = root.querySelector<HTMLSpanElement>('#feedstatus');
    const btn = root.querySelector<HTMLButtonElement>('#enter');
    if (!box || !status || !btn) return;
    status.innerHTML = feed.open
      ? '<span class="good">● 실시간</span>'
      : idleStopped
        ? '갱신 멈춤 (5분 동안 조작 없음) <button id="refeed">다시 연결</button>'
        : '<button id="refeed">상태 보기</button>';
    const re = status.querySelector<HTMLButtonElement>('#refeed');
    if (re) re.onclick = openFeed;
    const r = feed.room;
    if (!r) {
      box.innerHTML = '<p class="dim">방 상태를 불러오는 중…</p>';
      btn.textContent = '입장';
      return;
    }
    const specFull = r.spectators >= NET.maxSpectators;
    box.innerHTML = `
      <div class="roomrow ${r.playing ? 'playing' : ''}">
        <span class="rtitle">삼국 대전 방</span>
        <span class="rstatus ${r.playing ? 'warn' : 'good'}">${r.playing ? '게임 중' : '대기 중'}</span>
        <span class="rplayers">플레이어 ${r.seated}/${NET.seats}</span>
        <span class="rplayers">관전 ${r.spectators}/${NET.maxSpectators}</span>
        ${r.queue ? `<span class="rplayers">다음 판 대기 ${r.queue}명</span>` : ''}
      </div>`;
    btn.textContent = r.playing ? '관전하기' : r.freeSeats > 0 ? `참가하기 (빈 자리 ${r.freeSeats})` : '입장 (관전 / 다음 판 대기)';
    btn.disabled = specFull && (r.playing || r.freeSeats === 0);
  }

  function render() {
    if (!session) {
      if (menuMounted) {
        root.querySelector('#lobbyerr')!.textContent = error;
        root.querySelector<HTMLDivElement>('#reloadbox')!.style.display = outdated ? '' : 'none';
        return renderStatus();
      }
      menuMounted = true;
      root.innerHTML = `
        <div class="card">
          <h1>삼국 랜덤 디펜스</h1>
          <p class="dim">4인 협동 · A팀(A1, A2) / B팀(B1, B2) · 방은 하나, 관전 최대 ${NET.maxSpectators}명</p>
          <label>닉네임 <input id="nick" maxlength="12" value="${esc(store.get('samguk-nick') || '')}" placeholder="닉네임"></label>
          <div class="listhead"><b>방 상태</b><span id="feedstatus"></span></div>
          <div id="roomstatus" class="roomlist"></div>
          <button id="enter" class="big">입장</button>
          <button id="solo">혼자 연습 (한 화면에서 4좌석)</button>
          <button id="credits" class="linkbtn">크레딧</button>
          <p class="bad" id="lobbyerr">${esc(error)}</p>
          <div id="reloadbox" style="display:none"><button id="reload" class="big">새로고침</button></div>
        </div>`;
      root.querySelector<HTMLButtonElement>('#reload')!.onclick = () => location.reload();
      root.querySelector<HTMLButtonElement>('#enter')!.onclick = enter;
      root.querySelector<HTMLButtonElement>('#credits')!.onclick = showCredits;
      root.querySelector<HTMLButtonElement>('#solo')!.onclick = () => {
        feed.close();
        show(false);
        onSolo();
      };
      renderStatus();
      return;
    }
    const link = session.link;
    if (client.netStarted) return; // in game: the side panel shows the room
    const me = link.me;
    const now = Date.now();
    const offerLeft = link.myQueue?.offerUntil ? Math.max(0, Math.ceil((link.myQueue.offerUntil - now) / 1000)) : 0;
    const offers = link.queue.filter((q) => q.offerUntil > now).length;
    const free = NET.seats - link.players.filter((p) => p.seat > 0).length - offers;
    const seats = [1, 2, 3, 4]
      .map((seat) => {
        const p = link.players.find((x) => x.seat === seat);
        const mine = p?.pid === link.pid;
        const can = mine || (!p && (free > 0 || offerLeft > 0));
        return `<button class="seatcard team${seat <= 2 ? 'A' : 'B'} ${mine ? 'mine' : ''}" data-seat="${seat}" ${can ? '' : 'disabled'}>
          <b>${SEAT_NAMES[seat]}</b><span>${p ? esc(p.nick) : '빈 자리'}</span><em>${p ? (p.ready ? '준비 완료' : '대기') : ''}</em></button>`;
      })
      .join('');
    const waiting = link.players.filter((p) => !p.seat);
    const seated = link.players.filter((p) => p.seat > 0);
    const readyN = seated.filter((p) => p.ready).length;
    const autoLeft = link.autoStartAt ? Math.max(0, Math.ceil((link.autoStartAt - now) / 1000)) : 0;
    const queueHtml = link.queue.length
      ? `<p class="dim">다음 판 대기열: ${link.queue.map((q, i) => `${i + 1}. ${esc(q.nick)}${q.offerUntil > now ? ' (자리 제안 중)' : ''}`).join(' · ')}</p>`
      : '';
    root.innerHTML = `
      <div class="card">
        <h1>삼국 대전 방</h1>
        <p class="dim">${link.open ? `관전·대기 ${link.spectators}/${NET.maxSpectators}명` : '서버에 연결 중…'}</p>
        ${note ? `<p class="good">${esc(note)}</p>` : ''}
        ${
          offerLeft
            ? `<div class="offer"><b>자리가 났어요!</b> ${offerLeft}초 안에 수락하세요 <button id="accept" class="big">수락</button> <button id="decline">거절</button></div>`
            : ''
        }
        <div class="seats">${seats}</div>
        ${waiting.length ? `<p class="dim">자리 없음: ${waiting.map((p) => esc(p.nick)).join(', ')}</p>` : ''}
        ${queueHtml}
        <div class="row">
          <button id="ready" ${me?.seat ? '' : 'disabled'} class="${me?.ready ? 'on' : ''}">${me?.ready ? '준비 취소' : '준비'}</button>
          <span class="dim">준비 ${readyN}/${seated.length}${autoLeft ? ` · <b class="good">${autoLeft}초 후 자동 시작</b>` : ''}</span>
          ${!me?.seat ? `<button id="queue" class="${link.myQueue ? 'on' : ''}">${link.myQueue ? '대기열 나가기' : '다음 판 참가'}</button>` : ''}
          <button id="leave">나가기</button>
        </div>
        <p class="dim">시작 규칙: 2명 이상 앉아 모두 준비하면 바로 시작 · 4자리가 다 차면 10초 후 자동 시작. 자리 없이 기다리면 관전합니다.<br>
        게임 중: 3라운드 동안 아무 명령도 없으면 경고 후 자리가 비워져요 · 항복은 접속한 플레이어 과반수 찬성.</p>
        <div id="roomchat"></div>
        <p class="bad">${esc(error)}</p>
      </div>`;
    root.querySelectorAll<HTMLButtonElement>('.seatcard').forEach((b) => {
      b.onclick = () => link.send({ t: 'seat', seat: me?.seat === Number(b.dataset.seat) ? 0 : Number(b.dataset.seat) });
    });
    root.querySelector<HTMLButtonElement>('#ready')!.onclick = () => link.send({ t: 'ready', on: !me?.ready });
    const qb = root.querySelector<HTMLButtonElement>('#queue');
    if (qb) qb.onclick = () => link.send({ t: 'queue', on: !link.myQueue });
    const ab = root.querySelector<HTMLButtonElement>('#accept');
    if (ab) ab.onclick = () => link.send({ t: 'accept', on: true });
    const db = root.querySelector<HTMLButtonElement>('#decline');
    if (db) db.onclick = () => link.send({ t: 'accept', on: false });
    root.querySelector<HTMLButtonElement>('#leave')!.onclick = leave;
    chat.mount(root.querySelector<HTMLDivElement>('#roomchat')!);
  }

  // reload during a game: rejoin with the same pid (seat held for NET.seatHoldMs)
  const again = store.get('samguk-room', sessionStorage);
  show(true);
  if (again) enter();
  else {
    openFeed();
    render();
  }
  return {
    session: () => session,
    leave,
    chat,
    showRoom: () => {
      show(true);
      render();
    },
  };
}
