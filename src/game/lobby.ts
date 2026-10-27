// Start screen and room screen (DOM). Single room: the start screen shows its live status (push-only).
// "입장" joins it: the room screen ("2인 대전 로비") has two team cards with one lantern seat each;
// clicking an empty seat sits down (first click wins), the host (crown) starts with 출진하기 once every
// other seated player pressed 출진 준비 (10 s, else back to spectating). During a game you spectate and
// may still click an empty seat in the HUD. Also "혼자 연습" (solo, one browser, both seats).

import { teamCls } from './teams';
import { audio } from './audio';
import { showCredits } from './credits';
import { MusicBox } from './musicbox';
import { fmtDmg, myUid, showHallOfFame, showProfile, myPub } from './records-ui';
import { topGenerals } from '../net/records';
import { getDef } from '../sim';
import lanternUrl from '../../art/ui/lantern.webp';
import { LobbyFeed } from '../net/lobbyfeed';
import { NET, SEAT_NAMES } from '../net/protocol';
import { Session } from '../net/session';
import { ChatPanel } from './chat';
import type { Client } from './client';
import { validAccount } from './auth';
import { mountTitle } from './title';
import { closeResult, showResult } from './result';
import { RECORDS } from '../net/records';

const ROOM_SERVER: string =
  (import.meta.env.VITE_ROOM_URL as string | undefined) ??
  (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? 'ws://127.0.0.1:8787'
    : // the site's own host (/api: Pages Function -> room Worker), so Korean players enter at the Seoul edge
      `wss://${location.host}/api`);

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
  const musicBox = new MusicBox();
  let session: Session | null = null;
  let error = '';
  let note = ''; // e.g. the last game's result on the room screen
  let lastPlayers: { pub: string; nick: string; seat: number }[] = []; // the last game's players (names open profiles)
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
  // 출진 준비 countdowns and the post-game priority (local timer only, nothing is sent)
  setInterval(() => {
    const l = session?.link;
    if (l && !client.netStarted && (l.players.some((p) => p.readyBy) || l.priorityUntil > Date.now())) render();
  }, 250);
  const openFeed = () => {
    idleStopped = false;
    lastInput = Date.now();
    feed.connect();
  };

  const show = (on: boolean) => {
    root.style.display = on ? 'flex' : 'none';
    document.body.classList.toggle('in-lobby', on);
  };

  let roomNo = Number(store.get('samguk-roomno', sessionStorage)) === 2 ? 2 : 1; // the room this tab is in

  function enter(room = roomNo) {
    roomNo = room;
    store.set('samguk-roomno', String(room), sessionStorage);
    const acct = validAccount();
    const nick = acct?.nick ?? ((root.querySelector<HTMLInputElement>('#nick')?.value || store.get('samguk-nick') || '').trim().slice(0, 12) || '무명');
    if (!acct) store.set('samguk-nick', nick);
    error = '';
    note = '';
    session?.leave();
    feed.close(); // in the room: the status socket is not needed any more
    menuMounted = false;
    session = new Session(
      client,
      { server: ROOM_SERVER, nick, pid: myPid(), uid: myUid(), token: acct?.token, room },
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
          lastPlayers = (session?.link.players ?? []).filter((p) => p.pub).map((p) => ({ pub: p.pub, nick: p.nick, seat: p.seat }));
          const why: Record<string, string> = { abandoned: '플레이어가 모두 나가 종료', surrender: `항복 (라운드 ${round})`, timeout: '70분 초과로 종료', stuck: '서버 문제로 종료', restart: '서버 재시작으로 종료' };
          // both teams' damage and top generals, from the local (deterministic) state
          const d = client.sim.dmg;
          const top = (t: 0 | 1) => topGenerals(d.byDef[t], 1)[0];
          const tops = ([0, 1] as const).map((t) => `${t ? '청군' : '홍군'} ${fmtDmg(d.total[t])}${top(t) ? ` (${getDef(top(t))?.name ?? ''})` : ''}`).join(' · ');
          note = `지난 판: ${reason ? why[reason] : client.sim.phase === 'won' ? '완전 정복!' : won ? `클리어! (라운드 ${round})` : `패배 (라운드 ${round})`} · 피해량 ${tops}`;
          // the result screen over the finished board; the room screen waits under it
          const players = session?.link.players ?? [];
          const mySeat = session?.link.me?.seat ?? 0;
          // records count only players seated from the start (round 1)
          const notRecorded = mySeat > 0 && (session?.link.me?.joinRound ?? 0) > RECORDS.joinBy;
          const name = (seat: number) => players.find((p) => p.seat === seat)?.nick ?? '';
          showResult(client.sim, { won, round, reason, names: client.sim.teams.map((_, t) => name(t + 1)), notRecorded }, {
            again: () => {
              show(true);
              render();
              // the 5 s post-game priority: take the same seat again at once
              if (mySeat && session && !session.link.players.some((p) => p.seat === mySeat)) session.link.send({ t: 'seat', seat: mySeat });
            },
            lobby: leave,
            title: () => {
              leave();
              mountTitle(ROOM_SERVER, () => ((menuMounted = false), render()));
            },
            records: async () => showProfile(ROOM_SERVER, await myPub()),
          });
        },
        onError: (code, msg) => {
          error = msg;
          outdated = code === 'version';
          if (code === 'maintenance') error = `서버 패치 중: ${msg}`;
          store.set('samguk-room', null, sessionStorage);
          session = null;
          client.net = null;
          // the room is gone (lost connection, refused): leave the game view, or it stays frozen without turns
          if (client.netStarted) {
            client.stop();
            client.netStarted = false;
            closeResult();
          }
          show(true);
          openFeed();
          render();
        },
        onConnection: () => render(),
      },
    );
    store.set('samguk-room', '1', sessionStorage);
    render();
  }

  /** Solo practice (local sim): the same result screen when the game ends. */
  let soloWatch: ReturnType<typeof setInterval> | null = null;
  function startSolo() {
    onSolo();
    if (soloWatch) clearInterval(soloWatch);
    soloWatch = setInterval(() => {
      const s = client.sim;
      if (client.net || (s.phase !== 'won' && s.phase !== 'lost')) return;
      clearInterval(soloWatch!);
      soloWatch = null;
      const back = () => {
        client.stop();
        show(true);
        openFeed();
        render();
      };
      showResult(s, { won: s.phase === 'won' || !!s.cleared, round: s.round }, {
        again: startSolo,
        lobby: back,
        title: () => {
          back();
          mountTitle(ROOM_SERVER, () => ((menuMounted = false), render()));
        },
      });
    }, 500);
  }

  function leave() {
    closeResult();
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
    if (!box || !status) return;
    status.innerHTML = feed.open
      ? '<span class="good">● 실시간</span> <button id="refeed" title="방 목록 다시 받기">새로고침</button>'
      : idleStopped
        ? '갱신 멈춤 (5분 동안 조작 없음) <button id="refeed">다시 연결</button>'
        : '<button id="refeed">상태 보기</button>';
    const re = status.querySelector<HTMLButtonElement>('#refeed');
    if (re)
      re.onclick = () => {
        feed.close(); // 새로고침: a fresh status (the feed sends it on connect)
        openFeed();
      };
    if (feed.maint) {
      // 서버 패치 중: no entering until it is over (the feed pushes the end)
      box.innerHTML = `<div class="maintbox"><b>서버 패치 중</b><p>${esc(feed.maint)}</p><p class="dim small">패치가 끝나면 이 화면이 저절로 바뀝니다. 그 뒤에도 안 되면 새로고침해 주세요.</p></div>`;
      return;
    }
    if (!feed.rooms.length) {
      box.innerHTML = '<p class="dim">방 상태를 불러오는 중…</p>';
      return;
    }
    // one card per room: 대기 / 게임 중, players n/2, spectators n/30, the round; click = that room's seats
    box.innerHTML =
      feed.rooms
        .map((r) => {
          const closed = r.room === 2 && !feed.open2 && !r.playing;
          const specFull = r.spectators >= NET.maxSpectators && r.freeSeats === 0;
          const label = closed ? '오늘은 닫힘' : r.playing ? (r.freeSeats > 0 ? `입장 (빈 자리 ${r.freeSeats})` : '관전하기') : r.freeSeats > 0 ? '입장' : '입장 (관전)';
          return `<div class="roomcard ${r.playing ? 'playing' : ''} ${closed ? 'closed' : ''}">
            <span class="rtitle">방 ${r.room}</span>
            <span class="rstatus ${r.playing ? 'warn' : 'good'}">${r.playing ? `진행 중${r.round ? ` ${r.round}라운드` : ''}` : closed ? '닫힘' : '대기 중'}</span>
            <span class="rplayers"><b class="rmode">${r.mode === 4 ? '4인용' : '2인용'}</b> 플레이어 ${r.seated}/${r.mode === 4 ? NET.seats4 : NET.seats}</span>
            <span class="rplayers">관전 ${r.spectators}/${NET.maxSpectators}</span>
            <button class="lgo rgo" data-room="${r.room}" ${closed || specFull ? 'disabled' : ''}>${label}</button>
            <span class="rnames">${Array.from({ length: r.mode === 4 ? 4 : 2 }, (_, k) => `<span class="${teamCls(k)}">${SEAT_NAMES[k + 1]}: ${r.names?.[k] ? esc(r.names[k]) : '<i>빈 자리</i>'}</span>`).join(' · ')}</span>
          </div>`;
        })
        .join('') + (feed.open2 ? '' : '<p class="lsmall warn">오늘은 방 1개만 열려 있습니다</p>');
    box.querySelectorAll<HTMLButtonElement>('.rgo').forEach((b) => (b.onclick = () => enter(Number(b.dataset.room))));
  }

  /** One seat: lantern lit (taken) or dark (empty, click to sit). */
  function seatHtml(link: Session['link'], seat: number, now: number): string {
    const p = link.players.find((x) => x.seat === seat);
    const mine = !!p && p.pid === link.pid;
    const host = !!p && p.pid === link.host;
    const free = !p && link.freeSeats(now).includes(seat);
    let state: string;
    if (!p) state = free ? '등불 꺼짐 · 클릭 시 입장' : '등불 꺼짐 · 지난 판 플레이어 우선';
    else if (!p.online) state = '연결 끊김 · 30초 동안 자리 보관';
    else if (host) state = '방장 · 등불 켜짐';
    else state = p.ready ? '준비 완료' : '입장 완료 · 등불 켜짐';
    const left = mine && p.readyBy ? Math.max(0, Math.ceil((p.readyBy - now) / 1000)) : 0;
    const can = p ? mine : free;
    return `<div role="button" tabindex="0" class="lseat ${p ? 'lit' : 'dark'} ${mine ? 'mine' : ''} ${can ? 'can' : ''} ${p?.ready || host ? 'ready' : ''}" data-seat="${seat}" data-pub="${p?.pub ?? ''}"
        title="${p ? (mine ? '다시 누르면 자리에서 일어나요 · 이름을 누르면 기록' : '이름을 누르면 기록') : free ? '이 자리에 앉기' : ''}">
        <span class="lantern"><img src="${lanternUrl}" alt=""></span>
        <span class="lname">${host ? '<i class="crown">♛</i> ' : ''}${p ? esc(p.nick) : '빈 자리'}<small>${SEAT_NAMES[seat]}</small></span>
        <span class="lstate">${state}</span>
        ${left ? `<span class="lcount">출진 준비를 눌러 주세요 · <b>${left}초</b></span>` : ''}
      </div>`;
  }

  function teamHtml(link: Session['link'], team: number, now: number): string {
    const seats = [team + 1];
    const n = link.players.filter((p) => seats.includes(p.seat)).length;
    const title = link.mode === 4 ? SEAT_NAMES[team + 1] : team === 0 ? 'A팀 · 홍군' : 'B팀 · 청군';
    return `<div class="tcard ${['red', 'blue', 'gold', 'green'][team]}">
        <div class="thead"><b>${title}</b><span>${n}/1</span></div>
        <div class="tseats">${seats.map((s) => seatHtml(link, s, now)).join('')}</div>
      </div>`;
  }

  let warned = 0; // readyBy we already played the 3 s warning for

  function renderRoom() {
    const link = session!.link;
    const now = Date.now();
    const me = link.me;
    const seated = link.players.length;
    const isHost = link.isHost && !!me;
    const nonHosts = link.players.filter((p) => p.pid !== link.host);
    const allReady = link.players.every((p) => p.online) && nonHosts.every((p) => p.ready);
    const prio = link.priorityUntil > now ? Math.ceil((link.priorityUntil - now) / 1000) : 0;
    const nSeats = link.mode === 4 ? NET.seats4 : NET.seats;
    let action: string;
    if (isHost) action = `<button id="go" class="lgo" ${allReady ? '' : 'disabled'}>출진하기 · ${seated}/${nSeats}명</button>`;
    else if (me) action = `<button id="ready" class="lgo ${me.ready ? 'on' : ''}">${me.ready ? '준비 완료 · 취소하려면 클릭' : '출진 준비'}</button>`;
    else action = `<button class="lgo" disabled>출진하기 · ${seated}/${nSeats}명</button>`;
    // 2인용 / 4인용: the host chooses before a game (4 -> 2 sends seats 3-4 to spectating)
    const modeRow = `<div class="lmode">${[2, 4]
      .map((n) => `<button class="lmodebtn ${link.mode === n ? 'on' : ''}" data-mode="${n}" ${isHost && !link.started ? '' : 'disabled'}>${n}인용</button>`)
      .join('')}<span class="lsmall">${isHost && !link.started ? '방장만 바꿀 수 있어요' : '방장이 정합니다'}</span></div>`;
    const hint = isHost
      ? allReady
        ? '모두 준비되었습니다. 출진하기를 누르세요.'
        : `준비 ${nonHosts.filter((p) => p.ready).length}/${nonHosts.length} — 모두 출진 준비를 하면 시작할 수 있어요`
      : me
        ? me.ready
          ? '방장이 출진하기를 누르면 시작합니다'
          : '10초 안에 출진 준비를 누르지 않으면 관전으로 바뀌어요'
        : '빈 자리를 누르면 입장합니다 · 앉지 않으면 관전합니다';
    root.innerHTML = `
      <div class="lobbybox">
        <h1 class="ltitle">三國志</h1>
        <div class="lsub">${link.mode === 4 ? '4인 협동 로비' : '2인 대전 로비'}</div>
        ${modeRow}
        <div class="lhint">${link.mode === 4 ? '홍군 · 청군 · 황군 · 녹군 각 1명' : '홍군 1명 · 청군 1명'} — 빈 자리를 누르면 등불이 켜집니다</div>
        <div class="lpill">방 ${roomNo} · 전장: ${link.mode === 4 ? '4인 협동 맵' : '적벽'} · ${seated}/${nSeats}명 입장${prio ? ` · 지난 판 플레이어 우선 ${prio}초` : ''}${link.open ? '' : ' · 연결 중…'}</div>
        ${note ? `<p class="lnote">${esc(note)}</p>` : ''}
        ${note && lastPlayers.length ? `<p class="lsmall">지난 판: ${lastPlayers.map((p) => `<a href="#" class="plink" data-pub="${p.pub}">${esc(p.nick)}</a> <span class="${teamCls(p.seat - 1)}">(${SEAT_NAMES[p.seat]})</span>`).join(' · ')}</p>` : ''}
        <div class="lteams ${link.mode === 4 ? 'four' : ''}">${Array.from({ length: nSeats }, (_, t) => teamHtml(link, t, now)).join('')}</div>
        <div class="lactions">${action}<button id="leave" class="lleave">나가기</button></div>
        <div class="lrec"><button id="myrec" class="linkbtn">내 기록</button><button id="hof" class="linkbtn">명예의 전당</button><span>기록은 이 브라우저에 연결됩니다</span></div>
        <p class="lsmall">${hint}</p>
        <p class="lsmall">관전 ${link.spectators}/${NET.maxSpectators}명 · 게임 중에도 빈 자리를 누르면 바로 합류해요 · 3라운드 동안 명령이 없으면 자리가 비워져요</p>
        <div id="roomchat"></div>
        <div id="lmusic"></div>
        <p class="bad">${esc(error)}</p>
      </div>`;
    root.querySelectorAll<HTMLButtonElement>('.lmodebtn').forEach((b) => {
      b.onclick = () => {
        const mode = Number(b.dataset.mode) as 2 | 4;
        if (mode !== link.mode) link.send({ t: 'mode', mode });
      };
    });
    root.querySelectorAll<HTMLDivElement>('.lseat').forEach((b) => {
      b.onclick = (e) => {
        if ((e.target as HTMLElement).closest('.lname') && b.dataset.pub) return void showProfile(ROOM_SERVER, b.dataset.pub);
        if (b.classList.contains('can')) link.send({ t: 'seat', seat: me?.seat === Number(b.dataset.seat) ? 0 : Number(b.dataset.seat) });
      };
    });
    root.querySelector<HTMLButtonElement>('#myrec')!.onclick = async () => showProfile(ROOM_SERVER, await myPub());
    root.querySelector<HTMLButtonElement>('#hof')!.onclick = () => showHallOfFame(ROOM_SERVER);
    root.querySelectorAll<HTMLAnchorElement>('.plink').forEach((a) => {
      a.onclick = (e) => {
        e.preventDefault();
        void showProfile(ROOM_SERVER, a.dataset.pub!);
      };
    });
    const go = root.querySelector<HTMLButtonElement>('#go');
    if (go) go.onclick = () => link.send({ t: 'start' });
    const rb = root.querySelector<HTMLButtonElement>('#ready');
    if (rb) rb.onclick = () => link.send({ t: 'ready', on: !me?.ready });
    root.querySelector<HTMLButtonElement>('#leave')!.onclick = leave;
    chat.mount(root.querySelector<HTMLDivElement>('#roomchat')!);
    musicBox.mount(root.querySelector<HTMLDivElement>('#lmusic'));
    // 3 s left on my 출진 준비 countdown: a warning sound (once)
    if (me?.readyBy && me.readyBy - now <= 3000 && warned !== me.readyBy) {
      warned = me.readyBy;
      audio.play('warn');
    }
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
        <div class="lobbybox">
          <h1 class="ltitle">三國志</h1>
          <div class="lsub">삼국 랜덤 디펜스 · 2인 대전</div>
          <p class="lhint">홍군 1명 · 청군 1명 · 관전 최대 ${NET.maxSpectators}명</p>
          ${validAccount() ? `<label>계정 <b class="acctnick">${esc(validAccount()!.nick)}</b></label>` : `<label>닉네임 <input id="nick" maxlength="12" value="${esc(store.get('samguk-nick') || '')}" placeholder="닉네임"></label>`}
          <div class="listhead"><b>방 상태</b><span id="feedstatus"></span></div>
          <div id="roomstatus" class="roomlist"></div>
          <button id="solo" class="lleave">혼자 연습 (한 화면에서 두 팀)</button>
          <div class="lrec"><button id="myrec" class="linkbtn">내 기록</button><button id="hof" class="linkbtn">명예의 전당</button><button id="credits" class="linkbtn">크레딧</button><button id="totitle" class="linkbtn">대문으로</button><span>${validAccount() ? '기록은 계정에 연결됩니다' : '기록은 이 브라우저에 연결됩니다'}</span></div>
          <p class="bad" id="lobbyerr">${esc(error)}</p>
          <div id="reloadbox" style="display:none"><button id="reload" class="big">새로고침</button></div>
          <div id="lmusic"></div>
        </div>`;
      root.querySelector<HTMLButtonElement>('#reload')!.onclick = () => location.reload();
      musicBox.mount(root.querySelector<HTMLDivElement>('#lmusic'));
      root.querySelector<HTMLButtonElement>('#credits')!.onclick = showCredits;
      root.querySelector<HTMLButtonElement>('#totitle')!.onclick = () => mountTitle(ROOM_SERVER, () => ((menuMounted = false), render()));
      root.querySelector<HTMLButtonElement>('#myrec')!.onclick = async () => showProfile(ROOM_SERVER, await myPub());
      root.querySelector<HTMLButtonElement>('#hof')!.onclick = () => showHallOfFame(ROOM_SERVER);
      root.querySelector<HTMLButtonElement>('#solo')!.onclick = () => {
        feed.close();
        show(false);
        startSolo();
      };
      renderStatus();
      return;
    }
    if (client.netStarted) return; // in game: the HUD shows the room
    renderRoom();
  }

  // reload during a game: rejoin with the same pid (seat held for NET.seatHoldMs)
  const again = store.get('samguk-room', sessionStorage);
  show(true);
  if (again) enter(roomNo);
  else {
    openFeed();
    render();
    // the title screen first (the lobby waits under it); a reload during a game skips it
    mountTitle(ROOM_SERVER, () => ((menuMounted = false), render()));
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
