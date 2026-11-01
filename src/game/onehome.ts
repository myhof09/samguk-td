// The onestore edition's home (phone first, landscape). Main menu: 게임하기, 내 기록, 랭킹, 대문으로, 옵션.
// 게임하기: 2인 협동 / 2인 경쟁 (quick match), 4인 협동 (the live room list), 혼자 하기, 친구와 하기 (a room
// number), 방 만들기 (2인 협동 / 2인 경쟁 / 4인 협동 -> the room list, where the new room is joined).
// While searching: the waiting time (local clock) and how many are searching (pushed by the server on change);
// after ~25 s without a match: 혼자 시작할까요? - started alone, a match can still be offered until round 1.

import { MATCH, type MatchKind } from '../net/match';
import { diffChips, isEasyPref, setEasyPref } from './difficulty';
import { MatchClient, myRating } from '../net/matchclient';
import { LobbyFeed } from '../net/lobbyfeed';
import { MODE_NAME, NET, SEAT_NAMES, type RoomInfo, type RoomMode } from '../net/protocol';
import { t, td, tt } from '../i18n';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
/** The user's matching icons (art/ref/gpt-ui2/매칭아이콘.png -> public-one/home). */
const ico = (name: string, cls = 'ohico') => `<img class="${cls}" src="/home/${name}.png" alt="">`;

export interface OneHomeApi {
  server: string;
  nick: () => string;
  setNick: (n: string) => void;
  pid: () => string;
  /** Enter a room; `seat` given = a match: sit there, get ready and start by yourselves. `sit` = take seat 1 (a room I made). */
  enter: (room: number, match?: { seat: number; opp: { nick: string; rating: number }; kind: MatchKind; mates?: { nick: string; rating: number }[] }, sit?: boolean) => void;
  /** Make a room; `enterAfter` false = stay on the room list (the room is joined from there). */
  createRoom: (mode: RoomMode, enterAfter?: boolean) => Promise<number | string>; // the room number, or why not
  /** Play alone now (coop: the 2-player map alone; vs: against the bot; 'one': 1인, my field only, recorded). */
  solo: (kind: MatchKind | 'free' | 'one') => void;
  soloRound: () => number; // the alone game's round (0 = before round 1), -1 = not playing alone
  stopSolo: () => void;
  /** Hold the alone game's round 1 until ms from now (0 = let it start now). */
  holdSolo: (ms: number) => void;
  records: () => void;
  ranking: () => void;
  title: () => void;
  settings: () => void;
  error: () => string;
}

export function renderOneHome(root: HTMLElement, api: OneHomeApi) {
  root.classList.add('onehome-root');
  let mc: MatchClient | null = null;
  let searching = 0; // players searching (server)
  let tick: ReturnType<typeof setInterval> | null = null;
  let page: 'home' | 'play' | 'make' | 'rooms' | 'friend' = 'home';
  let feed: LobbyFeed | null = null;
  let roomFilter: 4 | null = null;
  let roomNote = '';
  let madeRoom = 0;
  let creating = false;

  const stopSearch = () => {
    mc?.cancel();
    mc = null;
    if (tick) clearInterval(tick);
    tick = null;
  };
  const stopRooms = () => {
    feed?.close();
    feed = null;
  };
  const stopAll = () => {
    stopSearch();
    stopRooms();
  };

  const home = () => {
    page = 'home';
    stopAll();
    root.innerHTML = tt`
      <div class="onehome">
        <header class="ohhead"><h1>삼국지 <small>랜덤타워디펜스</small></h1>
          <label class="ohnick">닉네임 <input id="ohnick" maxlength="12" value="${esc(api.nick())}" placeholder="닉네임"></label></header>
        <nav class="ohmenu">
          <button class="ohmenu-btn primary" id="ohplay">${ico('vs')}<b>게임하기</b><span>2인·4인 협동 · 경쟁 · 혼자</span></button>
          <button class="ohmenu-btn" id="ohrec">${ico('record')}<b>내 기록</b></button>
          <button class="ohmenu-btn" id="ohhof">${ico('friend')}<b>랭킹</b></button>
          <button class="ohmenu-btn" id="ohtitle">${ico('quick')}<b>대문으로</b></button>
          <button class="ohmenu-btn" id="ohset">${ico('solo')}<b>옵션</b></button>
        </nav>
        <p class="bad" id="oherr" role="alert">${esc(api.error())}</p>
      </div>`;
    const nickIn = root.querySelector<HTMLInputElement>('#ohnick')!;
    nickIn.onchange = () => api.setNick(nickIn.value.trim().slice(0, 12));
    root.querySelector<HTMLButtonElement>('#ohplay')!.onclick = play;
    root.querySelector<HTMLButtonElement>('#ohrec')!.onclick = api.records;
    root.querySelector<HTMLButtonElement>('#ohhof')!.onclick = api.ranking;
    root.querySelector<HTMLButtonElement>('#ohtitle')!.onclick = api.title;
    root.querySelector<HTMLButtonElement>('#ohset')!.onclick = api.settings;
  };

  const play = () => {
    page = 'play';
    stopAll();
    root.innerHTML = tt`
      <div class="onehome">
        <header class="ohhead"><h1><button class="ohback" id="ohback" aria-label="뒤로">←</button> 게임하기</h1>${diffChips(isEasyPref(), 'diffchips ohdiff')}</header>
        <div class="ohmodes">
          <button class="ohmode" id="ohquick">${ico('quick')}<b>2인 협동</b><span>자동으로 짝지어요</span></button>
          <button class="ohmode" id="ohvs">${ico('vs')}<b>2인 경쟁</b><span>1:1 · 점수 ${myRating()}</span></button>
          <button class="ohmode" id="oh4">${ico('friend')}<b>4인 협동</b><span>4명이 모이면 시작</span></button>
          <button class="ohmode" id="ohone">${ico('solo')}<b>1인 플레이</b><span>내 필드만 · 기록 · 랭킹</span></button>
          <button class="ohmode" id="ohsolo">${ico('solo')}<b>혼자 연습</b><span>기록에 남지 않아요</span></button>
          <button class="ohmode" id="ohfriend">${ico('quick')}<b>친구와 하기</b><span>방 번호로 참가</span></button>
          <button class="ohmode" id="ohmake" style="grid-column: 1 / -1"><span class="ohplus">+</span><b>방 만들기</b><span>모든 모드</span></button>
        </div>
        <p class="bad" id="oherr" role="alert">${esc(api.error())}</p>
      </div>`;
    root.querySelector<HTMLButtonElement>('#ohback')!.onclick = home;
    root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((b) => {
      b.onclick = () => {
        setEasyPref(b.dataset.diff === 'easy');
        root.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((x) => x.classList.toggle('on', x === b));
      };
    });
    root.querySelector<HTMLButtonElement>('#ohquick')!.onclick = () => search('coop');
    root.querySelector<HTMLButtonElement>('#ohvs')!.onclick = () => search('vs');
    root.querySelector<HTMLButtonElement>('#oh4')!.onclick = () => search('coop4');
    root.querySelector<HTMLButtonElement>('#ohone')!.onclick = () => api.solo('one');
    root.querySelector<HTMLButtonElement>('#ohsolo')!.onclick = () => api.solo('free');
    root.querySelector<HTMLButtonElement>('#ohfriend')!.onclick = friend;
    root.querySelector<HTMLButtonElement>('#ohmake')!.onclick = make;
  };

  /** 방 만들기: pick a mode; the room opens and the live list shows it (join from there). */
  const make = () => {
    page = 'make';
    stopAll();
    root.innerHTML = tt`
      <div class="onehome">
        <header class="ohhead"><h1><button class="ohback" id="ohback" aria-label="뒤로">←</button> 방 만들기</h1></header>
        <p class="ohnote">어떤 게임방을 만들까요? 만든 뒤 아래 목록에서 입장할 수 있어요.</p>
        <div class="ohmodes three">
          <button class="ohmode" data-mode="2">${ico('quick')}<b>2인 협동</b><span>둘이 함께</span></button>
          <button class="ohmode" data-mode="vs">${ico('vs')}<b>2인 경쟁</b><span>1:1 대결</span></button>
          <button class="ohmode" data-mode="4">${ico('friend')}<b>4인 협동</b><span>넷이 함께</span></button>
        </div>
        <p class="bad" id="oherr" role="alert"></p>
      </div>`;
    root.querySelector<HTMLButtonElement>('#ohback')!.onclick = play;
    const err = root.querySelector<HTMLParagraphElement>('#oherr')!;
    root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
      b.onclick = async () => {
        if (creating) return;
        creating = true;
        const all = [...root.querySelectorAll<HTMLButtonElement>('[data-mode]')];
        all.forEach((x) => (x.disabled = true));
        const r = await api.createRoom(b.dataset.mode === 'vs' ? 'vs' : (Number(b.dataset.mode) as RoomMode), false);
        creating = false;
        all.forEach((x) => (x.disabled = false));
        if (typeof r === 'string') return void (err.textContent = r);
        madeRoom = r;
        roomNote = tt`방 ${r}을 만들었어요. 아래 목록에서 입장하세요.`;
        rooms();
      };
    });
  };

  /** The live room list (the same push feed as the web start screen). 4인 협동 = only 4-player rooms. */
  const rooms = (filter: 4 | null = null) => {
    page = 'rooms';
    roomFilter = filter;
    stopAll();
    root.innerHTML = tt`
      <div class="onehome">
        <header class="ohhead"><h1><button class="ohback" id="ohback" aria-label="뒤로">←</button> 게임방${filter === 4 ? t(' · 4인 협동') : ''}</h1>
          <button class="ohsmall" id="ohrefresh">새로고침</button></header>
        <p class="ohnote" id="ohrnote">${esc(roomNote)}</p>
        <div class="ohrooms" id="ohrooms"><p class="dim">방 목록을 불러오는 중…</p></div>
        <div class="ohdock"><button id="ohmake2">방 만들기</button><button id="ohhome">처음으로</button></div>
      </div>`;
    roomNote = '';
    root.querySelector<HTMLButtonElement>('#ohback')!.onclick = play;
    root.querySelector<HTMLButtonElement>('#ohhome')!.onclick = home;
    root.querySelector<HTMLButtonElement>('#ohmake2')!.onclick = make;
    root.querySelector<HTMLButtonElement>('#ohrefresh')!.onclick = () => {
      stopRooms();
      feed = new LobbyFeed(api.server);
      feed.onChange = drawRooms;
      feed.connect();
      drawRooms();
    };
    feed = new LobbyFeed(api.server);
    feed.onChange = drawRooms;
    feed.connect();
    drawRooms();
  };

  const drawRooms = () => {
    const box = root.querySelector<HTMLDivElement>('#ohrooms');
    if (!box || !feed) return;
    if (feed.maint) {
      box.innerHTML = tt`<div class="ohmaint" role="status"><b>서버 패치 중</b><p>${esc(feed.maint)}</p></div>`;
      return;
    }
    const all = roomFilter === 4 ? feed.rooms.filter((r) => r.mode === 4) : feed.rooms;
    if (!feed.open && !all.length) {
      box.innerHTML = t('<p class="dim">방 목록을 불러오는 중…</p>');
      return;
    }
    if (!all.length) {
      box.innerHTML = tt`<p class="dim">${roomFilter === 4 ? t('4인 협동 방이 없어요.') : t('열린 방이 없어요.')} 방 만들기로 새 방을 열어 보세요.</p>`;
      return;
    }
    box.innerHTML = all.map(roomCard).join('');
    box.querySelectorAll<HTMLButtonElement>('.ohjoin').forEach((b) => {
      b.onclick = () => {
        const n = Number(b.dataset.room);
        stopRooms();
        api.enter(n, undefined, n === madeRoom);
      };
    });
  };

  const roomCard = (r: RoomInfo) => {
    const n = r.mode === 4 ? NET.seats4 : NET.seats;
    const label = r.playing ? (r.freeSeats > 0 && r.mode !== 'vs' ? tt`입장 (빈 자리 ${r.freeSeats})` : t('관전하기')) : r.freeSeats > 0 ? t('입장') : t('입장 (관전)');
    const names = Array.from({ length: n }, (_, k) => {
      const nm = r.names?.[k];
      return `<span class="${k % 2 ? 'blue' : 'red'}">${td(SEAT_NAMES[k + 1])} ${nm ? esc(nm) : t('<i>빈 자리</i>')}</span>`;
    }).join(' · ');
    return tt`<div class="ohroom ${r.playing ? 'playing' : ''}">
      <div class="ohrhead"><b>방 ${r.room}</b><span class="ohrmode ${r.mode === 'vs' ? 'vs' : ''}">${td(MODE_NAME[r.mode ?? 2])}</span>
        <span class="ohrstat ${r.playing ? 'warn' : 'good'}">${r.playing ? tt`진행 중${r.round ? tt` ${r.round}라운드` : ''}` : t('대기 중')}</span></div>
      <div class="ohrnames">${names}</div>
      <div class="ohrmeta">플레이어 ${r.seated}/${n} · 관전 ${r.spectators}/${NET.maxSpectators}</div>
      <button class="ohjoin" data-room="${r.room}">${label}</button>
    </div>`;
  };

  /** 친구와 하기: join a room by its number. */
  const friend = () => {
    page = 'friend';
    stopAll();
    root.innerHTML = t(`
      <div class="onehome">
        <header class="ohhead"><h1><button class="ohback" id="ohback" aria-label="뒤로">←</button> 친구와 하기</h1></header>
        <div class="ohfriend">
          <div><b>방 번호로 참가</b><p class="dim">친구에게 받은 방 번호를 적어 주세요</p>
            <div class="ohrow"><input id="ohcode" inputmode="numeric" maxlength="3" placeholder="방 번호"><button class="ohbtn small" id="ohjoin">참가</button></div></div>
        </div>
        <p class="bad" id="oherr" role="alert"></p>
        <div class="ohdock"><button id="ohhome">처음으로</button></div>
      </div>`);
    root.querySelector<HTMLButtonElement>('#ohback')!.onclick = play;
    root.querySelector<HTMLButtonElement>('#ohhome')!.onclick = home;
    const err = root.querySelector<HTMLParagraphElement>('#oherr')!;
    root.querySelector<HTMLButtonElement>('#ohjoin')!.onclick = () => {
      const n = Number(root.querySelector<HTMLInputElement>('#ohcode')!.value);
      if (!Number.isInteger(n) || n < 1) return void (err.textContent = t('방 번호를 적어 주세요'));
      api.enter(n);
    };
  };

  /** 빠른 / 경쟁 매칭: the search overlay. */
  const search = (kind: MatchKind) => {
    stopRooms();
    const nickIn = root.querySelector<HTMLInputElement>('#ohnick');
    api.setNick(nickIn?.value.trim().slice(0, 12) || api.nick());
    stopSearch();
    searching = 0;
    let offered = false; // 혼자 시작할까요? shown
    let alone = false; // playing alone meanwhile (soft)
    let offerBox: HTMLDivElement | null = null;
    const box = document.createElement('div');
    box.className = 'ohsearch';
    root.append(box);
    const close = () => {
      stopSearch();
      box.remove();
      offerBox?.remove();
    };
    const draw = (msg = '') => {
      if (alone) return; // (the game is on screen; the offer dialog speaks)
      const secs = Math.floor((Date.now() - (mc?.since ?? Date.now())) / 1000);
      const who = kind === 'vs' ? t('경쟁 상대') : kind === 'coop4' ? t('4인 협동 상대') : t('함께할 사람');
      const icon = kind === 'vs' ? 'vs' : kind === 'coop4' ? 'friend' : 'quick';
      box.innerHTML = tt`<div class="ohcard">
          <b>${ico(icon, 'ohheadico')} ${who}를 찾는 중…</b>
          <p class="ohtime">${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</p>
          <p class="dim">지금 찾는 사람 약 ${Math.max(1, searching)}명${kind === 'vs' ? tt` · 내 점수 ${myRating()}` : kind === 'coop4' ? t(' · 4명이 모이면 시작') : ''}</p>
          ${msg ? `<p class="bad">${esc(msg)}</p>` : ''}
          ${offered ? tt`<div class="ohask"><p>${kind === 'coop4' ? t('아직 4명이 모이지 않았어요. 혼자 연습할까요?') : t('상대가 아직 없어요. 혼자 시작할까요?')}<br><small>라운드 1이 시작되기 전에 상대가 나타나면 알려 드려요</small></p><button class="ohbtn small" id="ohalone">혼자 연습</button></div>` : ''}
          <button class="ohbtn small ghost" id="ohcancel">취소</button></div>`;
      box.querySelector<HTMLButtonElement>('#ohcancel')!.onclick = close;
      const a = box.querySelector<HTMLButtonElement>('#ohalone');
      if (a) a.onclick = () => startAlone();
    };
    let holdEnd = 0;
    const startAlone = () => {
      alone = true;
      mc?.soft();
      api.solo(kind);
      holdEnd = Date.now() + MATCH.offerMs; // round 1 waits a little for a partner (or 바로 시작)
      api.holdSolo(MATCH.offerMs);
      drawHold();
    };
    /** Alone, before round 1: a small card (still looking; 바로 시작 lets round 1 begin). */
    const drawHold = () => {
      const left = Math.ceil((holdEnd - Date.now()) / 1000);
      if (left <= 0) return void (box.style.display = 'none');
      box.className = 'ohhold';
      if (box.parentElement !== document.body) document.body.append(box); // (the home is hidden during the game)
      box.innerHTML = tt`<span>상대를 기다리는 중… ${left}초</span><button class="ohbtn small" id="ohnow">바로 시작</button>`;
      box.querySelector<HTMLButtonElement>('#ohnow')!.onclick = () => {
        api.holdSolo(0);
        close();
      };
    };
    mc = new MatchClient(api.server, kind, { pid: api.pid(), nick: api.nick() }, {
      onWait: (n) => ((searching = n), draw()),
      onRequeue: () => draw(t('상대가 응답하지 않아 다시 찾는 중이에요')),
      onError: (m) => draw(m),
      onClosed: () => {
        if (alone) return;
        draw(t('연결이 끊겼어요. 다시 시도해 주세요'));
        stopSearch();
      },
      onOffer: (opp) => {
        // (only while playing alone: the server asks before pairing)
        offerBox?.remove();
        offerBox = document.createElement('div');
        offerBox.className = 'ohoffer';
        offerBox.innerHTML = tt`<div class="ohcard"><b>상대를 찾았어요!</b><p>${esc(opp.nick)}${kind === 'vs' ? tt` (점수 ${opp.rating})` : ''} 님과 ${kind === 'vs' ? t('경쟁') : t('함께')}할까요?<br><small>지금 혼자 하는 판은 끝나요</small></p>
          <div class="ohrow"><button class="ohbtn small" id="ohyes">함께 하기</button><button class="ohbtn small ghost" id="ohno">혼자 계속</button></div></div>`;
        document.body.append(offerBox);
        offerBox.querySelector<HTMLButtonElement>('#ohyes')!.onclick = () => {
          mc?.accept();
          offerBox!.innerHTML = t('<div class="ohcard"><b>연결하는 중…</b></div>');
        };
        offerBox.querySelector<HTMLButtonElement>('#ohno')!.onclick = () => {
          mc?.decline();
          close();
        };
      },
      onMatched: (room, seat, opp, mates) => {
        if (alone) api.stopSolo();
        close();
        api.enter(room, { seat, opp, kind, mates });
      },
    });
    tick = setInterval(() => {
      if (!mc) return;
      // playing alone: leave the queue once round 1 starts (no more offers)
      if (alone) {
        const r = api.soloRound();
        if (r < 0 || r >= 1) close();
        else drawHold();
        return;
      }
      if (!offered && Date.now() - mc.since >= MATCH.soloAfterMs) offered = true;
      draw();
    }, 1000);
    draw();
  };

  home();
  return {
    rerender: () => (page === 'home' ? home() : page === 'play' ? play() : page === 'make' ? make() : page === 'rooms' ? rooms(roomFilter) : friend()),
    stop: stopAll,
  };
}
