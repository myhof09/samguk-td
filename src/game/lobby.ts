// Lobby screen (DOM): nickname, create/join a room by 4-letter code, pick a seat,
// ready check, host starts. Also "혼자 연습" (solo, one browser controls all seats).

import { ROOM_ALPHABET } from '../net/link';
import { SEAT_NAMES } from '../net/protocol';
import { Session } from '../net/session';
import type { Client } from './client';

const ROOM_SERVER: string =
  (import.meta.env.VITE_ROOM_URL as string | undefined) ??
  (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'ws://127.0.0.1:8787' : 'wss://samguk-td-room.myhof09-deb.workers.dev');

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

export function mountLobby(client: Client, onSolo: () => void): { session: () => Session | null; leave: () => void } {
  const root = document.getElementById('lobby')!;
  let session: Session | null = null;
  let error = '';

  const show = (on: boolean) => {
    root.style.display = on ? 'flex' : 'none';
    document.body.classList.toggle('in-lobby', on);
  };

  function start(code?: string) {
    const nick = (root.querySelector<HTMLInputElement>('#nick')?.value || '').trim().slice(0, 12) || '무명';
    store.set('samguk-nick', nick);
    error = '';
    session?.leave();
    session = new Session(
      client,
      { server: ROOM_SERVER, nick, pid: myPid(), code },
      {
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
    render();
  }

  function render() {
    if (!session) {
      root.innerHTML = `
        <div class="card">
          <h1>삼국 랜덤 디펜스</h1>
          <p class="dim">4인 협동 · A팀(A1, A2) / B팀(B1, B2)</p>
          <label>닉네임 <input id="nick" maxlength="12" value="${(store.get('samguk-nick') || '').replace(/"/g, '')}" placeholder="닉네임"></label>
          <button id="create" class="big">방 만들기</button>
          <div class="row"><input id="code" maxlength="4" placeholder="방 코드 (4글자)"><button id="join">참가</button></div>
          <button id="solo">혼자 연습 (한 화면에서 4좌석)</button>
          <p class="bad">${error}</p>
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
        show(false);
        onSolo();
      };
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
        <p class="bad">${error}</p>
      </div>`;
    root.querySelectorAll<HTMLButtonElement>('.seatcard').forEach((b) => {
      b.onclick = () => link.send({ t: 'seat', seat: me?.seat === Number(b.dataset.seat) ? 0 : Number(b.dataset.seat) });
    });
    root.querySelector<HTMLButtonElement>('#ready')!.onclick = () => link.send({ t: 'ready', on: !me?.ready });
    const sb = root.querySelector<HTMLButtonElement>('#startgame');
    if (sb) sb.onclick = () => link.send({ t: 'start' });
    root.querySelector<HTMLButtonElement>('#leave')!.onclick = leave;
  }

  // reload during a game: rejoin the same room with the same pid
  const again = store.get('samguk-room', sessionStorage);
  show(true);
  if (again) start(again);
  else render();
  return { session: () => session, leave };
}

