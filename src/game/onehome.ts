// The onestore edition's home (phone first, landscape, big buttons): ⚡ 빠른 매칭 (2인 협동, auto-pair), ⚔️ 경쟁 매칭
// (1v1 2인 경쟁 by rating), 🎮 혼자 하기, 🔑 친구와 하기 (a room number; the only way to 4인 협동). No public room list.
// While searching: the waiting time (local clock) and how many are searching (pushed by the server on change);
// after ~25 s without a match: 혼자 시작할까요? - started alone, a match can still be offered until round 1.

import { MATCH, type MatchKind } from '../net/match';
import { MatchClient, myRating } from '../net/matchclient';
import { MODE_NAME, type RoomMode } from '../net/protocol';

const esc = (t: string) => t.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);

export interface OneHomeApi {
  server: string;
  nick: () => string;
  setNick: (n: string) => void;
  pid: () => string;
  /** Enter a room; `seat` given = a match: sit there, get ready and start by yourselves. */
  enter: (room: number, match?: { seat: number; opp: { nick: string; rating: number }; kind: MatchKind }) => void;
  createRoom: (mode: RoomMode) => Promise<number | string>; // the room number, or why not
  /** Play alone now (coop: the 2-player map alone; vs: against the bot). Returns the round getter of that game. */
  solo: (kind: MatchKind | 'free') => void;
  soloRound: () => number; // the alone game's round (0 = before round 1), -1 = not playing alone
  stopSolo: () => void;
  /** Hold the alone game's round 1 until ms from now (0 = let it start now). */
  holdSolo: (ms: number) => void;
  records: () => void;
  ranking: () => void;
  title: () => void;
  error: () => string;
}

export function renderOneHome(root: HTMLElement, api: OneHomeApi) {
  root.classList.add('onehome-root');
  let mc: MatchClient | null = null;
  let searching = 0; // players searching (server)
  let tick: ReturnType<typeof setInterval> | null = null;
  let page: 'home' | 'friend' = 'home';

  const stopSearch = () => {
    mc?.cancel();
    mc = null;
    if (tick) clearInterval(tick);
    tick = null;
  };

  const home = () => {
    page = 'home';
    root.innerHTML = `
      <div class="onehome">
        <header class="ohhead"><h1>삼국지 <small>랜덤타워디펜스</small></h1>
          <label class="ohnick">닉네임 <input id="ohnick" maxlength="12" value="${esc(api.nick())}" placeholder="닉네임"></label></header>
        <div class="ohgrid">
          <button class="ohbtn quick" id="ohquick"><b>⚡ 빠른 매칭</b><span>2인 협동 · 자동으로 짝지어 줘요</span></button>
          <button class="ohbtn vs" id="ohvs"><b>⚔️ 경쟁 매칭</b><span>1:1 2인 경쟁 · 실력이 비슷한 상대 (점수 ${myRating()})</span></button>
          <button class="ohbtn solo" id="ohsolo"><b>🎮 혼자 하기</b><span>바로 시작</span></button>
          <button class="ohbtn friend" id="ohfriend"><b>🔑 친구와 하기</b><span>방 번호로 · 4인 협동은 여기서</span></button>
        </div>
        <p class="bad" id="oherr" role="alert">${esc(api.error())}</p>
        <div class="ohdock"><button id="ohrec">내 기록</button><button id="ohhof">랭킹</button><button id="ohtitle">대문으로</button></div>
      </div>`;
    const nickIn = root.querySelector<HTMLInputElement>('#ohnick')!;
    nickIn.onchange = () => api.setNick(nickIn.value.trim().slice(0, 12));
    root.querySelector<HTMLButtonElement>('#ohquick')!.onclick = () => search('coop');
    root.querySelector<HTMLButtonElement>('#ohvs')!.onclick = () => search('vs');
    root.querySelector<HTMLButtonElement>('#ohsolo')!.onclick = () => api.solo('free');
    root.querySelector<HTMLButtonElement>('#ohfriend')!.onclick = friend;
    root.querySelector<HTMLButtonElement>('#ohrec')!.onclick = api.records;
    root.querySelector<HTMLButtonElement>('#ohhof')!.onclick = api.ranking;
    root.querySelector<HTMLButtonElement>('#ohtitle')!.onclick = api.title;
  };

  /** 빠른 / 경쟁 매칭: the search overlay. */
  const search = (kind: MatchKind) => {
    api.setNick(root.querySelector<HTMLInputElement>('#ohnick')?.value.trim().slice(0, 12) || api.nick());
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
      box.innerHTML = `<div class="ohcard">
          <b>${kind === 'vs' ? '⚔️ 경쟁 상대' : '⚡ 함께할 사람'}을 찾는 중…</b>
          <p class="ohtime">${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</p>
          <p class="dim">지금 찾는 사람 약 ${Math.max(1, searching)}명${kind === 'vs' ? ` · 내 점수 ${myRating()}` : ''}</p>
          ${msg ? `<p class="bad">${esc(msg)}</p>` : ''}
          ${offered ? `<div class="ohask"><p>상대가 아직 없어요. 혼자 시작할까요?<br><small>라운드 1이 시작되기 전에 상대가 나타나면 알려 드려요</small></p><button class="ohbtn small" id="ohalone">혼자 시작</button></div>` : ''}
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
      box.innerHTML = `<span>상대를 기다리는 중… ${left}초</span><button class="ohbtn small" id="ohnow">바로 시작</button>`;
      box.querySelector<HTMLButtonElement>('#ohnow')!.onclick = () => {
        api.holdSolo(0);
        close();
      };
    };
    mc = new MatchClient(api.server, kind, { pid: api.pid(), nick: api.nick() }, {
      onWait: (n) => ((searching = n), draw()),
      onRequeue: () => draw('상대가 응답하지 않아 다시 찾는 중이에요'),
      onError: (m) => draw(m),
      onClosed: () => {
        if (alone) return;
        draw('연결이 끊겼어요. 다시 시도해 주세요');
        stopSearch();
      },
      onOffer: (opp) => {
        // (only while playing alone: the server asks before pairing)
        offerBox?.remove();
        offerBox = document.createElement('div');
        offerBox.className = 'ohoffer';
        offerBox.innerHTML = `<div class="ohcard"><b>상대를 찾았어요!</b><p>${esc(opp.nick)}${kind === 'vs' ? ` (점수 ${opp.rating})` : ''} 님과 ${kind === 'vs' ? '경쟁' : '함께'}할까요?<br><small>지금 혼자 하는 판은 끝나요</small></p>
          <div class="ohrow"><button class="ohbtn small" id="ohyes">함께 하기</button><button class="ohbtn small ghost" id="ohno">혼자 계속</button></div></div>`;
        document.body.append(offerBox);
        offerBox.querySelector<HTMLButtonElement>('#ohyes')!.onclick = () => {
          mc?.accept();
          offerBox!.innerHTML = '<div class="ohcard"><b>연결하는 중…</b></div>';
        };
        offerBox.querySelector<HTMLButtonElement>('#ohno')!.onclick = () => {
          mc?.decline();
          close();
        };
      },
      onMatched: (room, seat, opp) => {
        if (alone) api.stopSolo();
        close();
        api.enter(room, { seat, opp, kind });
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

  /** 친구와 하기: make a room (2인 협동 / 2인 경쟁 / 4인 협동) or join one by its number. */
  const friend = () => {
    page = 'friend';
    root.innerHTML = `
      <div class="onehome">
        <header class="ohhead"><h1>🔑 친구와 하기</h1></header>
        <div class="ohfriend">
          <div><b>방 만들기</b><p class="dim">만든 뒤 방 번호를 친구에게 알려 주세요</p>
            <div class="ohrow">${(['2', 'vs', '4'] as const).map((m) => `<button class="ohbtn small" data-mode="${m}">${MODE_NAME[m]}</button>`).join('')}</div></div>
          <div><b>방 번호로 참가</b>
            <div class="ohrow"><input id="ohcode" inputmode="numeric" maxlength="3" placeholder="방 번호"><button class="ohbtn small" id="ohjoin">참가</button></div></div>
        </div>
        <p class="bad" id="oherr" role="alert"></p>
        <div class="ohdock"><button id="ohback">← 처음으로</button></div>
      </div>`;
    const err = root.querySelector<HTMLParagraphElement>('#oherr')!;
    root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        const r = await api.createRoom(b.dataset.mode === 'vs' ? 'vs' : (Number(b.dataset.mode) as RoomMode));
        b.disabled = false;
        if (typeof r === 'string') err.textContent = r;
      };
    });
    root.querySelector<HTMLButtonElement>('#ohjoin')!.onclick = () => {
      const n = Number(root.querySelector<HTMLInputElement>('#ohcode')!.value);
      if (!Number.isInteger(n) || n < 1) return void (err.textContent = '방 번호를 적어 주세요');
      api.enter(n);
    };
    root.querySelector<HTMLButtonElement>('#ohback')!.onclick = home;
  };

  home();
  return {
    rerender: () => (page === 'friend' ? friend() : home()),
    stop: stopSearch,
  };
}
