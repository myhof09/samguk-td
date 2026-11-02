// 빠른 매칭 (the onestore edition, where the match server runs): 2인 협동 / 2인 경쟁 / 4인 협동 from the start screen's
// room list. While searching: the waiting time (local clock) and how many are searching (pushed by the server on
// change); after ~25 s without a match: 혼자 시작할까요? - started alone, a match can still be offered until round 1.
// (2026-11-02: what is left of the onestore home; every edition now has the web start screen.)

import { MATCH, type MatchKind } from '../net/match';
import { MatchClient, myRating } from '../net/matchclient';
import { t, tt } from '../i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
/** The user's matching icons (art/ref/gpt-ui2/매칭아이콘.png -> public-one/home). */
const ico = (name: string, cls = 'ohico') => `<img class="${cls}" src="/home/${name}.png" alt="">`;

export interface MatchApi {
  server: string;
  nick: () => string;
  pid: () => string;
  /** Enter the matched room: sit in `seat`, get ready and start by ourselves. */
  enter: (room: number, match: { seat: number; opp: { nick: string; rating: number }; kind: MatchKind; mates?: { nick: string; rating: number }[] }) => void;
  /** Play alone meanwhile (coop: the 2-player map alone; vs: against the bot). */
  solo: (kind: MatchKind) => void;
  soloRound: () => number; // the alone game's round (0 = before round 1), -1 = not playing alone
  stopSolo: () => void;
  /** Hold the alone game's round 1 until ms from now (0 = let it start now). */
  holdSolo: (ms: number) => void;
}

/** Start searching (the overlay over `root`); returns stop(). */
export function quickMatch(root: HTMLElement, api: MatchApi, kind: MatchKind): () => void {
  let mc: MatchClient | null = null;
  let tick: ReturnType<typeof setInterval> | null = null;
  let searching = 0;
  let offered = false; // 혼자 시작할까요? shown
  let alone = false; // playing alone meanwhile (soft)
  let offerBox: HTMLDivElement | null = null;
  const box = document.createElement('div');
  box.className = 'ohsearch';
  root.append(box);
  const close = () => {
    mc?.cancel();
    mc = null;
    if (tick) clearInterval(tick);
    tick = null;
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
        ${offered ? tt`<div class="ohask"><p>${kind === 'coop4' ? t('아직 4명이 모이지 않았어요. 혼자 연습할까요?') : t('상대가 아직 없어요. 혼자 시작할까요?')}<br><small>라운드 1이 시작되기 전에 상대가 나타나면 알려 드려요</small></p><button class="wbtn primary qmbtn" id="ohalone">혼자 연습</button></div>` : ''}
        <button class="wbtn qmbtn" id="ohcancel">취소</button></div>`;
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
    if (box.parentElement !== document.body) document.body.append(box); // (the start screen is hidden during the game)
    box.innerHTML = tt`<span>상대를 기다리는 중… ${left}초</span><button class="wbtn primary qmbtn" id="ohnow">바로 시작</button>`;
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
      mc = null;
    },
    onOffer: (opp) => {
      // (only while playing alone: the server asks before pairing)
      offerBox?.remove();
      offerBox = document.createElement('div');
      offerBox.className = 'ohoffer';
      offerBox.innerHTML = tt`<div class="ohcard"><b>상대를 찾았어요!</b><p>${esc(opp.nick)}${kind === 'vs' ? tt` (점수 ${opp.rating})` : ''} 님과 ${kind === 'vs' ? t('경쟁') : t('함께')}할까요?<br><small>지금 혼자 하는 판은 끝나요</small></p>
        <div class="ohrow"><button class="wbtn primary qmbtn" id="ohyes">함께 하기</button><button class="wbtn qmbtn" id="ohno">혼자 계속</button></div></div>`;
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
  return close;
}
