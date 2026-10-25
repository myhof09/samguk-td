// Lobby screen (DOM): nickname, public room list (live, push-only), create a room with a
// title and optional password, join from the list or by 4-letter code, pick a seat, ready
// check, host starts. Also "혼자 연습" (solo, one browser controls all seats).

import { ROOM_ALPHABET } from '../net/link';
import { LobbyFeed } from '../net/lobbyfeed';
import { NET, SEAT_NAMES } from '../net/protocol';
import { Session } from '../net/session';
import { ChatPanel } from './chat';
import type { Client } from './client';

const ROOM_SERVER: string =
  (import.meta.env.VITE_ROOM_URL as string | undefined) ??
  (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'ws://127.0.0.1:8787' : 'wss://samguk-td-room.myhof09-deb.workers.dev');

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
  // per tab, survives reload (reconnect) but differs between tabs (testing 4 seats in one browser)
  let pid = store.get('samguk-pid', sessionStorage);
  if (!pid) {
    pid = Math.random().toString(36).slice(2) + Date.now().toString(36);
    store.set('samguk-pid', pid, sessionStorage);
  }
  return pid;
}

export function mountLobby(client: Client, onSolo: () => void): { session: () => Session | null; leave: () => void; chat: ChatPanel } {
  const root = document.getElementById('lobby')!;
  const chat = new ChatPanel(client);
  let session: Session | null = null;
  let error = '';
  let menuMounted = false;
  // public room list: one push-only socket while the menu is shown, closed when idle
  const feed = new LobbyFeed(ROOM_SERVER);
  let lastInput = Date.now();
  let idleStopped = false;
  feed.onChange = () => renderList();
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
  const openFeed = () => {
    idleStopped = false;
    lastInput = Date.now();
    feed.connect();
  };

  const show = (on: boolean) => {
    root.style.display = on ? 'flex' : 'none';
    document.body.classList.toggle('in-lobby', on);
  };

  function start(code?: string, pw?: string) {
    const nick = (root.querySelector<HTMLInputElement>('#nick')?.value || store.get('samguk-nick') || '').trim().slice(0, 12) || '무명';
    store.set('samguk-nick', nick);
    const title = code ? undefined : (root.querySelector<HTMLInputElement>('#title')?.value || '').trim().slice(0, 24) || `${nick}의 방`;
    const newPw = code ? pw : (root.querySelector<HTMLInputElement>('#pw')?.value || '').slice(0, 32) || undefined;
    error = '';
    session?.leave();
    feed.close(); // entering a room: the list socket is not needed any more
    menuMounted = false;
    session = new Session(
      client,
      { server: ROOM_SERVER, nick, pid: myPid(), code, title, pw: newPw },
      {
        askPassword: () => window.prompt('비밀번호를 입력하세요'),
        onChat: () => chat.render(),
        onLog: (text, cls) => {
          // e.g. the server refused to start today (duration budget): show it on the room screen
          if (cls === 'warn' && session && !session.link.started) {
            error = text;
            render();
          }
        },
        onLobby: render,
        onStart: () => {
          store.set('samguk-room', session!.link.code, sessionStorage);
          client.start();
          show(false);
        },
        onError: (_c, msg) => {
          error = msg;
          store.set('samguk-room', null, sessionStorage);
          session = null;
          client.net = null;
          openFeed();
          render();
        },
        onConnection: () => render(),
      },
    );
    store.set('samguk-room', code ?? null, sessionStorage);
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

  function joinListed(code: string, locked: boolean) {
    let pw: string | undefined;
    if (locked) {
      const answer = window.prompt('🔒 비밀번호를 입력하세요');
      if (answer === null) return;
      pw = answer;
    }
    start(code, pw);
  }

  function renderList() {
    const box = root.querySelector<HTMLDivElement>('#roomlist');
    const status = root.querySelector<HTMLSpanElement>('#feedstatus');
    if (!box || !status) return;
    const left = root.querySelector<HTMLSpanElement>('#gamesleft');
    if (left) left.textContent = feed.gamesLeft >= 0 ? `오늘 가능한 판 수: ${feed.gamesLeft}판 (매일 오전 9시 초기화)` : '';
    status.innerHTML = feed.open
      ? '<span class="good">● 실시간</span>'
      : idleStopped
        ? '갱신 멈춤 (5분 동안 조작 없음) <button id="refeed">다시 연결</button>'
        : '<button id="refeed">목록 연결</button>';
    const re = status.querySelector<HTMLButtonElement>('#refeed');
    if (re) re.onclick = openFeed;
    const rooms = feed.rooms;
    if (!rooms.length) {
      box.innerHTML = '<p class="dim">열린 방이 없습니다. 방을 만들어 보세요.</p>';
      return;
    }
    box.innerHTML = rooms
      .map((r) => {
        const full = r.players >= 4;
        const can = !r.playing && !full && feed.open;
        return `<div class="roomrow ${r.playing ? 'playing' : ''}">
          <span class="rtitle">${r.locked ? '🔒 ' : ''}${esc(r.title)}</span>
          <span class="rcode">${r.code}</span>
          <span class="rplayers">${r.players}/4</span>
          <span class="rstatus ${r.playing ? 'warn' : 'good'}">${r.playing ? '게임 중' : '대기 중'}</span>
          <button data-code="${r.code}" data-locked="${r.locked ? 1 : 0}" ${can ? '' : 'disabled'}>${r.locked ? '🔒 참가' : '참가'}</button>
        </div>`;
      })
      .join('');
    box.querySelectorAll<HTMLButtonElement>('button[data-code]').forEach((b) => {
      b.onclick = () => joinListed(b.dataset.code!, b.dataset.locked === '1');
    });
  }

  function render() {
    if (!session) {
      if (menuMounted) {
        root.querySelector('#lobbyerr')!.textContent = error;
        return renderList();
      }
      menuMounted = true;
      root.innerHTML = `
        <div class="card">
          <h1>삼국 랜덤 디펜스</h1>
          <p class="dim">4인 협동 · A팀(A1, A2) / B팀(B1, B2)</p>
          <label>닉네임 <input id="nick" maxlength="12" value="${esc(store.get('samguk-nick') || '')}" placeholder="닉네임"></label>
          <div class="listhead"><b>방 목록</b><span id="feedstatus"></span></div>
          <div id="roomlist" class="roomlist"></div>
          <div class="row"><input id="code" maxlength="4" placeholder="방 코드 (4글자)"><button id="join">코드로 참가</button></div>
          <div class="create">
            <div class="row"><input id="title" maxlength="24" placeholder="방 제목 (기본: 닉네임의 방)"><input id="pw" type="password" maxlength="32" placeholder="비밀번호 (선택)" autocomplete="new-password"></div>
            <button id="create" class="big">방 만들기</button>
          </div>
          <button id="solo">혼자 연습 (한 화면에서 4좌석)</button>
          <span class="dim small" id="gamesleft"></span>
          <p class="bad" id="lobbyerr">${esc(error)}</p>
        </div>`;
      root.querySelector<HTMLButtonElement>('#create')!.onclick = () => start();
      const codeIn = root.querySelector<HTMLInputElement>('#code')!;
      codeIn.oninput = () => (codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z]/g, ''));
      root.querySelector<HTMLButtonElement>('#join')!.onclick = () => {
        const code = codeIn.value.toUpperCase();
        if (code.length !== 4 || [...code].some((ch) => !ROOM_ALPHABET.includes(ch))) {
          error = '방 코드는 영문 4글자';
          return render();
        }
        start(code);
      };
      root.querySelector<HTMLButtonElement>('#solo')!.onclick = () => {
        feed.close();
        show(false);
        onSolo();
      };
      renderList();
      return;
    }
    const link = session.link;
    const me = link.me;
    const seats = [1, 2, 3, 4]
      .map((seat) => {
        const p = link.players.find((x) => x.seat === seat);
        const mine = p?.pid === link.pid;
        return `<button class="seatcard team${seat <= 2 ? 'A' : 'B'} ${mine ? 'mine' : ''}" data-seat="${seat}" ${p && !mine ? 'disabled' : ''}>
          <b>${SEAT_NAMES[seat]}</b><span>${p ? p.nick : '빈 자리'}</span><em>${p ? (p.ready ? '준비 완료' : '대기') : ''}</em></button>`;
      })
      .join('');
    const waiting = link.players.filter((p) => !p.seat).map((p) => p.nick);
    const allReady = link.players.length > 0 && link.players.every((p) => p.seat > 0 && p.ready);
    root.innerHTML = `
      <div class="card">
        <h1>방 코드 <span class="code">${link.code}</span></h1>
        <p class="dim">${link.open ? '친구에게 방 코드를 알려 주세요.' : '서버에 연결 중…'}</p>
        <div class="seats">${seats}</div>
        ${waiting.length ? `<p class="dim">자리 선택 중: ${waiting.join(', ')}</p>` : ''}
        <div class="row">
          <button id="ready" ${me?.seat ? '' : 'disabled'} class="${me?.ready ? 'on' : ''}">${me?.ready ? '준비 취소' : '준비'}</button>
          ${link.isHost ? `<button id="startgame" class="big" ${allReady ? '' : 'disabled'}>시작 (방장)</button>` : '<span class="dim">방장이 시작합니다</span>'}
          <button id="leave">나가기</button>
        </div>
        <p class="dim">빈 자리가 있어도 시작할 수 있습니다 (같은 팀이 함께 조작).</p>
        <div id="roomchat"></div>
        <p class="bad">${error}</p>
      </div>`;
    root.querySelectorAll<HTMLButtonElement>('.seatcard').forEach((b) => {
      b.onclick = () => link.send({ t: 'seat', seat: me?.seat === Number(b.dataset.seat) ? 0 : Number(b.dataset.seat) });
    });
    root.querySelector<HTMLButtonElement>('#ready')!.onclick = () => link.send({ t: 'ready', on: !me?.ready });
    const sb = root.querySelector<HTMLButtonElement>('#startgame');
    if (sb) sb.onclick = () => link.send({ t: 'start' });
    root.querySelector<HTMLButtonElement>('#leave')!.onclick = leave;
    chat.mount(root.querySelector<HTMLDivElement>('#roomchat')!);
  }

  // reload during a game: rejoin the same room with the same pid
  const again = store.get('samguk-room', sessionStorage);
  show(true);
  if (again) start(again);
  else {
    openFeed();
    render();
  }
  return { session: () => session, leave, chat };
}

