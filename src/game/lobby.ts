// Start screen and room screen (DOM). The start screen lists the rooms (방 1-4, made on demand with 방 만들기: 2인용 /
// 4인용, the maker sits in seat 1 as the host; an empty room closes after 30 s) with their live status (push-only).
// A card joins that room: the room screen has one team card per seat (2 or 4) with a lantern seat each;
// clicking an empty seat sits down (first click wins), the host (crown) starts with 출진하기 once every
// other seated player pressed 출진 준비 (10 s, else back to spectating). During a game you spectate and
// may still click an empty seat in the HUD. Also "혼자 연습" (solo, one browser, both seats).

import { checkNewAchievements } from './achieve-ui';
import { titleTag } from './titles';
import { DIFF_UI, diffBadge, diffChips, isEasyPref, setEasyPref } from './difficulty';
import { avatarHtml, chosenAvatar } from './avatar';
import { pickAvatar } from './avatar-ui';
import { TEAM_NAME, teamCls } from './teams';
import { audio } from './audio';
import { showCredits } from './credits';
import { MusicBox } from './musicbox';
import { fmtDmg, myUid, recordsChanged, showHallOfFame, showProfile, myPub } from './records-ui';
import { topGenerals } from '../net/records';
import { getDef, isClear } from '../sim';
import lanternUrl from '../../art/ui/lantern.webp';
import { LobbyFeed } from '../net/lobbyfeed';
import { DIFF_NAME, MODE_NAME, NET, oneSeat, roomMode, soloLike, SEAT_NAMES, seatsOfMode, type RoomInfo, type RoomMode } from '../net/protocol';
import { MAX_ROOMS, ROOMS_FULL } from '../net/rooms';
import { Session } from '../net/session';
import { ChatPanel } from './chat';
import type { Client } from './client';
import { validAccount } from './auth';
import { mountTitle, showSettings } from './title';
import { logoFile, uiArtUrl } from './uiart';
import { kitUrl } from './hudkit';
import { closeResult, showResult } from './result';
import { RECORDS } from '../net/records';
import { ONESTORE } from '../edition';
import { quickMatch } from './quickmatch';
import { updateRating } from '../net/matchclient';
import type { MatchKind } from '../net/match';
import { flushPendingSolo, startSoloRecorder, takeToken, type SoloRecorder, type SoloWho } from './solorec';
import { t, td, tt } from '../i18n';
import { mountParty, partyReset } from './partyview';

export const ROOM_SERVER: string =
  (import.meta.env.VITE_ROOM_URL as string | undefined) ??
  (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? 'ws://127.0.0.1:8787'
    : // the dev server opened from a phone on the Wi-Fi (http://192.168.x.x:5190): the room server on the same machine
      // (wrangler dev --ip 0.0.0.0 --var DEV_LAN:1); dev builds only - a deployed build never takes this branch
      import.meta.env.DEV && /^\d{1,3}(\.\d{1,3}){3}$/.test(location.hostname)
      ? `ws://${location.hostname}:8787`
    : // the site's own host (/api: Pages Function -> room Worker), so Korean players enter at the Seoul edge
      `wss://${location.host}/api`);

const httpBase = (ws: string) => ws.replace(/^ws/, 'http');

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

/** This device (오늘의 도전: one run a day per device as well as per player): kept in this browser. */
function myDevice(): string {
  let id = store.get('samguk-dev') || '';
  if (!id) {
    id = `d${crypto.getRandomValues(new Uint32Array(3)).reduce((s, n) => s + n.toString(36), '')}`;
    store.set('samguk-dev', id);
  }
  return id;
}

/** '2026-11-02' -> the date as the player reads it (11/2). */
const dayLabel = (day: string) => {
  const [, m, d] = day.split('-').map(Number);
  return m && d ? `${m}/${d}` : day;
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

/** A mode button's data-mode -> the room mode. */
const modeOfBtn = (d: string | undefined) => roomMode(d === 'vs' || d === 'solo' || d === 'hex' || d === 'aug' ? d : Number(d));


/** The lobby / room-creation art (art/ui/lobby_art, src/assets/ui/gpt): CSS variables on the lobby root - the flag
 *  emblem, the sheet's corner flag, the 4 action icons, the 5 mode icons and the camp picture behind the room list
 *  (src/style.css uses them; a missing file keeps the CSS fallback). */
function lobbyArt(root: HTMLElement) {
  const set = (name: string, file: string) => {
    const u = uiArtUrl(file);
    if (u) root.style.setProperty(name, `url("${u}")`);
  };
  set('--img-emblem', 'lobby_emblem.png');
  set('--img-cflag', 'lobby_cornerflag.png');
  for (const k of ['mkroom', 'daily', 'quick', 'solo']) set(`--img-act-${k}`, `act_${k}.png`);
  for (const k of ['solo', 'aug', 'hex', 'vs', 'co2', 'co4']) set(`--img-mode-${k}`, `mode_${k}.png`);
  set('--lcamp', 'camp_bg.png');
}

export function mountLobby(client: Client, onSolo: (mode: 2 | 'vs' | 'solo', seed?: number) => void): { session: () => Session | null; leave: () => void; chat: ChatPanel; showRoom: () => void } {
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
  // dev: sample rooms in the list (layout checks without players in real rooms): __lobbyRooms([{ room, mode, seated, ... }])
  if (import.meta.env.DEV)
    (window as unknown as { __lobbyRooms: unknown }).__lobbyRooms = (rooms: typeof feed.rooms) => {
      feed.connect = () => {}; // (no fresh feed over them)
      feed.close();
      feed.rooms = rooms;
      feed.open = true;
      renderStatus();
    };
  // 오늘의 도전: the feed brings my status when it knows who I am (the profile id is a hash: ready in a moment)
  void myPub().then((p) => {
    feed.setWho({ p, d: myDevice() });
  });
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

  const savedNo = Number(store.get('samguk-roomno', sessionStorage));
  let roomNo = savedNo >= 1 && savedNo <= MAX_ROOMS ? savedNo : 1; // the room this tab is in
  let sitOnJoin = false; // 방 만들기: take seat 1 (the host) as soon as the room's seats arrive
  let startOnJoin = false; // 개인 모드 together: my own room - sit and start at once (the party started)
  // 개인 모드 넘겨 보기: another member's game is watched as a spectator of their room, as this player
  mountParty({
    own: client,
    link: () => session?.link,
    room: () => roomNo,
    options: (room) => {
      const acct = validAccount();
      return { server: ROOM_SERVER, nick: acct?.nick ?? (store.get('samguk-nick') || t('무명')), pid: myPid(), uid: myUid(), token: acct?.token, room };
    },
  });
  // onestore matchmaking: the seat the match gave (sit, get ready and start by ourselves) and the opponent (rating)
  let matched: { seat: number; opp: { nick: string; rating: number }; kind: MatchKind; mates?: { nick: string; rating: number }[] } | null = null;
  let stopMatch: (() => void) | null = null; // 빠른 매칭 (onestore) searching

  /** 방 만들기: the Lobby makes the room (or says why not); then enter it and sit in seat 1. */
  async function createRoom(mode: RoomMode, enterAfter = true) {
    const errBox = root.querySelector<HTMLParagraphElement>('#lobbyerr');
    try {
      const r = await fetch(`${httpBase(ROOM_SERVER)}/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, ...(isEasyPref() ? { easy: true } : {}) }) });
      const j = (await r.json()) as { room?: number; error?: string };
      if (j.room) {
        if (enterAfter) {
          sitOnJoin = true;
          enter(j.room);
        }
        return j.room;
      }
      error = j.error ? td(j.error) : t('방을 만들지 못했어요');
    } catch {
      error = t('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요');
    }
    if (errBox) errBox.textContent = error;
    return error;
  }

  /** 오늘의 도전: the Lobby makes today's run (or gives back mine after a crash, or says why not); then sit and go. */
  async function startDaily() {
    const errBox = root.querySelector<HTMLParagraphElement>('#lobbyerr');
    const acct = validAccount();
    const nick = acct?.nick ?? ((root.querySelector<HTMLInputElement>('#nick')?.value || store.get('samguk-nick') || '').trim().slice(0, 12) || t('무명'));
    try {
      const r = await fetch(`${httpBase(ROOM_SERVER)}/create`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ daily: true, pid: myPid(), u: myUid(), ...(acct ? { t: acct.token } : {}), nick, dev: myDevice() }) });
      const j = (await r.json()) as { room?: number; resume?: boolean; error?: string; day?: string };
      if (j.room) return enter(j.room, null, !j.resume);
      error = j.error ? td(j.error) : t('방을 만들지 못했어요');
      if (j.day && /완료|이미/.test(j.error ?? '')) feed.daily = { day: j.day, st: 'done', ...(feed.daily?.rank ? { rank: feed.daily.rank, n: feed.daily.n } : {}) };
    } catch {
      error = t('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요');
    }
    if (errBox) errBox.textContent = error;
    renderDaily();
  }

  /** The 오늘의 도전 button: the day, and 미도전 / 도전 중 (이어하기) / 도전 완료 + my place. */
  function renderDaily() {
    const btn = root.querySelector<HTMLButtonElement>('#dailygo');
    const day = root.querySelector<HTMLSpanElement>('#dailyday');
    const st = root.querySelector<HTMLSpanElement>('#dailyst');
    if (!btn || !day || !st) return;
    const d = feed.daily;
    day.textContent = feed.day ? ` · ${dayLabel(feed.day)}` : '';
    btn.classList.toggle('done', d?.st === 'done');
    btn.disabled = !feed.open || d?.st === 'done';
    st.textContent = !d ? '' : d.st === 'none' ? (d.retry ? t('서버 문제로 도전이 중단되어 다시 도전할 수 있어요') : t('미도전')) : d.st === 'play' ? t('도전 중 · 눌러서 이어하기') : d.rank ? tt`오늘 도전 완료 · ${d.rank}위 / ${d.n ?? d.rank}명 · 내일 다시` : t('오늘 도전 완료 · 내일 다시');
  }

  function enter(room = roomNo, match: typeof matched = null, sit = false) {
    matched = match;
    if (sit) sitOnJoin = true;
    stopMatch?.();
    stopMatch = null;
    roomNo = room;
    store.set('samguk-roomno', String(room), sessionStorage);
    const acct = validAccount();
    const nick = acct?.nick ?? ((root.querySelector<HTMLInputElement>('#nick')?.value || store.get('samguk-nick') || '').trim().slice(0, 12) || t('무명'));
    if (!acct) store.set('samguk-nick', nick);
    error = '';
    note = '';
    partyReset();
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
        onLobby: () => {
          const l = session?.link;
          if (sitOnJoin && l) {
            sitOnJoin = false;
            if (!l.players.some((p) => p.seat === 1)) l.send({ t: 'seat', seat: 1 });
          }
          // 개인 모드 together: seated in my own room -> my game starts (the others' did a moment ago)
          if (startOnJoin && l?.me && l.isHost && !l.started) {
            startOnJoin = false;
            l.send({ t: 'start' });
          }
          // a match: our seat, ready, and the host starts once both are in (no buttons to press)
          if (matched && l && !client.netStarted) {
            const me = l.me;
            if (!me && !l.players.some((p) => p.seat === matched!.seat)) l.send({ t: 'seat', seat: matched.seat });
            else if (me && !l.isHost && !me.ready) l.send({ t: 'ready', on: true });
            else if (me && l.isHost && l.players.length >= (matched.kind === 'coop4' ? 4 : 2) && l.players.every((p) => p.online && (p.pid === l.host || p.ready))) l.send({ t: 'start' });
          }
          render();
        },
        onParty: (go) => {
          startOnJoin = true;
          enter(go, null, true);
        },
        onStart: () => {
          note = '';
          client.start();
          show(false);
        },
        onEnded: (won, round, reason) => {
          lastPlayers = (session?.link.players ?? []).filter((p) => p.pub).map((p) => ({ pub: p.pub, nick: p.nick, seat: p.seat }));
          // the ticks the room sealed before it ended (a spectator / a player a little behind): the summary is of the end
          client.finishSealed();
          const why: Record<string, string> = { abandoned: t('플레이어가 모두 나가 종료'), surrender: tt`항복 (라운드 ${round})`, timeout: t('70분 초과로 종료'), stuck: t('서버 문제로 종료'), restart: t('서버 재시작으로 종료') };
          // every team's damage and top general (1인: one team; 4인: four), from the local (deterministic) state
          try {
            const d = client.sim.dmg;
            const tops = client.sim.teams
              .map((_, k) => {
                const top = topGenerals(d.byDef[k] ?? {}, 1)[0];
                return `${td(TEAM_NAME[k] ?? '')} ${fmtDmg(d.total[k] ?? 0)}${top ? ` (${td(getDef(top)?.name ?? '')})` : ''}`;
              })
              .join(' · ');
            note = tt`지난 판: ${reason ? why[reason] : client.sim.phase === 'won' || client.sim.conq !== undefined ? t('완전 정복!') : won ? tt`클리어! (라운드 ${round})` : tt`패배 (라운드 ${round})`} · 피해량 ${tops}`;
          } catch (e) {
            note = '';
            console.warn('last-game note', e);
          }
          // the result screen over the finished board; the room screen waits under it
          const players = session?.link.players ?? [];
          const mySeat = session?.link.me?.seat ?? 0;
          // a matched 경쟁 game: this device's rating moves (Elo against the opponent's)
          if (matched?.kind === 'vs' && mySeat && client.sim.vsWinner !== undefined) {
            const w = client.sim.vsWinner as number;
            updateRating(matched.opp.rating, w === mySeat - 1 ? 1 : w < 0 ? 0.5 : 0);
          }
          // records count only players seated from the start (round 1)
          const notRecorded = mySeat > 0 && (session?.link.me?.joinRound ?? 0) > RECORDS.joinBy;
          const name = (seat: number) => players.find((p) => p.seat === seat)?.nick ?? '';
          recordsChanged(); // (the records changed: the next look loads again)
          if (mySeat && !notRecorded) checkNewAchievements(ROOM_SERVER);
          if (session?.link.daily && feed.daily) feed.daily = { ...feed.daily, st: 'done' }; // (the place comes with the next status)
          showResult(client.sim, { won, round, reason, names: client.sim.teams.map((_, t) => name(t + 1)), notRecorded, me: mySeat ? mySeat - 1 : client.vsMe }, {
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
          }, client.stats);
        },
        onError: (code, msg) => {
          error = msg;
          outdated = code === 'version';
          if (code === 'maintenance') error = tt`서버 패치 중: ${td(msg)}`;
          sitOnJoin = false;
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

  /** 1인: who sends the record (the same identity as a room: browser uid, or the account's token and nickname). */
  const soloWho = (): SoloWho => {
    const acct = validAccount();
    return { pid: myPid(), u: myUid(), t: acct?.token, nick: acct?.nick ?? ((store.get('samguk-nick') || '').trim().slice(0, 12) || t('무명')) };
  };
  const soloUrl = `${httpBase(ROOM_SERVER)}/solo/record`;
  let soloRec: SoloRecorder | null = null;
  flushPendingSolo(soloUrl, soloWho); // a 1인 game left unfinished last time: its one record now

  /** Solo practice (local sim): the same result screen when the game ends. 'one' = 1인 (my field only, recorded). */
  let soloWatch: ReturnType<typeof setInterval> | null = null;
  let soloKind: MatchKind | 'free' | 'one' = 'free';
  const soloModeName = (k: typeof soloKind) => (k === 'one' ? t('개인 플레이') : k === 'vs' ? t('경쟁 연습') : k === 'free' ? t('혼자 연습') : k === 'coop4' ? t('4인 협동') : t('2인 협동'));
  /** The local game is over (or quit): its one record (1인), then the summary screen over the board. */
  function endLocal(reason?: string) {
    const s = client.sim;
    const kind = soloKind;
    if (soloWatch) clearInterval(soloWatch);
    soloWatch = null;
    soloRec?.finish();
    soloRec = null;
    if (reason) client.paused = true; // (quit: the game behind the screen stops)
    const back = () => {
      client.stop();
      show(true);
      openFeed();
      render();
    };
    recordsChanged(); // (the records changed: the next look loads again)
    if (kind === 'one') checkNewAchievements(ROOM_SERVER);
    showResult(s, { won: isClear(s), round: s.round, me: 0, reason, modeName: soloModeName(kind) }, { again: () => startSolo(kind), lobby: back }, client.stats);
  }
  let soloStarting = false;
  async function startSolo(kind: MatchKind | 'free' | 'one' = 'free') {
    if (soloStarting) return;
    soloRec?.finish(); // (the game before this one: "한 판 더")
    soloRec = null;
    soloKind = kind;
    // 1인: the server's game token (its seed is the game's; usually kept from the last record's reply, no request)
    soloStarting = true;
    const tk = kind === 'one' ? await takeToken(httpBase(ROOM_SERVER)) : null;
    soloStarting = false;
    onSolo(kind === 'vs' ? 'vs' : kind === 'one' ? 'solo' : 2, tk?.seed);
    if (kind === 'one') soloRec = startSoloRecorder(client, soloUrl, soloWho, tk?.tok);
    if (soloWatch) clearInterval(soloWatch);
    soloWatch = setInterval(() => {
      const s = client.sim;
      if (client.net || (s.phase !== 'won' && s.phase !== 'lost')) return;
      endLocal();
    }, 500);
  }

  function leave() {
    // a local game left while it runs (round 1 or later): the summary first (its record goes out with it)
    if (!session && !client.net && soloWatch && client.sim.round >= 1 && !client.simEnded) return endLocal('quit');
    closeResult();
    soloRec?.finish(); // a 1인 game left: its one record
    soloRec = null;
    // 오늘의 도전 left: my status again once the room has closed the run (a moment after leaving)
    if (session?.link.daily) setTimeout(() => feed.recheck(), 2500);
    partyReset();
    session?.leave();
    session = null;
    client.net = null;
    client.netStarted = false;
    store.set('samguk-room', null, sessionStorage);
    show(true);
    openFeed();
    render();
  }

  /** The room list's tab and filters (this visit only). */
  const view = { tab: 'all', battle: 'all', diff: 'all', state: 'all' };
  /** A room's tab: 1인 (1인 and 축성), 2인 협동, 4인 협동, 2인 경쟁. */
  const tabOf = (r: RoomInfo) => (oneSeat(r.mode) ? 'one' : r.mode === 4 ? 'coop4' : r.mode === 'vs' ? 'vs' : 'coop2');
  /** A free seat to take now: a waiting room, or a running co-op game (경쟁 / 1인 / 축성 games cannot be joined). */
  const joinable = (r: RoomInfo) => r.freeSeats > 0 && !(r.daily && r.daily === feed.day) && (!r.playing || (r.mode !== 'vs' && !oneSeat(r.mode)));
  /** The rows the tab and the filters let through. */
  const listed = () =>
    feed.rooms.filter(
      (r) =>
        (view.tab === 'all' || tabOf(r) === view.tab) &&
        (view.battle === 'all' || (view.battle === 'hex') === (r.mode === 'hex')) &&
        (view.diff === 'all' || (view.diff === 'easy') === !!r.easy) &&
        (view.state === 'all' || (view.state === 'playing') === r.playing),
    );

  /** My avatar in the profile corner (none chosen yet: the nickname's first letter). */
  const avatarFace = () => {
    const id = chosenAvatar();
    return (id && avatarHtml(id, 56)) || `<span class="avnone">${esc((validAccount()?.nick ?? store.get('samguk-nick') ?? '?').slice(0, 1) || '?')}</span>`;
  };

  function renderStatus() {
    const box = root.querySelector<HTMLDivElement>('#roomstatus');
    const status = root.querySelector<HTMLSpanElement>('#feedstatus');
    if (!box || !status) return;
    status.innerHTML = feed.open
      ? t('<span class="good">● 실시간</span> <button id="refeed" class="wbtn lkbtn" title="방 목록 다시 받기"><i class="lkico">↻</i>새로고침</button>')
      : idleStopped
        ? t('갱신 멈춤 (5분 동안 조작 없음) <button id="refeed" class="wbtn">다시 연결</button>')
        : t('<button id="refeed" class="wbtn">상태 보기</button>');
    const re = status.querySelector<HTMLButtonElement>('#refeed');
    if (re)
      re.onclick = () => {
        feed.close(); // 새로고침: a fresh status (the feed sends it on connect)
        openFeed();
      };
    if (feed.maint) {
      // 서버 패치 중: no entering until it is over (the feed pushes the end)
      box.innerHTML = tt`<div class="maintbox" role="status"><b>서버 패치 중</b><p>${esc(td(feed.maint))}</p><p class="dim small">패치가 끝나면 이 화면이 저절로 바뀝니다. 그 뒤에도 안 되면 새로고침해 주세요.</p></div>`;
      return;
    }
    const mk = root.querySelector<HTMLButtonElement>('#mkroom');
    if (mk) mk.disabled = !feed.open;
    renderDaily();
    // the mode tabs: the chosen one marked (also with no room listed) and each tab's room count
    root.querySelectorAll<HTMLButtonElement>('.lmodetabs [data-tab]').forEach((b) => {
      b.classList.toggle('on', b.dataset.tab === view.tab);
      const n = feed.rooms.filter((r) => tabOf(r) === b.dataset.tab || b.dataset.tab === 'all').length;
      const c = b.querySelector('.tabn');
      if (c) c.textContent = n ? String(n) : '';
    });
    if (!feed.open && feed.failed) {
      // the room server cannot be reached: say so, with 다시 시도 (not "loading" forever)
      box.innerHTML = `<div class="lnoconn" role="status"><p>${t('방 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.')}</p><button class="wbtn lretry">${t('다시 시도')}</button></div>`;
      box.querySelector<HTMLButtonElement>('.lretry')!.onclick = () => feed.retry();
      return;
    }
    if (!feed.open && !feed.rooms.length) {
      box.innerHTML = t('<p class="dim">방 상태를 불러오는 중…</p>');
      return;
    }
    if (!feed.rooms.length) {
      box.innerHTML = t('<p class="dim">열린 방이 없어요. 방 만들기로 새 방을 열어 보세요.</p>');
      return;
    }
    // the room table: the tab (mode) and the filters pick the rows; click = that room (a free seat, or watch)
    const rows = listed();
    const total = root.querySelector('#roomtotal');
    if (total) total.textContent = tt`(총 ${feed.rooms.length}개)`;
    box.innerHTML =
      (rows.length
        ? tt`<table class="roomtable"><thead><tr><th class="cno">번호</th><th>모드</th><th class="cbattle">전투 방식</th><th class="ctitle">방 제목</th><th>난이도</th><th class="cnum">인원</th><th>상태</th><th class="chost">방장</th><th></th></tr></thead><tbody>` +
          rows
            .map((r) => {
              const specFull = r.spectators >= NET.maxSpectators && r.freeSeats === 0;
              // today's 오늘의 도전 of another player: no watching until the day turns (its player: the 오늘의 도전 button)
              const locked = !!r.daily && r.daily === feed.day && feed.daily?.room !== r.room;
              const join = joinable(r);
              const label = locked ? t('진행 중') : join ? t('참가') : t('관전'); // 경쟁 / 1인: no joining a running game
              const n = seatsOfMode(r.mode);
              const host = r.names?.find((x) => x) ?? '';
              const hostAt = r.names?.findIndex((x) => x) ?? -1;
              return tt`<tr class="${r.playing ? 'playing' : 'open'}">
                <td class="cno">${r.room}</td>
                <td class="cmode"><b class="rmode ${tabOf(r)}">${td(MODE_NAME[r.mode === 'aug' ? 'aug' : oneSeat(r.mode) ? 'solo' : (r.mode ?? 2)])}</b><small class="rsub">${r.daily ? tt`오늘의 도전 · ${dayLabel(r.daily)}` : tt`방 ${r.room}`} · ${r.seated}/${n}</small></td>
                <td class="cbattle">${r.mode === 'hex' ? t('축성') : t('클래식')}</td>
                <td class="ctitle">${r.daily ? tt`오늘의 도전 · ${dayLabel(r.daily)}` : tt`방 ${r.room}`}</td>
                <td><span class="diffbadge ${r.easy ? 'easy' : 'hard'}">${td(DIFF_NAME(r.easy))}</span></td>
                <td class="cnum">${r.seated}/${n}</td>
                <td><span class="rstatus ${r.playing ? 'warn' : 'good'}">${r.playing ? tt`진행 중${r.round ? tt` ${r.round}R` : ''}` : t('대기 중')}</span></td>
                <td class="chost">${host ? esc(host) + titleTag(r.tis?.[hostAt]) : '<i class="dim">-</i>'}</td>
                <td class="cgo"><button class="wbtn sm rgo ${join ? 'primary' : ''}" data-room="${r.room}" ${specFull || locked ? 'disabled' : ''}>${label}</button></td>
              </tr>`;
            })
            .join('') +
          '</tbody></table>'
        : feed.rooms.length
          ? t('<p class="dim">조건에 맞는 방이 없어요. 필터를 바꾸거나 방을 만들어 보세요.</p>')
          : t('<p class="dim">열린 방이 없어요. 방 만들기로 새 방을 열어 보세요.</p>')) +
      (feed.open2 ? '' : t('<p class="lsmall warn">오늘은 사용량이 많아 한 번에 한 방만 게임할 수 있어요</p>'));
    box.querySelectorAll<HTMLButtonElement>('.rgo').forEach((b) => (b.onclick = () => enter(Number(b.dataset.room))));
  }

  /** One seat: lantern lit (taken) or dark (empty, click to sit). */
  function seatHtml(link: Session['link'], seat: number, now: number): string {
    const p = link.players.find((x) => x.seat === seat);
    const mine = !!p && p.pid === link.pid;
    const host = !!p && p.pid === link.host;
    const free = !p && link.freeSeats(now).includes(seat);
    let state: string;
    if (!p) state = free ? t('눌러서 앉기') : t('지난 판 플레이어 우선');
    else if (!p.online) state = link.daily ? t('연결 끊김 · 5분 안에 돌아오면 이어서') : t('연결 끊김 · 30초 보관');
    else if (host) state = t('방장');
    else state = p.ready ? t('준비 완료') : t('준비 전');
    const left = mine && p.readyBy ? Math.max(0, Math.ceil((p.readyBy - now) / 1000)) : 0;
    const can = p ? mine : free;
    return `<div role="button" tabindex="0" class="lseat ${p ? 'lit' : 'dark'} ${mine ? 'mine' : ''} ${can ? 'can' : ''} ${p?.ready || host ? 'ready' : ''}" data-seat="${seat}" data-pub="${p?.pub ?? ''}"
        title="${p ? (mine ? t('다시 누르면 자리에서 일어나요 · 이름을 누르면 기록') : t('이름을 누르면 기록')) : free ? t('이 자리에 앉기') : ''}">
        <span class="lantern"><img src="${lanternUrl}" alt=""></span>
        <span class="lname">${host ? '<i class="crown">♛</i> ' : ''}${p ? esc(p.nick) + titleTag(p.ti) : t('빈 자리')}<small>${td(SEAT_NAMES[seat])}</small></span>
        <span class="lstate">${state}</span>
        ${left ? tt`<span class="lcount">출진 준비를 눌러 주세요<b>${left}초</b></span>` : ''}
      </div>`;
  }

  function teamHtml(link: Session['link'], team: number, now: number): string {
    const seats = [team + 1];
    const n = link.players.filter((p) => seats.includes(p.seat)).length;
    const title = link.mode === 4 || (soloLike(link.mode) && !link.daily) ? td(SEAT_NAMES[team + 1]) : link.mode === 'hex' ? t('홍군 (내 성)') : link.mode === 'vs' || link.mode === 'solo' ? (team === 0 ? t('홍군 (왼쪽 성)') : t('청군 (오른쪽 성)')) : team === 0 ? t('A팀 · 홍군') : t('B팀 · 청군');
    return `<div class="tcard ${['red', 'blue', 'gold', 'green'][team]}">
        <div class="thead"><b>${title}</b><span>${n}/1</span></div>
        <div class="tseats">${seats.map((s) => seatHtml(link, s, now)).join('')}</div>
      </div>`;
  }

  let warned = 0; // readyBy we already played the 3 s warning for

  function renderRoom() {
    lobbyArt(root);
    root.classList.remove('kitbg'); // (the room itself keeps its own look)
    const link = session!.link;
    const now = Date.now();
    const me = link.me;
    const seated = link.players.length;
    const isHost = link.isHost && !!me;
    const nonHosts = link.players.filter((p) => p.pid !== link.host);
    const allReady = link.players.every((p) => p.online) && nonHosts.every((p) => p.ready);
    const prio = link.priorityUntil > now ? Math.ceil((link.priorityUntil - now) / 1000) : 0;
    const nSeats = link.daily ? 1 : seatsOfMode(link.mode);
    let action: string;
    if (isHost) action = tt`<button id="go" class="hero lgo" ${allReady ? '' : 'disabled'}>출진하기 · ${seated}/${nSeats}명</button>`;
    else if (me) action = `<button id="ready" class="hero lgo ${me.ready ? 'on' : ''}">${me.ready ? t('준비 완료 · 취소하려면 클릭') : t('출진 준비')}</button>`;
    else action = tt`<button class="hero lgo" disabled>출진하기 · ${seated}/${nSeats}명</button>`;
    const hint = isHost
      ? allReady
        ? t('모두 준비되었습니다. 출진하기를 누르세요.')
        : tt`준비 ${nonHosts.filter((p) => p.ready).length}/${nonHosts.length} — 모두 출진 준비를 하면 시작할 수 있어요`
      : me
        ? me.ready
          ? t('방장이 출진하기를 누르면 시작합니다')
          : t('10초 안에 출진 준비를 누르지 않으면 관전으로 바뀌어요')
        : t('빈 자리를 누르면 앉습니다 · 앉지 않으면 관전합니다');
    root.innerHTML = tt`
      <div class="lobbybox">
        <header class="lhead"><h1 class="ltitle">三國志</h1><div class="lsub">방 ${roomNo} · ${link.daily ? t('오늘의 도전') : td(MODE_NAME[link.mode]) + diffBadge(link.easy)}</div></header>
        <div class="lpill">전장 ${link.mode === 4 ? t('4인 협동 맵') : link.mode === 'vs' ? t('경쟁 (각자의 성)') : link.mode === 'solo' ? t('개인 (내 성 하나)') : link.mode === 'aug' ? t('증강 개인 (궁수 장수 하나 + 증강)') : link.mode === 'hex' ? t('축성 (육각 전장)') : t('적벽')} · 플레이어 ${seated}/${nSeats} · 관전 ${link.spectators}/${NET.maxSpectators}${prio ? tt` · 지난 판 플레이어 우선 ${prio}초` : ''}${link.open ? '' : t(' · 연결 중…')}</div>
        ${ONESTORE && !matched ? tt`<p class="lnote roomcode">방 번호 <b>${roomNo}</b> · 친구에게 알려 주세요</p>` : ''}
        ${ONESTORE && matched ? tt`<p class="lnote">${matched.kind === 'coop4' ? tt`함께: <b>${(matched.mates ?? [matched.opp]).map((p) => esc(p.nick)).join(', ')}</b> 님과 4인 협동` : tt`상대: <b>${esc(matched.opp.nick)}</b>${matched.kind === 'vs' ? tt` (점수 ${matched.opp.rating})` : ''}`} · 곧 시작해요</p>` : ''}
        ${note ? `<p class="lnote">${esc(note)}</p>` : ''}
        ${note && lastPlayers.length ? tt`<p class="lsmall">지난 판: ${lastPlayers.map((p) => `<a href="#" class="plink" data-pub="${p.pub}">${esc(p.nick)}</a> <span class="${teamCls(p.seat - 1)}">(${td(SEAT_NAMES[p.seat])})</span>`).join(' · ')}</p>` : ''}
        ${link.daily ? `<p class="lnote ldailynote"><b>${esc(tt`오늘의 도전 · ${dayLabel(link.daily)}`)}</b> · ${esc(t('개인 · 어려움 · 하루 한 판 · 모두 같은 시드'))}</p>` : isHost ? tt`<div class="lhostrow"><div class="lmodes" role="group" aria-label="모드"><span class="dim small">방장: 모드</span>${(['solo', 'aug', 'hex', '2', 'vs', '4'] as const).map((m) => `<button class="wbtn ${String(link.mode) === m ? 'on' : ''}" data-mode="${m}">${td(MODE_NAME[m])}</button>`).join('')}</div><div class="lmodes ldiffroom"><span class="dim small">난이도</span>${diffChips(!!link.easy)}</div></div>` : tt`<p class="dim small ldiffroom">난이도 <b>${td(DIFF_NAME(link.easy))}</b>${link.easy ? t(' · 랭킹 제외') : ''}</p>`}
        ${link.mode === 'vs' ? tt`<p class="lsmall">2인 경쟁: 각자 자기 성을 지키며 같은 웨이브를 막아요. 먼저 성이 무너지는 쪽이 져요. 게임 중에는 관전만 할 수 있어요.${seated < 2 ? t(' <b>혼자 시작하면 연습 판이라 승패가 기록되지 않아요.</b>') : ''}</p>` : ''}
        <div class="lteams ${nSeats === 4 ? 'four' : ''}">${Array.from({ length: nSeats }, (_, t) => teamHtml(link, t, now)).join('')}</div>
        <div class="lactions">${action}<button id="leave" class="wbtn lleave">나가기</button></div>
        <p class="lhint">${hint}</p>
        <div id="roomchat"></div>
        <div id="lmusic"></div>
        <p class="bad">${esc(error)}</p>
        <div class="lrec"><button id="myrec" class="linkbtn">내 기록</button><button id="hof" class="linkbtn">랭킹</button><span>게임 중에도 빈 자리를 누르면 합류 · 3라운드 동안 명령이 없으면 자리가 비워져요</span></div>
      </div>`;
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
    if (link.mode === 'hex') {
      const p = document.createElement('p');
      p.className = 'lsmall';
      p.textContent = t('축성: 긴 육각 전장에서 혼자 성을 지켜요. 적은 위쪽 깃발에서 한 줄로 나와 빈 칸을 따라 아래 성으로 가요. 성벽과 장수는 길을 막아요. 길이 완전히 막히면 적이 가장 가까운 성벽이나 장수를 부숴요. 성벽 10개는 무료예요. 기록은 축성 랭킹에 따로 들어가요.');
      root.querySelector('.lteams')?.before(p);
    }
    // 개인 모드 together: the party's other games (after my game, or watching one): watch another
    if (link.party.length > 1) {
      const p = document.createElement('div');
      p.className = 'lnote lparty';
      p.innerHTML = `<b>${esc(t('일행의 판'))}</b> ${link.party
        .filter((m) => m.room !== roomNo)
        .map((m) => `<button class="wbtn sm" data-watch="${m.room}">${esc(tt`${m.nick} 님의 판`)}</button>`)
        .join(' ')}`;
      p.querySelectorAll<HTMLButtonElement>('[data-watch]').forEach((b) => (b.onclick = () => enter(Number(b.dataset.watch))));
      root.querySelector('.lteams')?.before(p);
    }
    if (link.mode === 'aug') {
      const p = document.createElement('p');
      p.className = 'lsmall';
      p.textContent = t('증강 개인: 궁수 장수 하나만으로 성을 지켜요. 금화·뽑기·합성·강화 없이, 라운드가 끝날 때마다 증강 카드 3장 중 하나를 골라 장수를 키워요. 두 명이 함께 시작하면 판은 각자 따로지만, 오른쪽 절반에 상대의 판이 실시간으로 보여요. 기록은 증강 개인 랭킹에 따로 들어가요.');
      root.querySelector('.lteams')?.before(p);
    }
    if (link.mode === 'solo') {
      const p = document.createElement('p');
      p.className = 'lsmall';
      p.textContent = t('개인: 경쟁 맵에서 내 성 하나를 지켜요 (적 수와 시간은 협동과 같아요). 최대 4명이 함께 시작할 수 있지만 판은 각자 따로예요: 시작하면 한 사람씩 자기 판으로 가고, 게임 중에는 위쪽 칸(홍 청 황 녹)을 눌러 서로의 판을 볼 수 있어요. 기록은 개인 랭킹에 들어가고, 중간에 나가도 그 판이 기록돼요.');
      root.querySelector('.lteams')?.before(p);
    }
    root.querySelectorAll<HTMLButtonElement>('.lmodes button[data-mode]').forEach((b) => {
      b.onclick = () => {
        const mode = modeOfBtn(b.dataset.mode);
        if (link.mode !== mode) link.send({ t: 'mode', mode });
      };
    });
    root.querySelectorAll<HTMLButtonElement>('.ldiffroom [data-diff]').forEach((b) => {
      b.onclick = () => {
        const easy = b.dataset.diff === 'easy';
        if (!!link.easy !== easy) link.send({ t: 'diff', easy });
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
        root.querySelector('#lobbyerr')!.textContent = outdated ? '' : error; // 새 버전: the notice box says it
        root.querySelector<HTMLDivElement>('#reloadbox')!.style.display = outdated ? '' : 'none';
        return renderStatus();
      }
      menuMounted = true;
      // the room select in the title's GPT art (title_bg, panel_frame, logo, the kit buttons and icons)
      const bg = uiArtUrl('title_bg.png');
      root.classList.toggle('kitbg', !!bg);
      if (bg) root.style.setProperty('--lbg', `url("${bg}")`);
      lobbyArt(root);
      const logo = uiArtUrl(logoFile());
      const dock = (id: string, icon: string | undefined, label: string) => `<button id="${id}" class="tile ldock" aria-label="${label}" title="${label}">${icon ? `<img src="${icon}" alt="">` : ''}<span>${label}</span></button>`;
      root.innerHTML = tt`
        <div class="lobbybox kitlobby">
          <header class="lhead">${logo ? tt`<h1 class="ltitle llogo"><img src="${logo}" alt="삼국지(三國志)"></h1>` : '<h1 class="ltitle">三國志</h1>'}</header>
          <div class="lphdr"><span class="lemblem" aria-hidden="true"></span><b>${t('대기실')}</b></div>
          <button id="avatar" class="tile lprof" title="${t('아바타 바꾸기')}"><span class="lav">${avatarFace()}</span><span class="lpname">${validAccount() ? `<b class="acctnick">${esc(validAccount()!.nick)}</b><small class="dim">${t('계정')}</small>` : `<b>${esc(store.get('samguk-nick') || t('손님'))}</b>${store.get('samguk-nick') ? `<small class="dim">${t('손님')}</small>` : ''}`}</span></button>
          <div class="lme">${validAccount() ? tt`<span class="dim small">기록은 계정에 남습니다</span>` : tt`<label>닉네임 (손님) <input id="nick" maxlength="12" value="${esc(store.get('samguk-nick') || '')}" placeholder="닉네임을 적어 주세요"></label>`}<button class="wbtn lavbtn">${t('아바타 바꾸기')}</button></div>
          <div class="lmodetabs" role="tablist">${[['all', t('전체 방')], ['one', t('개인')], ['coop2', t('2인 협동')], ['coop4', t('4인 협동')], ['vs', t('2인 경쟁')]].map(([k, l]) => `<button class="wbtn ltab" role="tab" data-tab="${k}">${l}<b class="tabn"></b></button>`).join('')}</div>
          <button class="wbtn lfbtn">${t('필터')}</button>
          <div class="lpanel">
            <div class="listhead"><b>${t('게임 방 목록')} <small id="roomtotal"></small></b><span class="llegend"><i class="good">●</i> ${t('대기 중 (참가 가능)')} <i class="warn">●</i> ${t('진행 중 (관전 가능)')}</span><span id="feedstatus"></span></div>
            <div class="lfilters">
              <label>${t('전투 방식')} <select class="uisel" data-f="battle"><option value="all">${t('전체')}</option><option value="classic">${t('클래식')}</option><option value="hex">${t('축성')}</option></select></label>
              <label>${t('난이도')} <select class="uisel" data-f="diff"><option value="all">${t('전체')}</option><option value="hard">${t('어려움')}</option><option value="easy">${t('쉬움')}</option></select></label>
              <label>${t('상태')} <select class="uisel" data-f="state"><option value="all">${t('전체')}</option><option value="open">${t('대기 중')}</option><option value="playing">${t('진행 중')}</option></select></label>
            </div>
            <div id="roomstatus" class="roomlist"></div>
            <div class="lmain"><div class="mkroom"><div class="ldaily"><button id="dailygo" class="hero lgo ldailybtn"><b>${t('오늘의 도전')}</b><span id="dailyday"></span></button><span id="dailyst" class="ldailyst"></span></div><button id="mkroom" class="hero lgo">방 만들기</button><button id="quickjoin" class="hero lgo">${t('빠른 참가')}</button>
              <span id="mkpick" hidden><span class="dim small">어떤 게임?</span><button class="wbtn" data-mode="solo">개인</button><button class="wbtn" data-mode="aug">증강 개인</button><button class="wbtn" data-mode="hex">축성</button><button class="wbtn" data-mode="2">2인 협동</button><button class="wbtn" data-mode="4">4인 협동</button><button class="wbtn" data-mode="vs">2인 경쟁</button><button class="linkbtn" data-mode="0">취소</button>
                <span class="ldiff"><span class="dim small">난이도</span>${diffChips(isEasyPref())}<span class="dim small">쉬움은 랭킹에 들어가지 않아요</span></span></span></div></div>
          </div>
          <div class="lside"><button id="solo" class="wbtn lleave wide">혼자 연습 (한 화면에서 두 팀)</button></div>
          ${ONESTORE ? tt`<div class="lquick"><span class="dim small">빠른 매칭</span><button class="wbtn" data-q="coop">2인 협동</button><button class="wbtn" data-q="vs">2인 경쟁</button><button class="wbtn" data-q="coop4">4인 협동</button></div>` : ''}
          <p class="bad" id="lobbyerr" role="alert">${outdated ? '' : esc(error)}</p>
          <div id="reloadbox" class="noticebox" style="display:none"><b>새 버전이 나왔어요</b><p>새로고침하면 바로 이어서 플레이할 수 있어요.</p><button id="reload" class="hero lgo">새로고침</button></div>
          <div class="ltop"><div id="lmusic"></div>
          <div class="lrec ldockrow">${dock('myrec', uiArtUrl('nav_records.png') ?? uiArtUrl('icon_howto.png'), t('내 기록'))}${dock('hof', uiArtUrl('nav_ranking.png') ?? uiArtUrl('icon_ranking.png'), t('랭킹'))}${dock('credits', uiArtUrl('nav_credits.png') ?? uiArtUrl('icon_credits.png'), t('크레딧'))}${ONESTORE ? dock('settings', uiArtUrl('icon_howto.png'), t('옵션')) : ''}${dock('totitle', uiArtUrl('nav_gate.png') ?? kitUrl('icon_exit'), t('대문으로'))}</div></div>
        </div>`;
      root.querySelector<HTMLButtonElement>('#reload')!.onclick = () => location.reload();
      const pick = root.querySelector<HTMLSpanElement>('#mkpick')!;
      const mk = root.querySelector<HTMLButtonElement>('#mkroom')!;
      mk.onclick = () => {
        // all 4 rooms exist: say so, make nothing (the Lobby would refuse too)
        if (feed.rooms.length >= MAX_ROOMS) {
          error = td(ROOMS_FULL);
          root.querySelector('#lobbyerr')!.textContent = error;
          return;
        }
        error = '';
        root.querySelector('#lobbyerr')!.textContent = '';
        if (!mkSheet) mk.hidden = true; // (portrait: the action tiles stay; the picker is a bottom sheet over them)
        pick.hidden = false;
      };
      // portrait phones: 방 만들기 is a bottom sheet - its title and ✕, "게임 방식" (5 tiles), "난이도" (쉬움 / 어려움) and
      // one big 방 만들기 (the mode is chosen first, as in the ONE store / global editions)
      const mkSheet = true; // (portrait phones: a bottom sheet; desktop: the same, as a centred dialog)
      if (mkSheet) {
        pick.classList.add('mksheet');
        pick.insertAdjacentHTML('afterbegin', `<div class="mkhead"><b>${t('방 만들기')}</b><button class="icon mkx" aria-label="${t('닫기')}">✕</button></div><div class="mksec">${t('게임 방식')}</div>`);
        pick.querySelector('.ldiff')?.insertAdjacentHTML('afterbegin', `<div class="mksec">${t('난이도')}</div>`);
        pick.querySelector('.ldiff')?.insertAdjacentHTML('beforeend', `<p class="mknote">${t('쉬움은 랭킹에 반영되지 않아요.')}</p>`);
        pick.querySelector<HTMLButtonElement>('.mkx')!.onclick = () => ((mk.hidden = false), (pick.hidden = true));
      }
      if (DIFF_UI || mkSheet) {
        // OneStore / global: a mode is chosen (shown like the difficulty), then 만들기 makes the room
        let chosen = store.get('samguk-lastmode') || '2';
        const modes = [...pick.querySelectorAll<HTMLButtonElement>('button[data-mode]')].filter((b) => b.dataset.mode !== '0');
        const mark = () => modes.forEach((b) => b.classList.toggle('on', b.dataset.mode === chosen));
        mark();
        const go = document.createElement('button');
        go.className = 'hero lgo lmkgo';
        go.textContent = mkSheet ? t('방 만들기') : t('만들기');
        pick.querySelector('.ldiff')?.after(go);
        go.onclick = () => {
          store.set('samguk-lastmode', chosen);
          mk.hidden = false;
          pick.hidden = true;
          void createRoom(modeOfBtn(chosen));
        };
        modes.forEach((b) => (b.onclick = () => ((chosen = b.dataset.mode!), mark())));
        pick.querySelector<HTMLButtonElement>('button[data-mode="0"]')!.onclick = () => ((mk.hidden = false), (pick.hidden = true));
      } else
        pick.querySelectorAll<HTMLButtonElement>('button[data-mode]').forEach((b) => {
          b.onclick = () => {
            mk.hidden = false;
            pick.hidden = true;
            if (b.dataset.mode === '0') return;
            void createRoom(modeOfBtn(b.dataset.mode));
          };
        });
      musicBox.mount(root.querySelector<HTMLDivElement>('#lmusic'));
      root.querySelector<HTMLButtonElement>('#dailygo')!.onclick = () => void startDaily();
      // the room list: the mode tabs and the filters only change which rows show (the same lobby feed, no request)
      root.querySelectorAll<HTMLButtonElement>('.lmodetabs [data-tab]').forEach((b) => (b.onclick = () => ((view.tab = b.dataset.tab!), renderStatus())));
      root.querySelectorAll<HTMLSelectElement>('.lfilters select[data-f]').forEach((sel) => {
        sel.value = view[sel.dataset.f as 'battle' | 'diff' | 'state'];
        sel.onchange = () => ((view[sel.dataset.f as 'battle' | 'diff' | 'state'] = sel.value), renderStatus());
      });
      // 빠른 참가: the first room in the list (tab and filters) with a seat to take now
      root.querySelector<HTMLButtonElement>('#quickjoin')!.onclick = () => {
        const r = listed().find(joinable) ?? feed.rooms.find(joinable);
        if (r) return enter(r.room);
        error = t('지금 참가할 수 있는 방이 없어요. 방 만들기로 새 방을 열어 보세요.');
        root.querySelector('#lobbyerr')!.textContent = error;
      };
      const phone = () => document.documentElement.classList.contains('phonecam');
      const avatarPick = () =>
        pickAvatar(() => {
          const face = root.querySelector('.lprof .lav');
          if (face) face.innerHTML = avatarFace();
        });
      // phones (landscape): the profile tile opens a small sheet (nickname, 아바타 바꾸기); the 3 filters sit behind 필터
      const meBox = root.querySelector<HTMLDivElement>('.lme')!;
      const filters = root.querySelector<HTMLDivElement>('.lfilters')!;
      root.querySelector<HTMLButtonElement>('#avatar')!.onclick = () => {
        if (!phone()) return avatarPick();
        filters.classList.remove('open');
        meBox.classList.toggle('open');
      };
      meBox.querySelector<HTMLButtonElement>('.lavbtn')!.onclick = () => (meBox.classList.remove('open'), avatarPick());
      const fBtn = root.querySelector<HTMLButtonElement>('.lfbtn')!;
      const markFilters = () => {
        const n = (['battle', 'diff', 'state'] as const).filter((k) => view[k] !== 'all').length;
        fBtn.textContent = n ? `${t('필터')} ${n}` : t('필터');
        fBtn.classList.toggle('on', n > 0);
      };
      fBtn.onclick = () => (meBox.classList.remove('open'), filters.classList.toggle('open'));
      filters.addEventListener('change', markFilters);
      markFilters();
      root.addEventListener('pointerdown', (e) => {
        const tg = e.target as HTMLElement;
        if (meBox.classList.contains('open') && !meBox.contains(tg) && !tg.closest('#avatar')) meBox.classList.remove('open');
        if (filters.classList.contains('open') && !filters.contains(tg) && tg !== fBtn) filters.classList.remove('open');
      });
      {
        // 혼자 연습 joins the action row (방 만들기 · 오늘의 도전 · 빠른 참가 · 혼자 연습)
        const solo = root.querySelector<HTMLButtonElement>('#solo')!;
        solo.title = solo.textContent ?? '';
        solo.textContent = t('혼자 연습');
        root.querySelector('.mkroom')?.append(solo);
      }
      if (phone()) {
        // the list head: 게임 방 목록 on the left, 새로고침 and 필터 side by side at its right end
        root.querySelector('.listhead')?.append(fBtn);
      }
      root.querySelector<HTMLButtonElement>('#credits')!.onclick = showCredits;
      root.querySelector<HTMLButtonElement>('#totitle')!.onclick = () => mountTitle(ROOM_SERVER, () => ((menuMounted = false), render()));
      root.querySelector<HTMLButtonElement>('#myrec')!.onclick = async () => showProfile(ROOM_SERVER, await myPub());
      root.querySelector<HTMLButtonElement>('#hof')!.onclick = () => showHallOfFame(ROOM_SERVER);
      root.querySelectorAll<HTMLButtonElement>('.ldiff [data-diff]').forEach((b) => {
        b.onclick = () => {
          setEasyPref(b.dataset.diff === 'easy');
          root.querySelectorAll<HTMLButtonElement>('.ldiff [data-diff]').forEach((x) => x.classList.toggle('on', x === b));
        };
      });
      root.querySelector<HTMLButtonElement>('#solo')!.onclick = () => {
        feed.close();
        show(false);
        void startSolo();
      };
      root.querySelector<HTMLButtonElement>('#settings')?.addEventListener('click', showSettings);
      // 빠른 매칭 (onestore): the search overlay; a match enters its room, alone meanwhile = a practice game
      root.querySelectorAll<HTMLButtonElement>('.lquick [data-q]').forEach((b) => {
        b.onclick = () => {
          stopMatch?.();
          const nickIn = root.querySelector<HTMLInputElement>('#nick');
          if (nickIn) store.set('samguk-nick', nickIn.value.trim().slice(0, 12) || null);
          stopMatch = quickMatch(root, {
            server: ROOM_SERVER,
            nick: () => store.get('samguk-nick') || '',
            pid: myPid,
            enter: (room, m) => enter(room, m),
            solo: (kind) => {
              show(false);
              void startSolo(kind);
            },
            soloRound: () => (soloWatch && !client.net ? client.sim.round : -1),
            holdSolo: (ms) => (client.holdUntil = ms ? performance.now() + ms : 0),
            stopSolo: () => {
              client.holdUntil = 0;
              if (soloWatch) clearInterval(soloWatch);
              soloWatch = null;
              client.stop();
            },
          }, b.dataset.q as MatchKind);
        };
      });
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
