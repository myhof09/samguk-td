// Room server: up to 4 game rooms made on demand (방 만들기; Durable Objects 'MAIN-apac', 'MAIN-2-apac' ... the Lobby
// keeps the registry: src/net/rooms.ts; an empty room closes after 30 s). A room never runs the
// sim: it keeps the seats (src/net/seats.ts: first click wins, host, 출진 준비, holds), seals ticks on a
// clock, orders and relays commands (lockstep), compares the players' state hashes and keeps the game's
// full command log in memory, so anyone who joins mid-game (spectator or new player) gets seed + log and
// fast-forwards locally. 4 seats, up to 30 spectators. One storage write (the result line) per game.
// Lobby: one Durable Object with the room registry, pushing the rooms' status to browsers on the start screen.
//
// Free-plan numbers: see docs/network.md (one room cannot exceed the daily DO duration).

import { INF } from '../../config/infinite';
import { DurableObject } from 'cloudflare:workers';
import {
  back,
  canStart,
  drop,
  endGame,
  expired,
  hostOf,
  isAfk,
  newBook,
  nextDeadline,
  readyBy,
  roundAtTick,
  RULES,
  seatCount,
  seatOf,
  setEasy,
  setMode,
  setReady,
  sit,
  stand,
  startGame,
  splitParty,
  votePasses,
  alone,
  watchdogReason,
  type SeatBook,
  type DailyRoom,
  afkApplies,
} from '../../src/net/seats';
import { easyField, isMove, modeField, NET, oneSeat, soloLike, PAUSE_NO_MOVE, ROOM_CODE, roomMode, type RoomMode, type EndReason, type ChatLine, type ClientMsg, type LobbyMsg, type LobbyPlayer, type PartyMember, type RoomInfo, type ServerMsg, type TurnCmd } from '../../src/net/protocol';
import { BUILD_ID, isNewerBuild } from '../../src/net/version';
import { addDailyRow, attemptKey, DAILY, DAILY_DAY_KEY, DAILY_HIST_KEY, DAILY_LOST_MSG, DAILY_LOST_USED_MSG, DAILY_VOID_KEY, dailyDecision, dailyRank, dailyRankKey, dailyRowOf, dailySeed, dayKey, voidAttempt, type DailyAttempt, type DailyDay, type DailyRow, type DailyStatus, type DailyVoid } from '../../src/net/daily';
import { achDaily, achDailyWin, achEasy, achGame, achGameOf, achKey, achSpectate, achVsWin, ACH, emptyAch, isSeasonTitle, seasonHolders, titlesOf, titleValid, TITLES_KEY, type AchState } from '../../src/net/achieve';
import { BALANCE, ROSTER } from '../../config/balance';
import { backedGame, leftSoloSummary, detKey, duelMs, duelValue, type GameDetail, type KV, checkClear, type ClearFlag, CLEAR, CLEAR_RULE, emptyHofClear, FLAGS_KEY, hofClearKey, hofClear100Key, myClearRanks, rebuildHofClear, type HofClear, forgetPlayer, agreedSummary, archiveSeason, eligible, emptyHof, gameRecords, hof1Key, hof3Key, hof4Key, hofKey, hofKeyOf, soloGame, SOLO, subProfile, type CoopMode, isSeasonRecordKey, nameKey, PAST_SEASONS_KEY, profileKey, SEASON_KEY, type Hof, type PastSeason, prevSeason, type Profile, pubId, RANK_RULE, rebuildHof, recordGames, myRanks, buildVsAll, emptyHofVs, hofVsKey, myVsRanks, recordVs, vsResults, type HofVs, type VsRow, type EndPlayer, type GameSummary, type PlayerGame, type SeasonInfo, validSummary, RECORDS, type RankName, type HofRow, updateHof, updateHofClear, raiseVerifiedBest, raiseVerifiedGame } from '../../src/net/records';
import { budgetKey, gameGbs, secondRoomOpen } from '../../src/net/budget';
import { afterCloseAsk, createRefusal, dueToClose, EMPTY_CLOSE_MS, freeSlot, MAX_ROOMS, mayStart, needsVerify, newRoom, nextCloseAt, reportDue, roomList, roomWakeAction, ROOMS_FULL, staleEmpty, takeVerify, withEmptySince, type Rooms } from '../../src/net/rooms';
import { accountKey, FailLimiter, logIn, makeToken, NICK_RE, signUp, tokenSecret, verifyToken, type Account } from '../../src/net/accounts';
import { lolcastLogIn, readNickname, verifyIdToken } from '../../src/net/lolcast';
import type { Command } from '../../src/sim';
import { group4, MATCH, offerReady, pairs, type MatchClientMsg, type MatchKind, type MatchServerMsg, type Waiter } from '../../src/net/match';
import { GLOBAL, LOLCAST_LOGIN, ONESTORE } from '../../src/edition';
import { issueToken, packLog, verifyToken as verifyGameToken, type Claim, type LogEntry, type VerifyEntry } from '../../src/net/replay';
import { cleanNick } from '../../src/net/nickfilter';
import { GLOBAL_DAILY, GLOBAL_LIMITS, RATE_LIMITED_MSG, RateLimiter } from '../../src/net/ratelimit';

/** A room with no game and nobody seated (only spectators) closes after this. */
const SPEC_ONLY_MS = 60_000;
/** 랭킹: how long a ranking key read stays in the Lobby's memory, and a list (no ?me) at the edge (2026-12-10). */
const HOF_MEM_MS = 90_000;

interface Env {
  ROOM: DurableObjectNamespace<Room>;
  LOBBY: DurableObjectNamespace<Lobby>;
  MATCH: DurableObjectNamespace<Match>; // (the onestore edition: matchmaking)
  ADMIN_SECRET?: string; // Worker secret (wrangler secret put): admin actions (scripts/season.mjs); never logged
  DEV_LAN?: string; // local dev only (`wrangler dev --var DEV_LAN:1`): pages from this machine's LAN address (a phone on the Wi-Fi) are let in; never set on a deployed Worker
}

/** `Authorization: Bearer <ADMIN_SECRET>`, compared in constant time; no secret configured = no admin. */
function isAdmin(req: Request, env: Env): boolean {
  const want = env.ADMIN_SECRET;
  const got = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  if (!want || got.length !== want.length) return false;
  const enc = new TextEncoder();
  return crypto.subtle.timingSafeEqual(enc.encode(got), enc.encode(want));
}

const TPS = 20;
const RESTART_AFTER_MS = 10_000; // an object restarts onto a newer build only if it is older than this (no restart loop)
const DUEL_CMDS = new Set(['duelPlace', 'duelStart', 'duelDecline']); // 일기토 (1인 rooms: the client's sim leads; 2인 / 4인: CMD_TYPES)
const CMD_TYPES = new Set(['draw', 'place', 'store', 'merge', 'keep', 'sell', 'upgrade', 'mergeTier', 'refund', 'deposit', 'withdraw', 'wall', 'unwall', 'mythPick', 'duelPlace', 'duelStart', 'duelDecline', 'augGen', 'augPick', 'augReroll', 'augTarget', 'augWish', 'augUp', 'augBuy']); // (일기토: 2인 / 4인 too from 2026-11-20) // (wall / unwall: 축성; myth*: 신화)
const ORIGINS = [/^https:\/\/([a-z0-9-]+\.)?samguk-td(-one|-global)?\.pages\.dev$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
  // the global edition only: its itch.io embed (the game runs in an iframe from *.itch.zone / *.hwcdn.net; itch.io pages)
  ...(GLOBAL ? [/^https:\/\/([a-z0-9-]+\.)*(itch\.zone|hwcdn\.net)$/, /^https:\/\/([a-z0-9-]+\.)?itch\.io$/] : []),
  // and PLiCy's pages (docs/plicy.md; the loader's game runs from its own origin, so this is only for a direct request from PLiCy)
  ...(GLOBAL ? [/^https:\/\/([a-z0-9-]+\.)?plicy\.net$/] : []),
]; // (web, onestore and global sites)
/** An allowed page origin: the sites, localhost; in local dev (env.DEV_LAN) also a private LAN address (a phone testing
 *  the dev server on the Wi-Fi, http://192.168.x.x:5190). */
const LAN = /^http:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/;
const okOrigin = (origin: string, env: Env) => ORIGINS.some((r) => r.test(origin)) || (env.DEV_LAN === '1' && LAN.test(origin));
const GUEST = GLOBAL ? 'Guest' : '무명'; // a nickname that is empty (or, in the global edition, not allowed)

// ---------------------------------------------------------------- 1인 기록 검증 (src/net/replay.ts, scripts/verify.ts)
/** A 1인 game's replay data from the room (its seed and sealed commands) or the client (token seed, packed log). */
type ReplayData = { src: 'solo' | 'room'; t0: number; build: string; roster: number; seed: number; easy: boolean; daily?: true; aug?: true; ticks: number; log: string | [number, Command][]; lv?: number }; // lv: the log's version (2: stamped with the input clock, 일기토)
interface PendingRow { id: string; pub: string; mode: CoopMode; season: number; at: number; daily?: string } // daily: a 오늘의 도전 game (its day)
interface VerifyLog { id: string; pub: string; nick: string; season: number; ok: boolean; why: string; at: number }
const VPEND_KEY = 'vpend'; // PendingRow[]: ranking candidates waiting for the offline check
const VRES_KEY = 'vres'; // VerifyLog[]: the last checks
const VPEND_MAX = 2000; // waiting at most (the oldest go)
const SOLO_MAX_LOG = 400_000; // characters of a packed input log
const SOLO_MAX_BODY = 450_000;
/** The tabs a candidate is judged by (every edition shows the web's rankings): 평균 피해량 (+ 정복 시간 / 110R 클리어
 *  by the clear itself). */
const CAND_TABS: RankName[] = GLOBAL ? ['avg', 'round'] : ['avg']; // (the global edition also shows 최고 라운드)
/** The room's command log -> packed text (the same as the client's: no seat, tick deltas, deflate-raw, base64). */
function packLogServer(log: [number, Command][]): Promise<string> {
  return packLog(log.map(([t, c]) => {
    const { seat: _seat, ...rest } = c as Command & { seat?: number };
    return [t, rest as LogEntry[1]];
  }));
}
const teamOf = (seat: number) => seat - 1; // one player per team (2인용 2 teams, 4인용 4)

// Objects live in Asia-Pacific (players are in Korea): a location hint only applies when an object is first created,
// so they have new names. The old Lobby ('main', SJC) keeps its data as a backup; the new one copies it on first start.
const APAC = { locationHint: 'apac' } as const;
const LOBBY_NAME = 'main-apac';
const OLD_LOBBY_NAME = 'main';
const lobbyOf = (env: Env) => env.LOBBY.get(env.LOBBY.idFromName(LOBBY_NAME), APAC);
const matchOf = (env: Env) => env.MATCH.get(env.MATCH.idFromName('match-apac'), APAC);
// 방 1-MAX_ROOMS: objects of the same class (made on demand: src/net/rooms.ts). An object is placed for good near its first
// request (within the hint's region): every request must come through the site's /api (Seoul edge), never the
// workers.dev host (served from LAX: 방 3 / 방 4 landed in Osaka / Singapore that way, so they have new names).
const ROOM_NAMES = ['', `${ROOM_CODE}-apac`, `${ROOM_CODE}-2-apac`, `${ROOM_CODE}-3-seoul`, `${ROOM_CODE}-4-seoul`];
// (rooms past 4: ROOM_CODE-<n>-seoul; the onestore edition's own Worker has its own namespaces: the same names there are other objects)
const roomName = (no: number) => (no >= 1 && no < ROOM_NAMES.length ? ROOM_NAMES[no] : no > 4 && no <= MAX_ROOMS ? `${ROOM_CODE}-${no}-seoul` : ROOM_NAMES[1]);
const roomOf = (env: Env, no: number) => env.ROOM.get(env.ROOM.idFromName(roomName(no)), APAC);
const roomParam = (v: string | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= MAX_ROOMS ? n : 1;
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    // admin (scripts/season.mjs, scripts/backup-lobby.mjs): the lobby's storage as JSON, or end the season
    if (url.pathname === '/admin/export' || url.pathname === '/admin/season/end' || url.pathname === '/admin/season/wipe' || url.pathname === '/admin/maintenance' || url.pathname === '/admin/forget' || url.pathname === '/admin/flags' || url.pathname === '/admin/hide' || url.pathname === '/admin/verify/pending' || url.pathname === '/admin/verify/result' || url.pathname === '/admin/daily/reset' || url.pathname === '/admin/daily/remove' || url.pathname === '/admin/daily/voids') {
      if (!isAdmin(req, env)) return new Response('forbidden', { status: 403 });
      // 오늘의 도전: give a player's run back (logged), and the list of runs given back (by the server or the admin)
      if (url.pathname === '/admin/daily/reset' && req.method === 'POST') {
        const b = (await req.json().catch(() => ({}))) as { who?: unknown; day?: unknown; why?: unknown };
        const who = String(b.who ?? '').trim();
        const day = String(b.day ?? '').trim();
        if (!who || (day && !/^\d{4}-\d{2}-\d{2}$/.test(day))) return Response.json({ error: 'who (nickname or id) and an optional day YYYY-MM-DD' }, { status: 400 });
        return Response.json(await lobbyOf(env).dailyReset(who, day, String(b.why ?? '')));
      }
      if (url.pathname === '/admin/daily/remove' && req.method === 'POST') {
        const b = (await req.json().catch(() => ({}))) as { pub?: unknown; day?: unknown; at?: unknown };
        const day = String(b.day ?? '');
        if (!b.pub || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return Response.json({ error: 'pub and day YYYY-MM-DD' }, { status: 400 });
        return Response.json(await lobbyOf(env).dailyRemove(day, String(b.pub), typeof b.at === 'number' ? b.at : undefined));
      }
      if (url.pathname === '/admin/daily/voids' && req.method === 'GET') return Response.json(await lobbyOf(env).dailyVoids(), { headers: { 'Cache-Control': 'no-store' } });
      if (url.pathname === '/admin/maintenance' && req.method === 'POST') {
        const b = (await req.json().catch(() => ({}))) as { on?: boolean; msg?: string };
        const msg = b.on ? String(b.msg || '서버 패치 중입니다. 잠시 후 다시 접속해 주세요').slice(0, 120) : '';
        await lobbyOf(env).setMaintenance(msg);
        if (ONESTORE) await matchOf(env).setMaintenance(msg);
        // players in a game get a notice: their game goes on (no new game starts until the patch is over)
        if (msg) for (const n of await lobbyOf(env).roomNumbers()) await roomOf(env, n).notice('곧 서버 패치가 있습니다. 지금 게임은 계속할 수 있어요 (새 게임은 패치 뒤에)').catch(() => {});
        return Response.json({ maintenance: msg || null });
      }
      // flagged round-100 clears (too fast: not counted, or close to the floor: counted), newest first
      if (url.pathname === '/admin/flags' && req.method === 'GET') return Response.json(await lobbyOf(env).clearFlags(), { headers: { 'Cache-Control': 'no-store' } });
      if (url.pathname === '/admin/export' && req.method === 'GET') return Response.json(await lobbyOf(env).exportAll(), { headers: { 'Cache-Control': 'no-store' } });
      // 기록 검증: hide / show a player in one mode's rankings (the data stays), the ranking candidates waiting for the
      // offline check (scripts/verify.ts), and its results
      if (url.pathname === '/admin/hide' && req.method === 'POST') {
        const b = (await req.json().catch(() => ({}))) as { pub?: unknown; mode?: unknown; season?: unknown; why?: unknown; on?: unknown };
        const mode = Number(b.mode);
        if (typeof b.pub !== 'string' || ![1, 2, 4].includes(mode)) return Response.json({ error: 'pub and mode (1, 2, 4) are required' }, { status: 400 });
        return Response.json(await lobbyOf(env).hidePlayer(b.pub, mode as CoopMode, b.season === undefined ? undefined : Number(b.season), String(b.why ?? '관리자'), b.on !== false));
      }
      if (url.pathname === '/admin/verify/pending' && req.method === 'GET') return Response.json(await lobbyOf(env).verifyPending(), { headers: { 'Cache-Control': 'no-store' } });
      if (url.pathname === '/admin/verify/result' && req.method === 'POST') {
        const b = (await req.json().catch(() => [])) as { id?: unknown; ok?: unknown; why?: unknown; old?: unknown }[];
        if (!Array.isArray(b)) return Response.json({ error: 'a list of {id, ok, why, old?}' }, { status: 400 });
        return Response.json(await lobbyOf(env).verifyResult(b.filter((x) => typeof x?.id === 'string').map((x) => ({ id: String(x.id), ok: x.ok === true, why: String(x.why ?? ''), ...(x.old === true ? { old: true as const } : {}) }))));
      }
      if (url.pathname === '/admin/season/end' && req.method === 'POST') {
        // optional { to: N }: the next season's number (the onestore server jumps 0 -> 3 to match the web numbering)
        const b = (await req.json().catch(() => ({}))) as { to?: unknown };
        const to = b.to === undefined ? undefined : Number(b.to);
        if (to !== undefined && !(Number.isInteger(to) && to >= 1)) return Response.json({ error: 'to must be 1 or more' }, { status: 400 });
        return Response.json(await lobbyOf(env).endSeason(to));
      }
      // 삭제 요청 (the privacy policy): one player's records, name and ranking rows, and their nickname in the rooms' results
      if (url.pathname === '/admin/forget' && req.method === 'POST') {
        const b = (await req.json().catch(() => ({}))) as { nick?: unknown };
        const nick = String(b.nick ?? '').trim();
        if (!nick) return Response.json({ error: 'nick is required' }, { status: 400 });
        const lobby = await lobbyOf(env).forget(nick);
        let rooms = 0;
        for (let n = 1; n <= MAX_ROOMS; n++) rooms += await roomOf(env, n).forgetNick(nick).catch(() => 0);
        return Response.json({ ...lobby, roomResults: rooms });
      }
      if (url.pathname === '/admin/season/wipe' && req.method === 'POST') {
        const b = (await req.json().catch(() => ({}))) as { season?: unknown };
        const no = Number(b.season);
        if (!Number.isInteger(no) || no < 1) return Response.json({ error: 'season must be 1 or more' }, { status: 400 });
        return Response.json(await lobbyOf(env).wipeSeason(no));
      }
      return new Response(null, { status: 405 });
    }
    const room = url.pathname === '/room';
    const lobby = url.pathname === '/lobby';
    const match = ONESTORE && url.pathname === '/match';
    // records: one profile, a name search or the hall of fame (GET, one or two storage reads each);
    // accounts: sign-up / log-in / 롤캐 계정 (POST JSON); 방 만들기 (POST {mode})
    const post = url.pathname === '/account/signup' || url.pathname === '/account/login' || url.pathname === '/account/lolcast' || url.pathname === '/create' || url.pathname === '/solo/record' || url.pathname === '/title';
    if (url.pathname === '/profile' || url.pathname === '/hof' || url.pathname === '/find' || url.pathname === '/game' || url.pathname === '/solo/token' || url.pathname === '/ach' || url.pathname === '/daily' || post) {
      const origin = req.headers.get('Origin') ?? '';
      const cors: Record<string, string> = okOrigin(origin, env)
        ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, X-Samguk-U, X-Samguk-T' }
        : {};
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (req.method !== (post ? 'POST' : 'GET')) return new Response(null, { status: 405, headers: cors });
      if (post && origin && !cors['Access-Control-Allow-Origin']) return new Response('forbidden', { status: 403 });
      if (!LOLCAST_LOGIN && url.pathname === '/account/lolcast') return new Response(JSON.stringify({ error: 'not available' }), { status: 404, headers: { 'Content-Type': 'application/json', ...cors } }); // (롤캐 login: the web edition only)
      const res = url.pathname === '/account/lolcast' ? await lolcast(req, env) : await lobbyOf(env).fetch(req);
      if (url.pathname === '/game' && res.status === 200) {
        // 게임 상세 never changes once written: kept a year at the edge and in the browser (none yet: 5 minutes)
        const body = await res.text();
        const own = res.headers.get('Cache-Control'); // (today's 오늘의 도전: no-store)
        return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': own ?? (body === 'null' ? 'public, max-age=300' : 'public, max-age=31536000, immutable'), ...cors } });
      }
      // 오늘의 도전 ranking: the edge may keep it a little while (its own Cache-Control); a ranking list without "me" (the
      // same for everyone): HOF_MEM_MS at the edge (functions/api); everything else: never
      const hofList = url.pathname === '/hof' && res.ok && !url.searchParams.get('me');
      const keep = url.pathname === '/daily' && res.ok ? res.headers.get('Cache-Control') : hofList ? `public, max-age=${HOF_MEM_MS / 1000}` : null;
      return new Response(res.body, { status: res.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': keep ?? 'no-store', ...cors } });
    }
    if (!room && !lobby && !match) return new Response('samguk-td room server', { status: 404 });
    const where = room && url.searchParams.get('where') === '1'; // diagnostics (Room.fetch): where the room runs
    if (!where && req.headers.get('Upgrade') !== 'websocket') return new Response('websocket only', { status: 426 });
    const origin = req.headers.get('Origin');
    if (origin && !okOrigin(origin, env)) return new Response('forbidden', { status: 403 });
    if (lobby) return lobbyOf(env).fetch(req);
    if (match) return matchOf(env).fetch(req);
    return roomOf(env, roomParam(url.searchParams.get('room'))).fetch(req);
  },
};

/**
 * 롤캐 계정으로 시작: {idToken} (the chat's Firebase ID token) -> our session token. Here, not in the Lobby object:
 * Google's keys (fetched only when their Cache-Control max-age has passed) and one read-only Firestore GET of the
 * chat nickname, then one Lobby call (2 storage reads, a write only when new / changed). Never logs the token.
 */
async function lolcast(req: Request, env: Env): Promise<Response> {
  const body = (await req.json().catch(() => ({}))) as { idToken?: unknown };
  const idToken = typeof body.idToken === 'string' ? body.idToken : '';
  const uid = idToken && (await verifyIdToken(idToken, fetch));
  if (!uid) return Response.json({ error: '롤캐 로그인을 확인하지 못했어요. 다시 시도해 주세요' }, { status: 401 });
  const nick = await readNickname(uid, idToken, fetch);
  return Response.json(await lobbyOf(env).lolcast(uid, nick));
}

/** Per-socket state (survives hibernation; the seat fields rebuild the seat book after a wake-up). */
interface Att {
  pid: string;
  nick: string;
  joined: number;
  x2: boolean;
  lastChat: number;
  inGame?: boolean; // connected while a game ran (watchdog: a game lost with the object's memory)
  ti?: string; // the player's title (업적), looked up when they connected
  seat: number;
  seatedAt: number;
  ready: boolean;
  pub: string; // public profile id (hash of the browser's secret id)
  room?: number; // 1-4 (the object does not know its name after a wake-up)
  mode?: 4 | 'vs' | 'solo' | 'hex' | 'aug'; // the room's mode (4인용 / 2인 경쟁 / 1인 / 축성), rebuilt after a wake-up
  easy?: true; // the room's 난이도 쉬움, rebuilt after a wake-up
  joinRound?: number; // the round they sat down in the running game (records: from the start only)
  dly?: DailyRoom; // the room's 오늘의 도전, rebuilt after a wake-up
  own?: string; // 개인 모드 together: the member this room was made for (until its game starts), rebuilt after a wake-up
  pt?: PartyMember[]; // 개인 모드 together: every member's game, rebuilt after a wake-up
}

interface Pending {
  tick: number;
  seq: number;
  cmd: Command;
}

export class Room extends DurableObject<Env> {
  private book: SeatBook = newBook();
  private loaded = false; // book rebuilt from the sockets after a wake-up
  private seed = 0;
  private tickF = 0;
  private upTo = -1;
  private last = 0;
  private speed = NET.speedBase;
  private paused = false;
  private pausedBy = '';
  private pausedByPid = '';
  private pauseUntil = 0;
  private pausedAt = 0;
  private pausedMs = 0; // this game's finished pauses: not game time (the watchdog's limit, the 1인 clock)
  // only while a game runs and nobody who sends heartbeats is online (dropped players' 30 s hold, the empty-room
  // grace): keeps the object awake so the game is not lost; billed, but only then
  private keepAwake: ReturnType<typeof setInterval> | null = null;
  private roomNo = 1; // 방 1-4
  private msgs = 0; // messages handled during the current game (duration estimate for the daily budget)
  private awakeMs = 0; // time the current game kept the object awake on purpose (keepAwake)
  private awakeSince = 0;
  private lastRound = -1; // the round last reported to the lobby
  private deadlineTimer: ReturnType<typeof setTimeout> | null = null;
  private specOnlyTimer: ReturnType<typeof setTimeout> | null = null; // only spectators here: closeSpecOnly
  private pending: Pending[] = [];
  private seq = 0;
  private log: TurnCmd[] = []; // every sealed command of the current game (late join, reconnect)
  private hashes = new Map<number, Map<string, string>>();
  private resyncing = false;
  // late joiners: the latest snapshot the other seated players' hashes confirmed (memory only), one waiting for its
  // confirmation, and the latest tick every seated player agreed on
  private snap: { tick: number; data: string } | null = null;
  private snapWaiting: { tick: number; h: string; data: string } | null = null;
  private agreed: { tick: number; h: string } | null = null;
  private emptySince = 0;
  private lastReport: RoomInfo | null = null; // what the Lobby was last told, and when
  private lastReportAt = 0;
  private chat: ChatLine[] = [];
  private startedAt = 0;
  private r1At = 0; // when round 1 started (the first sealed tick past the prep): 정복 시간 counts from it
  private conqAt = 0; // 무한도전: when round 111 was first reported (110 cleared): 정복 시간 counts to it
  private lastProgressAt = 0;
  private lastCmd = new Map<string, number>(); // pid -> sealed tick of the player's last command (AFK)
  private afkUntil = new Map<string, number>(); // pid -> AFK warning deadline
  private surrender = new Map<string, number>(); // pids voting to surrender -> when (votes clear after 15 s)
  private nextVotes = new Set<string>(); // pids voting for 다음 웨이브 (reset when a round starts)
  private surrendered = false; // the room sealed a surrender: the game's end is a surrender
  private reported = 0; // the round the seated players report (rounds can end early: the room has no sim)
  private reports = new Map<string, GameSummary>(); // end-of-game summaries by pid (records; 2 must agree)
  private sumWait: (() => void) | null = null;
  private newerSeen = false; // a client of a later deploy came while a game ran: restart once the game is over
  private bornAt = Date.now(); // a restarted object still on the old code (the deploy not everywhere yet) restarts no more
  private dailyStarting = false; // 오늘의 도전: its start is being counted by the Lobby (dailyStart)

  private get started() {
    return this.book.started;
  }

  /** The seat book lives in memory; after a hibernation wake-up it is rebuilt from the sockets (between games). */
  private load() {
    if (this.loaded) return;
    this.loaded = true;
    this.roomNo = this.online().find((a) => a.room)?.room ?? this.roomNo;
    this.book = newBook();
    const m = this.online().find((a) => a.mode)?.mode;
    if (m) this.book.mode = m;
    if (this.online().some((a) => a.easy)) this.book.easy = true;
    const dly = this.online().find((a) => a.dly)?.dly;
    if (dly) this.book.daily = dly;
    const own = this.online().find((a) => a.own)?.own;
    if (own) this.book.owner = own;
    const pt = this.online().find((a) => a.pt)?.pt;
    if (pt) this.book.party = pt;
    for (const a of this.online())
      if (a.seat) this.book.seats.push({ pid: a.pid, nick: a.nick, seat: a.seat, seatedAt: a.seatedAt, ready: a.ready, goneAt: 0, pauses: 0, inGame: false, pub: a.pub, joinRound: a.joinRound ?? 0 });
  }

  /** Mirror the book into the socket attachments (hibernation) and re-arm the deadline timer. */
  private sync() {
    for (const w of this.sockets()) {
      const a = this.att(w);
      if (!a?.pid) continue;
      const s = seatOf(this.book, a.pid);
      if ((s?.seat ?? 0) !== a.seat || (s?.ready ?? false) !== a.ready || (s?.joinRound ?? 0) !== (a.joinRound ?? 0))
        this.update(w, { seat: s?.seat ?? 0, seatedAt: s?.seatedAt ?? 0, ready: s?.ready ?? false, joinRound: s?.joinRound ?? 0 });
    }
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    this.deadlineTimer = null;
    const next = nextDeadline(this.book, Date.now());
    if (next) this.deadlineTimer = setTimeout(() => this.sweep(), Math.max(0, next - Date.now()) + 30);
    // no game and nobody seated, only spectators: after SPEC_ONLY_MS they go back to the room list (closeSpecOnly)
    const specOnly = !this.started && this.book.seats.length === 0 && this.sockets().length > 0;
    if (!specOnly && this.specOnlyTimer) (clearTimeout(this.specOnlyTimer), (this.specOnlyTimer = null));
    else if (specOnly && !this.specOnlyTimer) this.specOnlyTimer = setTimeout(() => this.closeSpecOnly(), SPEC_ONLY_MS);
  }

  /** Only spectators for SPEC_ONLY_MS (no game, nobody seated): everyone back to the room list, and the room closes
   *  as an empty room does (armEmpty). */
  private closeSpecOnly() {
    this.specOnlyTimer = null;
    this.load();
    if (this.started || this.book.seats.length > 0) return;
    for (const w of this.sockets()) {
      this.send(w, { t: 'err', code: 'gone', msg: '플레이어가 없어 방이 닫혔어요. 방 목록에서 다시 골라 주세요' });
      try {
        w.close(4006, 'gone');
      } catch {
        /* already closed */
      }
    }
    console.log(`room ${this.roomNo}: spectators only, closed`);
    setTimeout(() => void this.armEmpty(), 2000);
  }

  /** Ready deadlines (-> spectator), holds of dropped players, the end of the post-game priority. */
  private sweep() {
    this.load();
    for (const { pid, why } of expired(this.book, Date.now())) {
      if (why === 'gone') this.vsLeave(pid); // 2인 경쟁: gone for 30 s = a loss
      stand(this.book, pid);
      this.lastCmd.delete(pid);
      this.afkUntil.delete(pid);
      this.surrender.delete(pid);
      const w = this.socketOf(pid);
      if (w && why === 'ready') this.send(w, { t: 'reject', reason: '출진 준비를 누르지 않아 관전으로 바뀌었어요' });
      this.nextVotes.delete(pid);
    }
    this.checkVotes();
    this.sync();
    this.recomputeSpeed();
    this.changed();
  }

  // ---------------------------------------------------------------- connect

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    // diagnostics: where this object runs (Cloudflare colo of its outgoing requests) and the caller's edge
    if (url.searchParams.get('where') === '1') {
      const trace = await (await fetch('https://www.cloudflare.com/cdn-cgi/trace')).text();
      const colo = /colo=(\w+)/.exec(trace)?.[1] ?? '?';
      this.load();
      return Response.json({ room: colo, edge: (req as Request & { cf?: { colo?: string } }).cf?.colo ?? '?', started: this.started, seated: this.book.seats.length, sockets: this.sockets().length });
    }
    this.load();
    const pid = (url.searchParams.get('pid') || crypto.randomUUID()).slice(0, 40);
    this.roomNo = roomParam(url.searchParams.get('room'));
    // a client of a later deploy: this object still runs the code it started with (Cloudflare keeps an object in use
    // on its old code). No game: restart now onto the new code (the sockets drop, everyone reconnects; older clients
    // are then told to reload). A game: it plays on here; the restart follows its end.
    if (isNewerBuild(url.searchParams.get('v') ?? '', BUILD_ID)) {
      this.newerSeen = true;
      if (!this.started && Date.now() - this.bornAt > RESTART_AFTER_MS) {
        console.log(`room ${this.roomNo}: a newer build connected, restarting onto it (was ${BUILD_ID})`);
        this.ctx.abort('newer build');
      }
    }
    const fresh = !this.started && this.sockets().length === 0; // nobody here yet: the mode comes from 방 만들기
    let nick = cleanNick(url.searchParams.get('nick') || '', GUEST);
    let pub = await pubId((url.searchParams.get('u') || '').slice(0, 64) || pid);
    // an account (signed token): its nickname and records; a guest using an account's nickname gets a "~" in front.
    // ONE lobby call (2026-12-10, usage): the account check and the room's entry (patch notice, mode, 오늘의 도전 ...)
    const holder0 = seatOf(this.book, pid);
    const entered = await lobbyOf(this.env)
      .enter((url.searchParams.get('t') || '').slice(0, 400), nick, this.roomNo, holder0?.pub, pub, !this.started && !this.dailyStarting)
      .catch(() => null);
    const who = entered?.who ?? null;
    if (who) {
      nick = who.nick;
      if (who.pub) pub = who.pub;
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);

    // same person reconnecting (other tab / dropped socket): replace the old socket
    let prev: Att | undefined;
    for (const w of this.sockets()) {
      if (w === server) continue;
      const a = this.att(w);
      if (a?.pid === pid) {
        prev = a;
        this.update(w, { pid: '' }); // the old socket no longer counts
        w.close(4001, 'replaced');
      }
    }
    let holder = seatOf(this.book, pid);
    // 서버 패치 중: nobody comes into an idle room (no new games); a running game keeps its players and spectators
    // (they may reconnect) until it ends or a deploy ends it. One lobby call: the patch notice and the room's entry.
    const adm: { maint: string; exists: boolean; mode: RoomMode; easy: boolean; ti?: string; daily?: DailyRoom; lost?: boolean; owner?: string; party?: PartyMember[] } = entered?.adm ?? { maint: '', exists: true, mode: roomMode(this.book.mode), easy: !!this.book.easy };
    // 오늘의 도전 lost by this room (a deploy or restart, a crash: the memory went): back to the start screen
    if (adm.lost !== undefined) {
      this.send(server, { t: 'err', code: 'daily', msg: adm.lost ? DAILY_LOST_MSG : DAILY_LOST_USED_MSG });
      server.close(4007, 'daily');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (adm.maint && !this.started) {
      this.send(server, { t: 'err', code: 'maintenance', msg: adm.maint });
      server.close(4005, 'maintenance');
      return new Response(null, { status: 101, webSocket: client });
    }
    // a closed room (old link, reload after it emptied): back to the room list; a running game keeps its room
    if (!adm.exists && !this.started) {
      this.send(server, { t: 'err', code: 'gone', msg: '방이 닫혔어요. 방 목록에서 다시 골라 주세요' });
      server.close(4006, 'gone');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (fresh) (setMode(this.book, adm.mode), setEasy(this.book, !!adm.easy));
    // 개인 모드 together: a member's own room (only they sit until it starts) and the party's games (넘겨 보기)
    if (fresh && adm.owner && !this.started) this.book.owner = adm.owner;
    if (adm.party && !this.book.party) this.book.party = adm.party;
    // 오늘의 도전: 1인 어려움 on the day's seed, its one player (kept in every socket's attachment for a wake-up)
    if (adm.daily && !this.book.daily) {
      this.book.daily = adm.daily;
      setMode(this.book, 'solo');
      setEasy(this.book, false);
    }
    // its player back after a crash (another tab: another pid): the held seat is theirs again
    const d = this.book.daily;
    if (d && pub === d.owner) {
      const s = this.book.seats.find((x) => x.pub === pub);
      if (s && s.pid !== pid && s.goneAt) {
        this.lastCmd.set(pid, this.lastCmd.get(s.pid) ?? this.upTo);
        this.lastCmd.delete(s.pid);
        s.pid = pid;
        holder = s;
      }
    }
    // today's 오늘의 도전: no spoilers, only its player comes in (watching opens when the day turns)
    if (d && pub !== d.owner && dayKey(Date.now(), GLOBAL) === d.day) {
      this.send(server, { t: 'err', code: 'daily', msg: '오늘의 도전 · 진행 중' });
      server.close(4007, 'daily');
      return new Response(null, { status: 101, webSocket: client });
    }
    // another build: refuse (protocol / sim must match), except a player of the running game (keeps playing it)
    const v = url.searchParams.get('v') ?? '';
    if (v !== BUILD_ID && !(holder && this.started)) {
      if (isNewerBuild(v, BUILD_ID)) this.send(server, { t: 'err', code: 'oldroom', msg: '이 방은 이전 버전으로 게임 중이에요. 이 게임이 끝나면 들어올 수 있어요 (다른 방을 이용하거나 방을 만들어 주세요)' });
      else this.send(server, { t: 'err', code: 'version', msg: '새 버전이 있습니다. 새로고침해 주세요' });
      server.close(4004, 'version');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (!holder && this.spectatorCount(server) >= NET.maxSpectators) {
      this.send(server, { t: 'err', code: 'full', msg: `관전자는 ${NET.maxSpectators}명까지예요` });
      server.close(4000, 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    holder = seatOf(this.book, pid);
    if (holder) back(this.book, pid);
    const att: Att = {
      pid,
      nick: holder?.nick ?? prev?.nick ?? nick,
      joined: prev?.joined ?? Date.now(),
      x2: false,
      lastChat: 0,
      inGame: this.started,
      seat: holder?.seat ?? 0,
      seatedAt: holder?.seatedAt ?? 0,
      ready: holder?.ready ?? false,
      pub: holder?.pub ?? pub,
      ...(adm.ti ? { ti: adm.ti } : {}),
      room: this.roomNo,
      ...modeField(roomMode(this.book.mode)),
      ...easyField(this.book.easy),
      ...(this.book.daily ? { dly: this.book.daily } : {}),
      ...(this.book.owner ? { own: this.book.owner } : {}),
      ...(this.book.party ? { pt: this.book.party } : {}),
    };
    server.serializeAttachment(att);
    this.send(server, { t: 'hello', pid, code: ROOM_CODE });
    this.sendChatLog(server, att);
    if (this.started) {
      this.sendResume(server);
      this.sendStatus();
    }
    this.sync();
    this.changed();
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------------------------------------------------------------- messages

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    if (typeof data !== 'string' || data.length > 900_000) return;
    let m: ClientMsg;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    const a = this.att(ws);
    if (!a?.pid) return;
    this.load();
    // every message moves the game clock (no timer): seal the ticks elapsed since the last one
    if (this.started) {
      this.msgs++;
      this.turn();
      if (!this.started) return; // the game just ended (watchdog, abandoned)
      if (this.keepAwake) this.checkAwake();
    }
    const now = Date.now();
    const me = seatOf(this.book, a.pid);
    switch (m.t) {
      case 'hb':
        this.onRound(m.r, !!me);
        return;
      case 'chat': {
        const spec = !me;
        const text = String(m.text ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, spec ? NET.specChatMax : NET.chatMax);
        if (!text) return;
        const every = spec ? NET.specChatEveryMs : NET.chatEveryMs;
        if (now - a.lastChat < every) return this.send(ws, { t: 'reject', reason: `채팅은 ${every / 1000}초에 한 번만 보낼 수 있어요` });
        this.update(ws, { lastChat: now });
        const line: ChatLine = { nick: a.nick, seat: me?.seat ?? 0, team: m.team && me ? teamOf(me.seat) : -1, spec, text, at: now };
        this.chat.push(line);
        if (this.chat.length > NET.chatKeep) this.chat.shift();
        const msg = JSON.stringify({ t: 'chat', line } satisfies ServerMsg);
        for (const w of this.sockets()) {
          const wa = this.att(w);
          if (!wa?.pid || !this.canRead(wa.pid, line)) continue;
          try {
            w.send(msg);
          } catch {
            /* closed */
          }
        }
        return;
      }
      case 'seat': {
        this.flushSpec(); // (a spectator taking a seat gets every turn from here on)
        const seat = m.seat | 0;
        if (seat === 0) {
          if (me) this.leaveSeat(a.pid);
          return;
        }
        // 오늘의 도전: only its player plays (the others watch); one run
        if (this.book.daily && (a.pub !== this.book.daily.owner || this.book.daily.done)) return this.send(ws, { t: 'reject', reason: this.book.daily.done ? '오늘 도전 완료 · 내일 다시' : '오늘의 도전은 관전만 할 수 있어요' });
        // 개인 모드 together: a member's own room, made for them
        if (this.book.owner && !this.started && a.pub !== this.book.owner && !me) return this.send(ws, { t: 'reject', reason: '일행의 개인 게임 방이에요 (관전만 할 수 있어요)' });
        // 2인 경쟁: nobody joins a running game (spectate only)
        if (this.started && this.book.mode === 'vs' && !me) return this.send(ws, { t: 'reject', reason: '경쟁 게임 중에는 관전만 할 수 있어요' });
        // first click wins: messages are handled one at a time, the second click finds the seat taken
        const why = sit(this.book, a.pid, a.nick, seat, now, this.curRound());
        if (why) return this.send(ws, { t: 'reject', reason: why });
        const s = seatOf(this.book, a.pid)!;
        s.pub = a.pub;
        if (this.started && !me) {
          // mid-game: joins the running game; its sim is already in step (it was spectating)
          this.lastCmd.set(a.pid, this.upTo);
        }
        this.sync();
        this.recomputeSpeed();
        return this.changed();
      }
      case 'mode': {
        // the host, before a game: 2인용 / 4인용 (4 -> 2: seats 3-4 become spectators)
        if (!me || a.pid !== hostOf(this.book) || this.started) return this.send(ws, { t: 'reject', reason: '방장만 게임 전에 바꿀 수 있어요' });
        if (this.book.daily) return this.send(ws, { t: 'reject', reason: '오늘의 도전은 바꿀 수 없어요' });
        const moved = setMode(this.book, roomMode(m.mode));
        if (!moved) return;
        for (const p of moved) {
          const w = this.socketOf(p.pid);
          if (w) this.send(w, { t: 'reject', reason: '2인용으로 바뀌어 관전으로 옮겨졌어요' });
        }
        for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { mode: this.book.mode });
        this.sync();
        return this.changed();
      }
      case 'diff': {
        // the host, before a game: 난이도 쉬움 / 어려움
        if (!me || a.pid !== hostOf(this.book) || this.started) return this.send(ws, { t: 'reject', reason: '방장만 게임 전에 바꿀 수 있어요' });
        if (this.book.daily) return this.send(ws, { t: 'reject', reason: '오늘의 도전은 바꿀 수 없어요' });
        if (!setEasy(this.book, m.easy === true)) return;
        for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { easy: this.book.easy });
        this.sync();
        return this.changed();
      }
      case 'ready':
        if (!setReady(this.book, a.pid, !!m.on)) return;
        this.sync();
        return this.changed();
      case 'start':
        if (!canStart(this.book, a.pid)) return this.send(ws, { t: 'reject', reason: '모두 출진 준비를 해야 시작할 수 있어요' });
        // 서버 패치 중: nobody starts a new game (players already connected included)
        if (await this.lobby().maintenance().catch(() => '')) return this.send(ws, { t: 'reject', reason: '서버 패치 중이라 게임을 시작할 수 없어요' });
        if (!(await this.lobby().roomOpen(this.roomNo).catch(() => true))) return this.send(ws, { t: 'reject', reason: '오늘은 사용량이 많아 한 번에 한 방만 게임할 수 있어요. 다른 방의 게임이 끝나면 시작해 주세요' });
        // 개인 모드 together: everyone but the host goes to a game of their own (the host plays here)
        if (soloLike(this.book.mode) && !this.book.daily && this.book.seats.length > 1) {
          const why = await this.startParty();
          if (why) return this.send(ws, { t: 'reject', reason: why });
          if (this.started) return;
        } else if (soloLike(this.book.mode) && !this.book.daily && this.book.seats[0]?.seat !== 1) {
          // 개인 모드 alone on 청 / 황 / 녹: the 1인 game is seat 1's (its gold, its commands) - move there first (2026-12-05)
          splitParty(this.book);
          this.sync();
          this.changed();
        }
        if (this.book.daily) {
          // 오늘의 도전: one run; from here the attempt counts (the Lobby says no if it already did)
          const d = this.book.daily;
          if (d.done || a.pub !== d.owner) return this.send(ws, { t: 'reject', reason: '오늘 도전 완료 · 내일 다시' });
          this.dailyStarting = true; // (a connection meanwhile must not take the run for a lost one: admit)
          const ok = await this.lobby()
            .dailyStart(d.day, d.owner)
            .catch(() => false)
            .finally(() => (this.dailyStarting = false));
          if (!ok) return this.send(ws, { t: 'reject', reason: '오늘 도전 완료 · 내일 다시' });
          if (this.started) return;
        }
        return this.startGame();
      case 'surrender':
      case 'next': {
        // votes of the seated players; every connected one agrees -> the room seals the command (same tick for all)
        if (!this.started) return this.send(ws, { t: 'reject', reason: '게임 중이 아니에요' });
        if (!me) return this.send(ws, { t: 'reject', reason: '자리에 앉은 플레이어만 투표할 수 있어요' });
        // the voter's round first: a vote right at a round's start belongs to that round (not cleared by it)
        if (m.t === 'next') this.onRound(m.r, true);
        const surrender = m.t === 'surrender';
        if (surrender && m.on && this.book.mode === 'vs') return this.sealRoomCmd({ t: 'surrender', seat: me.seat as 1 | 2 });
        if (surrender) {
          if (m.on) this.surrender.set(a.pid, Date.now());
          else this.surrender.delete(a.pid);
        } else if (m.on) this.nextVotes.add(a.pid);
        else this.nextVotes.delete(a.pid);
        this.checkVotes();
        return this.changed();
      }
      case 'afk_ok':
        if (!me) return;
        this.lastCmd.set(a.pid, this.upTo);
        this.afkUntil.delete(a.pid);
        return;
      case 'prog':
        // 1인 room: the player's client has run up to this tick (never further than 2.6x the room's own clock)
        if (!this.leadSolo() || !me || !Number.isInteger(m.tick)) return;
        this.onRound(m.r, true);
        if (m.tick > this.leadMax(now)) this.offPace(m.tick, now);
        return this.seal(Math.min(m.tick, this.leadMax(now)));
      case 'cmd': {
        if (!this.started) return this.send(ws, { t: 'reject', reason: '게임 중이 아니에요' });
        if (!me) return this.send(ws, { t: 'reject', reason: '자리에 앉은 플레이어만 할 수 있어요' });
        if (this.paused && isMove(m.cmd as Command)) return this.send(ws, { t: 'reject', reason: PAUSE_NO_MOVE });
        if (this.leadSolo()) {
          // 1인 room: the command at the exact tick the player's client ran it (after everything sealed, not ahead of
          // the clock); 다음 웨이브 and 항복 come this way too. Sealed with the next progress message.
          const cmd = m.cmd as Command & { seat?: number };
          if (!cmd || !(CMD_TYPES.has(cmd.t) || DUEL_CMDS.has(cmd.t) || cmd.t === 'advance' || cmd.t === 'surrender')) return this.send(ws, { t: 'reject', reason: '이 방이 모르는 명령이에요 (새로고침해 주세요)' });
          if (!Number.isInteger(m.tick) || m.tick <= this.upTo) return console.log(`room ${this.roomNo}: 1인 command out of order (tick ${m.tick}, sealed ${this.upTo})`);
          // ahead of what the room's clock allows (x2 and lag included): kept (the game goes on as the player sees it),
          // the game flagged: no record (2026-12-10; it was dropped, and the player's game went off the room's)
          if (m.tick > this.leadMax(now)) this.offPace(m.tick, now);
          cmd.seat = me.seat as 1 | 2;
          if (cmd.t === 'surrender') this.surrendered = true;
          this.onRound(m.r, true);
          this.lastCmd.set(a.pid, this.upTo);
          this.afkUntil.delete(a.pid);
          this.pending.push({ tick: m.tick, seq: this.seq++, cmd });
          return;
        }
        this.onRound(m.r, true);
        const cmd = m.cmd as Command & { seat?: number; solo?: boolean };
        if (!cmd || !CMD_TYPES.has(cmd.t)) return this.send(ws, { t: 'reject', reason: '이 방이 모르는 명령이에요 (새로고침해 주세요)' });
        delete cmd.solo;
        if (cmd.t === 'refund' && alone(this.book)) cmd.solo = true; // the only player: every level is theirs
        if (cmd.seat && teamOf(cmd.seat) !== teamOf(me.seat)) return this.send(ws, { t: 'reject', reason: '다른 팀 명령' });
        cmd.seat = me.seat as 1 | 2; // the room decides who sent it
        this.lastCmd.set(a.pid, this.upTo);
        this.afkUntil.delete(a.pid);
        const want = Number.isInteger(m.tick) ? m.tick : 0;
        const tick = Math.min(Math.max(want, this.upTo + 1), this.upTo + NET.maxAhead);
        this.pending.push({ tick, seq: this.seq++, cmd });
        // seal it now (do not wait for the next heartbeat): the sender sees it one round trip later. Only the sealed
        // edge moves (a few ticks ahead of the clock at most); the clock itself does not, so the game never speeds up.
        if (!this.paused) this.seal(tick);
        return;
      }
      case 'hash':
        this.onRound(m.r, !!me);
        // 1인 room: the hash at tick T comes after the player's client ran every tick before T - progress like 'prog'
        // (sealed up to T - 1). Without it a summary riding on this hash could come from past the sealed log (progress
        // goes only every NET.leadProgMs): a player leaving right after it had a record whose claim the replay of the
        // log could not reach (the offline check rejected an honest game, 2026-12-07)
        if (me && this.leadSolo() && this.started && Number.isInteger(m.tick) && !this.paused) this.seal(Math.min(m.tick - 1, this.leadMax(now)));
        // 1인: the player's latest summary (every hash, ~30 s): the record when they leave mid-game
        if (me && oneSeat(this.book.mode) && this.started && m.sum !== undefined) this.soloSum = validSummary(m.sum, -1, 1) ?? this.soloSum;
        return this.onHash(a.pid, m.tick | 0, String(m.h).slice(0, 16));
      case 'snapshot': {
        // the host's state every few rounds (compressed); kept once the seated players' hashes confirm it
        if (!this.started || a.pid !== hostOf(this.book) || typeof m.data !== 'string' || m.data.length > 600_000) return;
        this.snapWaiting = { tick: m.tick | 0, h: String(m.h).slice(0, 16), data: m.data };
        return this.confirmSnap();
      }
      case 'resume_full':
        if (this.started) this.sendResume(ws, true);
        return;
      case 'resync':
        if (this.started) this.sendResume(ws);
        return;
      case 'snap': {
        if (!this.started || a.pid !== hostOf(this.book) || typeof m.state !== 'string' || !this.resyncing) return;
        this.resyncing = false;
        const tick = m.tick | 0;
        const cmds = this.log.filter(([t]) => t >= tick);
        for (const w of this.sockets()) if (w !== ws) this.send(w, { t: 'load', tick, state: m.state, cmds });
        return;
      }
      case 'speed':
        if (!me) return;
        this.update(ws, { x2: !!m.x2 });
        this.recomputeSpeed();
        return this.changed();
      case 'pause':
        if (!this.started) return;
        if (m.on && !this.paused) {
          if (!me) return;
          if (me.pauses >= NET.pausesPerGame) return this.send(ws, { t: 'reject', reason: `일시정지는 한 게임에 ${NET.pausesPerGame}번까지예요` });
          me.pauses++;
          this.paused = true;
          this.pausedBy = a.nick;
          this.pausedByPid = a.pid;
          this.pausedAt = now;
          this.pauseUntil = now + (oneSeat(this.book.mode) ? NET.soloPauseMaxMs : NET.pauseMaxMs);
          this.afkUntil.clear(); // (nobody can answer a warning with the game stopped)
        } else if (!m.on && this.paused) {
          if (a.pid !== this.pausedByPid && a.pid !== hostOf(this.book)) return this.send(ws, { t: 'reject', reason: '일시정지한 사람이나 방장만 해제할 수 있어요' });
          this.unpause(now);
        }
        this.changed();
        return this.sendStatus();
      case 'end':
        if (!this.started || a.pid !== hostOf(this.book)) return;
        {
          const sum = validSummary(m.sum, this.curRound(), seatCount(this.book));
          if (sum) this.reports.set(a.pid, sum);
        }
        return this.endGame(!!m.won, m.round | 0, m.castleHp | 0, this.surrendered ? 'surrender' : undefined, !!m.conquered && !!m.won);
      case 'summary': {
        // a player of the ending game (still in the book until the reset); 2인 경쟁: a player's result report the moment
        // the first castle falls (the game may go on: the winner plays on)
        const vsReport = this.started && this.book.mode === 'vs' && this.vsPlayers.some((p) => p.pub === a.pub);
        const sum = (this.sumWait && seatOf(this.book, a.pid)) || vsReport ? validSummary(m.sum, -1, seatCount(this.book)) : null;
        if (sum) this.reports.set(a.pid, sum);
        this.sumWait?.();
        return;
      }
      default:
        return;
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string) {
    this.onLeave(ws, code === 1000 && reason === 'leave');
  }

  async webSocketError(ws: WebSocket) {
    this.onLeave(ws, false);
  }

  /** 나가기 frees the seat at once; a dropped connection keeps it RULES.holdMs. */
  private onLeave(ws: WebSocket, left: boolean) {
    const a = this.att(ws);
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
    this.load();
    if (a?.pid && seatOf(this.book, a.pid) && !this.online(ws).some((o) => o.pid === a.pid)) {
      if (left) this.leaveSeat(a.pid, ws);
      else (drop(this.book, a.pid, Date.now()), this.checkVotes());
    }
    this.sync();
    this.recomputeSpeed(ws);
    this.changed(ws);
    this.checkAwake();
    void this.armEmpty(ws);
  }

  /**
   * The last person left and no game runs: the room's own close timer, a storage alarm (it survives a deploy,
   * restart or eviction, unlike a timer in memory) with the room number and the time it emptied.
   */
  private async armEmpty(except?: WebSocket) {
    if (this.started || this.sockets().some((w) => w !== except)) return;
    const at = Date.now();
    await this.ctx.storage.put({ empty: { no: this.roomNo, at }, no: this.roomNo });
    await this.ctx.storage.setAlarm(at + EMPTY_CLOSE_MS);
  }

  /** The close check (the alarm, or a wake-up with nobody here): closes an empty room and tells the lobby. */
  private async closeCheck() {
    const st = await this.ctx.storage.get<{ no: number; at: number }>('empty');
    const no = st?.no || (await this.ctx.storage.get<number>('no')) || 0;
    if (no) this.roomNo = no;
    const act = roomWakeAction({ started: this.started, connected: this.sockets().length, emptyAt: st?.at ?? 0 }, Date.now());
    if (act === 'keep') {
      if (st) await this.ctx.storage.delete('empty');
      return;
    }
    if (act === 'wait') return void (await this.ctx.storage.setAlarm(st!.at + EMPTY_CLOSE_MS));
    await this.ctx.storage.delete('empty');
    if (!no) return; // which room this is is unknown here: the lobby's own checks close it
    await this.closeIfEmpty();
    console.log(`room ${no}: empty (no game), closed`);
    await this.lobby()
      .roomClosed(no)
      .catch(() => {});
  }

  /** 2인 경쟁: a player who leaves their seat during the game (나가기, AFK, the 30 s hold ran out) loses (nothing for
   *  one who already fell or won and leaves). */
  private vsLeave(pid: string) {
    const s = seatOf(this.book, pid);
    if (this.started && this.book.mode === 'vs' && s) this.sealRoomCmd({ t: 'surrender', seat: s.seat as 1 | 2 });
  }

  private leaveSeat(pid: string, except?: WebSocket) {
    this.vsLeave(pid);
    stand(this.book, pid);
    this.lastCmd.delete(pid);
    this.afkUntil.delete(pid);
    this.surrender.delete(pid);
    this.nextVotes.delete(pid);
    this.checkVotes();
    this.sync();
    this.recomputeSpeed(except);
    this.changed(except);
  }

  // ---------------------------------------------------------------- game clock

  /** 개인 모드 together: a room for every seated player but the host (only they sit there), each sent there to start
   *  their own game; the host stays (seat 1). The rooms all know the party (넘겨 보기). '' = done, else why not. */
  private async startParty(): Promise<string> {
    const host = hostOf(this.book);
    const others = this.book.seats.filter((s) => s.pid !== host).sort((x, y) => x.seat - y.seat);
    const me = this.book.seats.find((s) => s.pid === host);
    if (!me || !others.length) return '';
    const made = await this.lobby()
      .createParty(this.roomNo, this.book.mode === 'aug' ? 'aug' : 'solo', !!this.book.easy, me.nick, others.map((s) => ({ pub: s.pub ?? '', nick: s.nick })))
      .catch(() => ({ error: '방을 만들지 못했어요. 잠시 뒤에 다시 시작해 주세요' }));
    if ('error' in made) return made.error;
    if (this.started) return '';
    splitParty(this.book);
    this.book.party = made.party;
    for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { pt: made.party });
    others.forEach((s, i) => {
      const w = this.socketOf(s.pid);
      if (w) this.send(w, { t: 'party', go: made.party[i + 1].room });
    });
    this.sync();
    return '';
  }

  private startGame() {
    startGame(this.book);
    if (this.book.owner) {
      delete this.book.owner; // (the member's game is on: from now on the room is like any other)
      for (const w of this.sockets()) if (this.att(w)?.own) this.update(w, { own: undefined });
    }
    this.vsPlayers = this.book.mode === 'vs' ? this.book.seats.map((s) => ({ pub: s.pub ?? '', nick: s.nick, seat: s.seat })) : [];
    // 1인: who plays (a game left mid-way is still theirs: the same rule as 1인 alone, no "quit and start over")
    this.soloPlayer = oneSeat(this.book.mode) && this.book.seats[0] ? { pub: this.book.seats[0].pub ?? '', nick: this.book.seats[0].nick } : null;
    this.soloSum = null;
    this.seed = this.book.daily ? this.book.daily.seed : crypto.getRandomValues(new Uint32Array(1))[0]; // 오늘의 도전: the day's seed
    for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { inGame: true });
    this.startedAt = this.lastProgressAt = Date.now();
    this.pausedMs = 0;
    this.r1At = 0;
    this.conqAt = 0;
    this.lastCmd = new Map(this.book.seats.map((s) => [s.pid, 0]));
    this.afkUntil.clear();
    this.surrender.clear();
    this.nextVotes.clear();
    this.surrendered = false;
    this.reported = 0;
    // watchdog alarm: also catches a game lost with the object's memory (the sockets survive); the room number kept
    // for it (a restart with nobody connected forgets it)
    void this.ctx.storage.setAlarm(Date.now() + RULES.watchdogMs);
    void this.ctx.storage.put('no', this.roomNo);
    this.tickF = 0;
    this.upTo = -1;
    this.log = [];
    this.pending = [];
    this.hashes.clear();
    this.specTurn = this.specCk = null; // (a game's spectator batch)
    this.snap = this.snapWaiting = this.agreed = null; // snapshots belong to one game
    this.last = Date.now();
    this.emptySince = 0;
    this.broadcast({ t: 'start', seed: this.seed, ...modeField(roomMode(this.book.mode)), ...easyField(this.book.easy), ...(this.book.daily ? { daily: 1 as const } : {}) });
    // the upgrade mode, once for the whole game: started alone -> individual upgrades at the base prices (tick 0)
    if (this.book.mode === undefined && alone(this.book)) this.pending.push({ tick: 0, seq: this.seq++, cmd: { t: 'upmode', seat: this.book.seats[0].seat as 1 | 2, solo: true } });
    this.sync();
    this.changed();
    this.turn();
    this.checkAwake();
  }

  /** Keep the game in memory when no heartbeat can arrive (no seated player and no spectator online). */
  private checkAwake() {
    const alone = this.started && !this.book.seats.some((s) => !s.goneAt) && this.spectatorCount() === 0;
    if (alone && !this.keepAwake) {
      this.keepAwake = setInterval(() => this.turn(), 1000);
      this.awakeSince = Date.now();
    }
    if (!alone && this.keepAwake) {
      clearInterval(this.keepAwake);
      this.keepAwake = null;
      this.awakeMs += Date.now() - this.awakeSince;
    }
  }

  private pausedTotal(now: number): number {
    return this.pausedMs + (this.paused ? now - this.pausedAt : 0);
  }
  /** The game goes on: a long pause is not "no tick progress" (the watchdog) and its time is no game time. */
  private unpause(now: number) {
    this.pausedMs = this.pausedTotal(now);
    this.paused = false;
    this.last = this.lastProgressAt = now;
  }

  /** 1인 room in a game: the player's client leads (NET.leadProgMs); the room never seals by its own clock. */
  private leadSolo(): boolean {
    return this.started && oneSeat(this.book.mode);
  }
  private paceOff = false; // a 1인 game whose client ran faster than the room's clock allows: no record
  private offPace(tick: number, now: number) {
    if (!this.paceOff) console.log(`room ${this.roomNo}: 1인 client ahead of the clock (tick ${tick}, allowed ${this.leadMax(now)}): no record`);
    this.paceOff = true;
  }
  /** The furthest tick a 1인 room's client may have reached: 2.6x the room's clock since the start (+5%, a little slack). */
  private leadMax(now: number): number {
    return Math.floor(((now - this.startedAt - this.pausedTotal(now)) / 1000) * TPS * 2 * NET.speedBase * 1.05) + 60;
  }

  // spectators: the turns sealed since the last batch, and the players' latest agreed hash not sent yet
  private specTurn: { from: number; upTo: number; cmds: TurnCmd[] } | null = null;
  private specAt = 0;
  private specCk: [number, string] | null = null;
  /** Send the spectators the turns sealed since the last batch (one message), with the latest agreed hash. */
  private flushSpec() {
    const t = this.specTurn;
    this.specAt = Date.now();
    if (!t) return;
    this.specTurn = null;
    const msg = JSON.stringify({ t: 'turn', from: t.from, upTo: t.upTo, cmds: t.cmds, ...(this.specCk && this.specCk[0] <= t.upTo ? { ck: this.specCk } : {}) } satisfies ServerMsg);
    if (this.specCk && this.specCk[0] <= t.upTo) this.specCk = null;
    for (const w of this.sockets()) {
      const pid = this.att(w)?.pid;
      if (pid && !seatOf(this.book, pid)) this.sendRaw(w, msg);
    }
  }

  /** Seal ticks up to `sealed` (if later than the sealed edge) and send them with their commands. */
  private seal(sealed: number) {
    if (sealed <= this.upTo) return;
    const batch = this.pending.filter((p) => p.tick <= sealed).sort((x, y) => x.tick - y.tick || x.seq - y.seq);
    this.pending = this.pending.filter((p) => p.tick > sealed);
    const from = this.upTo;
    this.upTo = sealed;
    const cmds: TurnCmd[] = batch.map((p) => [p.tick, p.cmd]);
    this.log.push(...cmds);
    // players: one message per turn (their own commands show one round trip later); spectators: batched (flushSpec)
    const msg = JSON.stringify({ t: 'turn', from, upTo: sealed, cmds } satisfies ServerMsg);
    for (const w of this.sockets()) {
      const pid = this.att(w)?.pid;
      if (pid && seatOf(this.book, pid)) this.sendRaw(w, msg);
    }
    if (this.specTurn) ((this.specTurn.upTo = sealed), this.specTurn.cmds.push(...cmds));
    else this.specTurn = { from, upTo: sealed, cmds: [...cmds] };
    if (Date.now() - this.specAt >= NET.specBatchMs) this.flushSpec();
    this.lastProgressAt = Date.now();
    if (!this.r1At && sealed >= RULES.prepTicks) this.r1At = this.lastProgressAt;
    // the start screen shows the round (the round the players report can run ahead of the clock's: compare the same one)
    if (this.curRound() !== this.lastRound) this.changed();
  }

  private turn() {
    const now = Date.now();
    if (this.paused) {
      if (now < this.pauseUntil) {
        this.last = now;
      } else {
        this.unpause(now); // max pause reached
        this.sendStatus();
      }
    }
    if (!this.paused && !this.leadSolo()) {
      this.tickF += ((now - this.last) * TPS * this.speed) / 1000;
      this.last = now;
      this.seal(Math.floor(this.tickF) - 1); // ticks 0..sealed are final
    }
    // surrender votes clear after 15 s
    let expired = false;
    for (const [pid, at] of this.surrender) if (now - at > 15_000) (this.surrender.delete(pid), (expired = true));
    if (expired) this.changed();
    // AFK: no command for RULES.afkRounds rounds -> warning, then the seat is freed (not while paused). Not in 증강 개인:
    // its general fights by itself and the picks come every 10 rounds - a player watching sends no command for many
    // rounds (the seat was freed and the game ended "abandoned" mid-run, 2026-12-07); a player really gone ends it by the
    // empty-room rule below
    for (const s of this.book.seats) {
      if (s.goneAt || this.paused || !afkApplies(this.book.mode)) continue;
      const until = this.afkUntil.get(s.pid);
      if (until && now > until) {
        this.freeSeat(s.pid, '자리 비움: 자리가 비워져 관전으로 바뀌었어요');
        break; // the list changed; the rest next turn
      } else if (!until && isAfk(this.lastCmd.get(s.pid) ?? 0, this.upTo)) {
        const u = now + RULES.afkWarnMs;
        this.afkUntil.set(s.pid, u);
        const w = this.socketOf(s.pid);
        if (w) this.send(w, { t: 'afk', until: u });
      }
    }
    if (this.dailyHeld(now)) this.lastProgressAt = now; // 오늘의 도전: waiting for its player to come back
    const why = watchdogReason(now, this.startedAt + this.pausedTotal(now), this.lastProgressAt, this.paused);
    if (why) return this.endGame(false, this.curRound(), 0, why);
    if (this.book.seats.length === 0) return this.endGame(false, this.curRound(), 0, 'abandoned'); // every player left
    if (this.online().length === 0 && !this.dailyHeld(now)) {
      if (!this.emptySince) this.emptySince = now;
      else if (now - this.emptySince > NET.emptyGraceMs) return this.endGame(false, this.curRound(), 0, 'abandoned');
    } else this.emptySince = 0;
  }

  /** 오늘의 도전: its player dropped and may still come back (the seat is held DAILY.holdMs; the run waits). */
  private dailyHeld(now: number): boolean {
    return !!this.book.daily && this.book.seats.some((s) => s.goneAt && now - s.goneAt < DAILY.holdMs);
  }

  /** AFK: the player becomes a spectator; the game goes on (their units stay), the seat is open to anyone. */
  private freeSeat(pid: string, reason: string) {
    this.flushSpec();
    const w = this.socketOf(pid);
    if (w) {
      this.update(w, { x2: false });
      this.send(w, { t: 'reject', reason });
    }
    this.leaveSeat(pid);
  }

  /** Watchdog alarm (every minute during a game). */
  async alarm() {
    const now = Date.now();
    if (this.started) {
      if (this.dailyHeld(now)) this.lastProgressAt = now;
      const why = watchdogReason(now, this.startedAt + this.pausedTotal(now), this.lastProgressAt, this.paused);
      if (why) return this.endGame(false, this.curRound(), 0, why);
      await this.ctx.storage.setAlarm(now + RULES.watchdogMs);
      return;
    }
    // the object restarted mid-game (memory lost, sockets kept): reset the room
    if (this.sockets().some((w) => this.att(w)?.inGame)) {
      console.log('room watchdog: game lost (object restarted) -> reset');
      this.load();
      // 오늘의 도전: the server lost the run: given back once (the Lobby decides), its player back to the start screen
      const dly = this.book.daily;
      if (dly && !dly.done) {
        const nick = this.book.seats.find((s) => s.pub === dly.owner)?.nick ?? '';
        const ok = await this.lobby()
          .dailyVoid(dly.day, dly.owner, 'auto', '방 재시작 (게임 중 메모리 잃음)', nick, this.roomNo)
          .catch(() => true);
        for (const w of this.sockets()) {
          this.send(w, { t: 'err', code: 'daily', msg: ok ? DAILY_LOST_MSG : DAILY_LOST_USED_MSG });
          try {
            w.close(4007, 'daily');
          } catch {
            /* already closed */
          }
        }
        return void (await this.closeCheck());
      }
      endGame(this.book, now);
      for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { x2: false, inGame: false });
      this.broadcast({ t: 'ended', won: false, round: 0, reason: 'stuck' });
      this.sync();
      this.changed();
    } else if (this.sockets().length) {
      this.load();
      this.changed();
    }
    // nobody here and no game: close (after the 30 s), and tell the lobby - also after a restart that lost the memory
    await this.closeCheck();
  }

  private ending = false;
  private vsPlayers: { pub: string; nick: string; seat: number }[] = []; // 2인 경쟁: who played (the result is theirs)
  private soloPlayer: { pub: string; nick: string } | null = null; // 1인: who played
  private soloSum: GameSummary | null = null; // 1인: the player's latest summary (sent with the hashes)

  private async endGame(won: boolean, round: number, castleHp: number, reason?: EndReason, conquered = false) {
    const mode4 = this.book.mode === 4; // 4인용: recorded apart
    const solo = oneSeat(this.book.mode); // 1인 / 축성: one player, their client leads
    const hex = this.book.mode === 'hex'; // 축성: recorded apart (its own rankings), only at the end
    const aug = this.book.mode === 'aug'; // 증강 개인: recorded apart (CoopMode 5, its own rankings), replay-checked like 1인
    const easy = !!this.book.easy; // 쉬움: recorded apart, never ranked (the room's own setting, not the clients' word)
    if (!this.started || this.ending) return;
    this.ending = true;
    // 오늘의 도전: the run is over (clear, defeat, quit or abandoned) before anything else: the start screen may ask now
    const dly = this.book.daily;
    if (dly) {
      dly.done = true;
      for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { dly });
      await lobbyOf(this.env).dailyEnd(dly.day, dly.owner, this.roomNo).catch(() => {});
    }
    if (reason) console.log(`room: game ended (${reason}) at round ${round}, tick ${this.upTo}`);
    if (this.keepAwake) {
      clearInterval(this.keepAwake);
      this.awakeMs += Date.now() - this.awakeSince;
    }
    this.keepAwake = null;
    // the daily duration budget: this game's estimate - it rides on the records call below (one lobby call, 2026-12-10)
    const usage = gameGbs(this.msgs, this.awakeMs);
    this.msgs = 0;
    this.awakeMs = 0;
    const players = this.book.seats.map((p) => `${p.seat}:${p.nick}`).join(',');
    const ticks = this.upTo + 1;
    const now = Date.now();
    const atEnd: EndPlayer[] = this.book.seats.map((s) => ({
      pub: s.pub ?? '',
      nick: s.nick,
      seat: s.seat,
      joinRound: s.joinRound ?? 0,
      playMs: now - Math.max(s.seatedAt, this.startedAt),
    }));
    // 업적 (구경꾼): spectators who watched this game ACH.specMs or longer (not its players)
    const watched = this.sockets()
      .map((w) => this.att(w))
      .filter((a): a is Att => !!a?.pid && !!a.pub && !seatOf(this.book, a.pid) && now - Math.max(a.joined, this.startedAt) >= ACH.specMs && !atEnd.some((p) => p.pub === a.pub))
      .map((a) => a.pub);
    // 1인: the player left mid-game (no seat any more): still their game, from round 1
    if (solo && !atEnd.length && this.soloPlayer) atEnd.push({ ...this.soloPlayer, seat: 1, joinRound: 0, playMs: now - this.startedAt });
    // records (anti-cheat): every seated client reports its summary of the final state (the host's came with
    // 'end'); with 2+ seated clients at least 2 must agree, a lone seated client counts by itself
    let summary: GameSummary | null = null;
    const seatedOnline = this.book.seats.filter((s) => !s.goneAt && this.socketOf(s.pid));
    const vs = this.book.mode === 'vs';
    // 2인 경쟁: the result the players reported when the first castle fell (two reports must agree, one counts alone)
    const vsSum = vs ? agreedSummary([...this.reports.values()], Math.min(2, this.reports.size)) : null;
    if (!vs && atEnd.some((p) => eligible(p, round))) {
      const ask = seatedOnline.filter((s) => !this.reports.has(s.pid));
      for (const s of ask) this.send(this.socketOf(s.pid)!, { t: 'sum_req' });
      if (ask.length) {
        await new Promise<void>((res) => {
          const t = setTimeout(res, 3000);
          this.sumWait = () => {
            if (seatedOnline.every((s) => this.reports.has(s.pid))) {
              clearTimeout(t);
              res();
            }
          };
        });
      }
      this.sumWait = null;
      const agreed = agreedSummary([...this.reports.values()], seatedOnline.length);
      if (agreed) summary = { ...agreed, round, won, conquered };
      else if (solo && this.soloSum) summary = leftSoloSummary(this.soloSum, this.conqAt > 0); // 1인, left mid-game: the last summary (its CLEAR / 정복 kept)
      else console.log(`records skipped: ${this.reports.size} summaries from ${seatedOnline.length} seated clients did not agree`);
    }
    this.reports.clear();
    // 1인 기록 검증: the room's own seed and every sealed command (the room is the authority on them; only the summary
    // came from the client), for the offline check when the game is a ranking candidate
    const soloReplay: ReplayData | undefined = solo && !hex && !easy ? { src: 'room', t0: this.startedAt, build: BUILD_ID, roster: ROSTER, seed: this.seed, easy, ...(this.book.daily ? { daily: true as const } : {}), ...(aug ? { aug: true as const } : {}), ticks, log: this.log.map(([t, c]) => [t, c]), lv: 4 } : undefined;
    this.flushSpec(); // (the spectators get every sealed tick before the result)
    // every seat frees; this game's players may sit first for RULES.priorityMs
    endGame(this.book, Date.now());
    this.ending = false;
    this.log = [];
    this.pending = [];
    this.hashes.clear();
    this.specTurn = this.specCk = null; // (a game's spectator batch)
    this.snap = this.snapWaiting = this.agreed = null; // snapshots belong to one game
    this.paused = false;
    this.speed = NET.speedBase;
    this.resyncing = false;
    this.afkUntil.clear();
    this.surrender.clear();
    this.nextVotes.clear();
    this.surrendered = false;
    this.reported = 0;
    void this.ctx.storage.deleteAlarm();
    for (const w of this.sockets()) if (this.att(w)?.pid) this.update(w, { x2: false, inGame: false });
    this.broadcast({ t: 'ended', won, ...(conquered ? { conquered } : {}), round, reason });
    this.sync();
    this.changed();
    await this.armEmpty();
    // one result row here; the players' records (one write each + the hall of fame) in the Lobby DO
    await this.ctx.storage.put(`result:${Date.now()}`, { won, round, castleHp, ticks, players, reason: reason ?? '' });
    // a final-round (110) clear (not 쉬움): timed by the room's own clock from round 1's start (pauses included), checked
    // against the floor (every wave spawned in full at 2x); too fast = not a clear, close to it = flagged for the admin
    let clearMs = 0;
    let flag: ClearFlag | undefined;
    if (summary?.conquered && !easy) {
      // (the 일기토 left out: the world stood still meanwhile; 1인's frames ran at x1)
      const dms = duelMs(summary); // (2인 / 4인 have duels too from 2026-11-20)
      // (무한도전: to round 110's clear - the clock at it, the room's time of round 111 less the auto-advance pause)
      const end = this.conqAt ? this.conqAt - Math.round((BALANCE.rounds.advanceSeconds * 1000) / this.speed) : now;
      const r1Ticks = (Number.isInteger(summary.cq) ? summary.cq! : ticks) - RULES.prepTicks - Math.round((dms * TPS) / 1000);
      const ms = this.r1At ? end - this.r1At - dms : 0;
      const chk = checkClear(r1Ticks, ms);
      if (chk.ok) clearMs = ms;
      else summary = { ...summary, conquered: false };
      if (chk.flag) flag = { at: now, mode: mode4 ? 4 : hex ? 3 : aug ? 5 : solo ? 1 : 2, players: atEnd.map((p) => `${p.nick} (${p.pub})`), ms, ticks: r1Ticks, why: chk.flag, counted: chk.ok };
    }
    let sentEnd = false; // (the usage / spectated went with the records call)
    if (this.paceOff) summary = null; // (flagged: ran ahead of the clock)
    this.paceOff = false;
    if (summary) {
      const games = gameRecords(summary, atEnd.filter((p) => p.pub), now);
      if (clearMs) for (const g of games) if (g.row.conquered) g.row.ms = clearMs;
      if (games.length || flag) {
        // (the usage estimate and who was watched ride along: one lobby call at a game's end)
        await lobbyOf(this.env).record(games, mode4 ? 4 : hex ? 3 : aug ? 5 : solo ? 1 : 2, easy, flag, soloReplay, this.book.daily?.day, { gbs: usage, watched }).catch((e) => console.log('records failed', String(e)));
        sentEnd = true;
      }
    }
    if (!sentEnd) await lobbyOf(this.env).finish({ gbs: usage, watched }).catch(() => {});

    if (vsSum?.vs) {
      const rows = vsResults(vsSum.vs.winner, this.vsPlayers.filter((p) => p.pub)); // (started alone: nothing)
      if (rows.length) await lobbyOf(this.env).recordVs(rows, easy).catch((e) => console.log('vs records failed', String(e)));
    }
    this.vsPlayers = [];
    this.soloPlayer = this.soloSum = null;
    // a later deploy came meanwhile: the game is over and recorded, now restart onto the new code
    if (this.newerSeen && Date.now() - this.bornAt > RESTART_AFTER_MS) {
      await new Promise((r) => setTimeout(r, 2000)); // the 'ended' message reaches everyone first
      if (this.started) return; // a new game began meanwhile: it plays on (the next end restarts)
      console.log(`room ${this.roomNo}: game over, restarting onto the newer build (was ${BUILD_ID})`);
      this.ctx.abort('newer build');
    }
  }

  private recomputeSpeed(except?: WebSocket) {
    const seated = this.online(except).filter((o) => seatOf(this.book, o.pid));
    const want = (seated.length > 0 && seated.every((o) => o.x2) ? 2 : 1) * NET.speedBase;
    if (want !== this.speed) {
      if (this.started && !this.paused) this.tickF += ((Date.now() - this.last) * TPS * this.speed) / 1000;
      this.last = Date.now();
      this.speed = want;
      this.sendStatus();
    }
  }

  // ---------------------------------------------------------------- desync check (players only)

  /** A late joiner / reconnect: the latest confirmed snapshot + the commands after it, else the whole log. */
  private sendResume(ws: WebSocket, full = false) {
    // 1인: the player's commands since the last checkpoint (they ran them: ticks <= what they had reached) sealed first,
    // so the resume brings them back (progress goes only every ~10 s, NET.leadProgMs)
    if (this.leadSolo() && this.pending.length) this.seal(Math.min(Math.max(...this.pending.map((p) => p.tick)), this.leadMax(Date.now())));
    const s = !full && this.snap && this.snap.tick <= this.upTo + 1 ? this.snap : null;
    this.send(ws, { t: 'resume', seed: this.seed, upTo: this.upTo, cmds: s ? this.log.filter(([t]) => t >= s.tick) : this.log, snap: s ?? undefined, ...modeField(roomMode(this.book.mode)), ...easyField(this.book.easy), ...(this.book.daily ? { daily: 1 as const } : {}) });
  }

  /** Keep the waiting snapshot once every seated player's hash for its tick agrees with it. */
  private confirmSnap() {
    const w = this.snapWaiting;
    if (!w || !this.agreed || this.agreed.tick !== w.tick) return;
    if (this.agreed.h === w.h) this.snap = { tick: w.tick, data: w.data };
    this.snapWaiting = null;
  }

  /** The current round: what the seated players report (never less than the time-based minimum). */
  private curRound(): number {
    return Math.max(this.reported, roundAtTick(this.upTo));
  }

  /** A seated player's round report (heartbeat / command / hash): a new round resets the 다음 웨이브 votes. */
  private onRound(r: unknown, seated: boolean) {
    const n = typeof r === 'number' ? r | 0 : 0;
    if (!this.started || !seated || n <= this.reported || n > INF.max) return;
    if (n > BALANCE.rounds.total && !this.conqAt) this.conqAt = Date.now(); // 무한도전: round 111 began (110 cleared)
    this.reported = n;
    if (this.nextVotes.size) this.nextVotes.clear();
    this.changed();
  }

  /**
   * 항복 / 다음 웨이브: when every player seated in this game right now has voted, the room seals the command. Run on
   * each vote and whenever the seated players change (left, dropped, hold over), so a leaver never blocks a vote.
   */
  private checkVotes() {
    if (!this.started) return;
    if (votePasses(this.book, this.surrender)) {
      this.surrendered = true;
      this.surrender.clear();
      if (this.paused) (this.unpause(Date.now()), this.sendStatus()); // a paused game ends too
      this.sealRoomCmd({ t: 'surrender', seat: 1 });
    } else if (votePasses(this.book, this.nextVotes)) {
      this.nextVotes.clear();
      this.sealRoomCmd({ t: 'advance', seat: 1 });
    }
  }

  /** A command from the room itself (a vote passed): sealed at once, every client runs it on the same tick. */
  private sealRoomCmd(cmd: Command) {
    const tick = this.upTo + 1;
    this.pending.push({ tick, seq: this.seq++, cmd });
    if (!this.paused) this.seal(tick);
  }

  private onHash(pid: string, tick: number, h: string) {
    if (!this.started || !seatOf(this.book, pid)) return;
    let row = this.hashes.get(tick);
    if (!row) this.hashes.set(tick, (row = new Map()));
    row.set(pid, h);
    const seated = this.book.seats.filter((s) => !s.goneAt);
    if (row.size < seated.length) return;
    this.hashes.delete(tick);
    for (const t of this.hashes.keys()) if (t < tick - NET.hashEvery * 5) this.hashes.delete(t);
    if (new Set(row.values()).size === 1) {
      this.agreed = { tick, h };
      this.specCk = [tick, h];
      this.confirmSnap();
    }
    if (new Set(row.values()).size > 1 && !this.resyncing) {
      this.resyncing = true;
      this.broadcast({ t: 'desync', tick });
      const host = this.socketOf(hostOf(this.book));
      if (host) this.send(host, { t: 'snap_req' });
      else this.resyncing = false;
    }
  }

  // ---------------------------------------------------------------- helpers

  private sockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter((w) => w.readyState === WebSocket.OPEN);
  }

  private socketOf(pid: string): WebSocket | undefined {
    return pid ? this.sockets().find((x) => this.att(x)?.pid === pid) : undefined;
  }

  private att(ws: WebSocket): Att | undefined {
    return ws.deserializeAttachment() as Att | undefined;
  }

  private online(except?: WebSocket): Att[] {
    return this.sockets()
      .filter((w) => w !== except)
      .map((w) => this.att(w))
      .filter((a): a is Att => !!a?.pid);
  }

  private spectatorCount(except?: WebSocket): number {
    return this.online(except).filter((a) => !seatOf(this.book, a.pid)).length;
  }

  private update(ws: WebSocket, patch: Partial<Att>) {
    ws.serializeAttachment({ ...this.att(ws), ...patch });
  }

  private canRead(pid: string, line: ChatLine): boolean {
    const s = seatOf(this.book, pid);
    return line.team < 0 || (!!s && teamOf(s.seat) === line.team);
  }

  private sendChatLog(ws: WebSocket, a: Att) {
    this.send(ws, { t: 'chat_log', lines: this.chat.filter((l) => this.canRead(a.pid, l)) });
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    this.sendRaw(ws, JSON.stringify(msg));
  }

  private sendRaw(ws: WebSocket, s: string) {
    try {
      ws.send(s);
    } catch {
      /* closed */
    }
  }

  private broadcast(msg: ServerMsg, except?: WebSocket) {
    const s = JSON.stringify(msg);
    for (const w of this.sockets()) {
      if (w === except || !this.att(w)?.pid) continue;
      try {
        w.send(s);
      } catch {
        /* closed */
      }
    }
  }

  private sendStatus() {
    this.broadcast({
      t: 'status',
      speed: this.speed,
      paused: this.paused,
      pausedBy: this.pausedBy,
      pausedByPid: this.pausedByPid,
      pauseLeftMs: this.paused ? Math.max(0, this.pauseUntil - Date.now()) : 0,
    });
  }

  /** Something changed: tell the room (seats, host, ready deadlines) and the start screen (Lobby DO). */
  /** Admin (서버 패치): a notice to everyone connected to this room. */
  async notice(text: string): Promise<void> {
    if (this.sockets().length) this.broadcast({ t: 'notice', text });
  }

  /** 삭제 요청: this nickname out of the room's result rows ("seat:nick" -> "seat:(삭제됨)"); how many rows changed. */
  async forgetNick(nick: string): Promise<number> {
    const rows = await this.ctx.storage.list<{ players: string }>({ prefix: 'result:' });
    const low = nick.toLowerCase();
    const next: Record<string, unknown> = {};
    for (const [k, r] of rows) {
      const players = r.players
        .split(',')
        .map((p) => (p.slice(p.indexOf(':') + 1).toLowerCase() === low ? `${p.slice(0, p.indexOf(':'))}:(삭제됨)` : p))
        .join(',');
      if (players !== r.players) next[k] = { ...r, players };
    }
    if (Object.keys(next).length) await this.ctx.storage.put(next);
    return Object.keys(next).length;
  }

  /** The Lobby closes this room (empty for 30 s): only if nobody is here and no game runs; then a clean slate. */
  async closeIfEmpty(): Promise<boolean> {
    this.load();
    if (this.started || this.sockets().length) return false;
    this.book = newBook();
    this.chat = [];
    this.lastReport = null;
    if (this.deadlineTimer) clearTimeout(this.deadlineTimer);
    this.deadlineTimer = null;
    return true;
  }

  private lobby() {
    return lobbyOf(this.env);
  }

  private changed(except?: WebSocket) {
    const on = this.online(except);
    const b = this.book;
    const all = this.sockets().map((w) => this.att(w)).filter((a): a is Att => !!a?.pid);
    const tiOf = (pid: string) => all.find((a) => a.pid === pid)?.ti ?? '';
    const players: LobbyPlayer[] = b.seats.map((s) => {
      const o = on.find((a) => a.pid === s.pid);
      return {
        pid: s.pid,
        nick: s.nick,
        seat: s.seat,
        ready: s.ready,
        online: !s.goneAt && !!o,
        x2: !!o?.x2,
        pausesLeft: this.started ? NET.pausesPerGame - s.pauses : undefined,
        readyBy: readyBy(b, s),
        pub: s.pub ?? '',
        joinRound: this.started ? (s.joinRound ?? 0) : undefined,
        ...(tiOf(s.pid) ? { ti: tiOf(s.pid) } : {}),
      };
    });
    const spectators = on.filter((a) => !seatOf(b, a.pid)).length;
    const surrender = [...this.surrender.keys()];
    const next = [...this.nextVotes];
    const priorityUntil = b.priorityUntil > Date.now() ? b.priorityUntil : 0;
    this.broadcast(
      { t: 'lobby', code: ROOM_CODE, host: hostOf(b), started: this.started, players, spectators, priorityUntil, priority: priorityUntil ? b.priorityPids : [], surrender, next, ...modeField(roomMode(b.mode)), ...easyField(b.easy), ...(b.daily ? { daily: b.daily.day } : {}), ...(b.party ? { party: b.party } : {}) },
      except,
    );
    const round = this.started ? Math.max(1, this.curRound()) : 0;
    this.lastRound = this.started ? this.curRound() : -1;
    const nameAt = (seat: number) => b.seats.find((x) => x.seat === seat)?.nick ?? '';
    const tiAt = (seat: number) => tiOf(b.seats.find((x) => x.seat === seat)?.pid ?? '');
    const n = seatCount(b);
    const info: RoomInfo = { room: this.roomNo, round, playing: this.started, seated: b.seats.length, freeSeats: n - b.seats.length, spectators, names: Array.from({ length: n }, (_, k) => nameAt(k + 1)), ...modeField(roomMode(b.mode)), ...easyField(b.easy) };
    if (b.daily) info.daily = b.daily.day;
    if (b.party) info.party = b.party;
    const tis = Array.from({ length: n }, (_, k) => tiAt(k + 1));
    if (tis.some(Boolean)) info.tis = tis;
    const now = Date.now();
    if (!reportDue(this.lastReport, this.lastReportAt, info, now)) return;
    this.lastReport = info;
    this.lastReportAt = now;
    this.lobby()
      .update(info)
      .catch(() => {
        this.lastReport = null;
      });
  }
}

// ==================================================================== lobby

/**
 * Room status for the start screen. Browsers there hold one hibernating WebSocket each and get the
 * status pushed only when the room reports a change. Mirrored in one storage key (a hibernating
 * object loses its memory): 1 row written per change, 1 read when the object wakes up.
 */
export class Lobby extends DurableObject<Env> {
  private rooms: Rooms | null = null;
  private bornAt = Date.now(); // see Room.bornAt
  private today: { key: string; gbs: number } | null = null; // the daily duration estimate (src/net/budget.ts)
  private secret: CryptoKey | null = null; // token signing key (one storage read per wake-up)
  private fails = new FailLimiter(); // failed log-ins per nickname / IP (memory only)

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(() => this.migrate());
  }

  /** First start of the Asia-Pacific lobby: copy every key of the old one (accounts, records, signing key, budget). */
  private async migrate() {
    if (ONESTORE || GLOBAL) return; // its own new lobby: nothing to copy
    if (this.ctx.id.equals(this.env.LOBBY.idFromName(OLD_LOBBY_NAME))) return; // the old lobby itself (else it calls itself)
    if (await this.ctx.storage.get('migratedFrom')) return;
    if ((await this.ctx.storage.list({ limit: 1 })).size) return; // has data: the old lobby itself (or already copied)
    const old = this.env.LOBBY.get(this.env.LOBBY.idFromName(OLD_LOBBY_NAME));
    let start: string | undefined;
    let n = 0;
    for (;;) {
      const page = (await old.exportPage(start)) as unknown as [string, unknown][];
      if (!page.length) break;
      await this.ctx.storage.put(Object.fromEntries(page));
      n += page.length;
      start = page[page.length - 1][0] + '\0';
    }
    await this.ctx.storage.put('migratedFrom', { name: OLD_LOBBY_NAME, keys: n, at: Date.now() });
    console.log('lobby migrated', n, 'keys');
  }

  /** The old lobby's storage, a page at a time (key order), for the migration above. */
  async exportPage(start?: string): Promise<[string, unknown][]> {
    return [...(await this.ctx.storage.list({ start, limit: 100 }))];
  }

  private async key(): Promise<CryptoKey> {
    return (this.secret ??= await tokenSecret(this.ctx.storage));
  }

  /** Sign-up / log-in. Never logs the password or the token. */
  private async account(req: Request, path: string): Promise<Response> {
    let body: { nick?: unknown; password?: unknown; uid?: unknown };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return Response.json({ error: '잘못된 요청' }, { status: 400 });
    }
    const nick = String(body.nick ?? '').trim();
    const password = String(body.password ?? '');
    const now = Date.now();
    if (path === '/account/signup') {
      const r = await signUp(this.ctx.storage, nick, password, String(body.uid ?? '').slice(0, 64) || crypto.randomUUID(), now);
      if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
      return Response.json({ nick: r.account.nick, token: await makeToken(await this.key(), r.account, now) });
    }
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    const keys = [`n:${nick.toLowerCase()}`, `ip:${ip}`];
    if (keys.some((k) => this.fails.blocked(k, now))) return Response.json({ error: '로그인 실패가 많습니다. 10분 뒤에 다시 시도하세요' }, { status: 429 });
    const a = await logIn(this.ctx.storage, nick, password);
    if (!a) {
      for (const k of keys) this.fails.fail(k, now);
      return Response.json({ error: '닉네임 또는 비밀번호가 맞지 않습니다' }, { status: 401 });
    }
    this.fails.clear(keys[0]);
    return Response.json({ nick: a.nick, token: await makeToken(await this.key(), a, now) });
  }

  /** 롤캐 계정 (uid already verified by the Worker): link / update, then our own session token. */
  async lolcast(uid: string, chatNick: string | undefined): Promise<{ nick: string; token: string }> {
    const now = Date.now();
    const id = await lolcastLogIn(this.ctx.storage, uid, chatNick, now);
    return { nick: id.nick, token: await makeToken(await this.key(), id, now) };
  }

  /**
   * Called by the room (RPC) when someone connects: a valid token -> the account's nickname and profile id;
   * a guest whose nickname belongs to an account -> "~" + nickname (one read); otherwise null (keep as is).
   */
  /** A socket comes into a room: the account check (identify) and the room's entry (admit) in ONE call (one billed request). */
  async enter(token: string, nick: string, room: number, holderPub: string | undefined, pub: string, idle: boolean) {
    const who = await this.identify(token, nick).catch(() => null);
    const adm = await this.admit(room, holderPub ?? (who?.pub || pub), idle, who?.nick ?? nick).catch(() => null); // (failed: the room's own fallback, the account kept)
    return { who, adm };
  }
  async identify(token: string, nick: string): Promise<{ nick: string; pub?: string } | null> {
    if (token) {
      const id = await verifyToken(await this.key(), token, Date.now());
      if (id) return id;
    }
    if (NICK_RE.test(nick) && (await this.ctx.storage.get<Account>(accountKey(nick)))) return { nick: `~${nick}`.slice(0, 13) };
    return null;
  }

  /** The room registry (src/net/rooms.ts): one storage key per existing room, read once per wake-up. */
  private async load(): Promise<Rooms> {
    if (!this.rooms) {
      const got = await this.ctx.storage.list<RoomInfo>({ prefix: 'room:' });
      const rooms: Rooms = {};
      for (const r of got.values()) if (r.room >= 1 && r.room <= MAX_ROOMS) rooms[r.room] = r;
      this.rooms = rooms;
      // rooms from before (방 1 / 방 2 always existed) or a lost alarm: an empty one closes 30 s from now
      const now = Date.now();
      let late = false;
      for (const r of Object.values(rooms)) {
        const next = withEmptySince(r, r, now);
        if (next.emptySince !== r.emptySince) {
          rooms[r.room] = next;
          await this.ctx.storage.put(`room:${r.room}`, next); // kept: a later wake-up must not restart the 30 s
          late = true;
        }
      }
      // a stored status may be stale (the room restarted, its last report lost): rooms that look in use and were not
      // just heard from are asked once, 30 s after this wake-up, unless they report before that
      for (const r of Object.values(rooms)) if (needsVerify(r, now)) this.verify.add(r.room);
      if (this.verify.size) this.verifyAt = now + EMPTY_CLOSE_MS;
      if (late || nextCloseAt(rooms) || this.verify.size) await this.armClose();
    }
    return this.rooms;
  }

  private verify = new Set<number>(); // rooms to ask after a wake-up (memory only)
  private verifyAt = 0;

  /** The alarm for the next empty room to close (a storage write: only when that time changes). */
  private async armClose() {
    const close = nextCloseAt(this.rooms ?? {});
    const at = this.verify.size && (!close || this.verifyAt < close) ? this.verifyAt : close;
    if (!at) return;
    const cur = await this.ctx.storage.getAlarm();
    if (cur === null || cur > at + 1000 || cur < Date.now()) await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 1000));
  }

  /** Empty rooms past 30 s: each room confirms it is empty (authoritative), then its entry goes. */
  async alarm() {
    const fresh = !this.rooms; // woken by the alarm: memory was lost, so the rooms to verify are due now
    const rooms = await this.load();
    if (fresh) this.verifyAt = 0;
    let changed = false;
    const ask = takeVerify(this.verify, this.verifyAt, rooms, Date.now());
    for (const n of [...new Set([...dueToClose(rooms, Date.now()), ...ask])]) {
      await this.askClose(n);
      changed = true;
    }
    if (changed) await this.push();
    await this.armClose();
  }

  /** Ask room n to close if it is empty: closed or unreachable -> its entry goes; someone there -> it stays (the
   *  room's own close timer tells us later). Never left listed without a timer (a ghost room). */
  private async askClose(n: number) {
    const rooms = await this.load();
    const res = await roomOf(this.env, n)
      .closeIfEmpty()
      .then((ok): 'closed' | 'busy' => (ok ? 'closed' : 'busy'))
      .catch((): 'error' => 'error');
    const next = afterCloseAsk(rooms, n, res);
    if (next[n]) rooms[n] = next[n];
    else if (rooms[n]) {
      delete rooms[n];
      await this.ctx.storage.delete(`room:${n}`);
      if (res === 'error') console.log(`lobby: room ${n} unreachable, removed from the list`);
    }
  }

  /** A room closed itself (its own close timer): remove its entry. */
  async roomClosed(n: number): Promise<void> {
    const rooms = await this.load();
    if (!rooms[n]) return;
    delete rooms[n];
    await this.ctx.storage.delete(`room:${n}`);
    await this.push();
    await this.armClose();
  }

  private seen = new Map<number, number>(); // rooms shown empty since (memory)
  private asked = new Map<number, number>(); // rooms asked by heal() (memory)
  /** Self-heal when the room list is requested: a room shown empty for over 60 s is asked once if it is alive. */
  private async heal() {
    const ask = staleEmpty(await this.load(), Date.now(), this.seen, this.asked);
    for (const n of ask) await this.askClose(n);
    if (ask.length) {
      await this.push();
      await this.armClose();
    }
  }

  /** 방 만들기: the lowest free number with the chosen mode (one write), or why not. */
  private async create(mode: RoomMode, easy = false, daily?: { day: string; owner: string }): Promise<{ room: number } | { error: string }> {
    let rooms = await this.load();
    if (createRefusal(rooms, true) === ROOMS_FULL) ((await this.heal()), (rooms = await this.load())); // a ghost room may hold a slot
    const no = createRefusal(rooms, secondRoomOpen((await this.usage()).gbs));
    if (no) return { error: no };
    const info = newRoom(freeSlot(rooms), mode, Date.now(), easy);
    if (daily) ((info.daily = daily.day), (info.owner = daily.owner));
    rooms[info.room] = info;
    await this.ctx.storage.put(`room:${info.room}`, info);
    await this.push();
    await this.armClose();
    return { room: info.room };
  }

  /** Matchmaking (onestore): a room for a matched pair (the same as 방 만들기). */
  async createRoom(mode: RoomMode, easy = false): Promise<{ room: number } | { error: string }> {
    return this.create(mode, easy);
  }

  /** The rooms that exist (onestore: the patch notice goes only to them). */
  async roomNumbers(): Promise<number[]> {
    return Object.keys(await this.load()).map(Number);
  }

  /** Called by a room when someone connects: the patch notice, whether the room exists and its mode. `idle`: the room
   *  runs no game; a 오늘의 도전 run the Lobby has as started is then one the room lost (a deploy or restart, a crash):
   *  given back (`lost`: true) or, the day's retry used, over (`lost`: false). */
  async admit(room: number, pub = '', idle = false, nick = ''): Promise<{ maint: string; exists: boolean; mode: RoomMode; easy: boolean; ti?: string; daily?: DailyRoom; lost?: boolean; owner?: string; party?: PartyMember[] }> {
    const r = (await this.load())[room];
    const ti = await this.titleOf(pub).catch(() => '');
    let daily: DailyRoom | undefined;
    let lost: boolean | undefined;
    if (r?.daily && r.owner) {
      let a = await this.ctx.storage.get<DailyAttempt>(attemptKey(r.daily, 'u', r.owner));
      if (idle && a?.st === 'play' && a.room === room) {
        lost = await this.dailyVoid(r.daily, r.owner, 'auto', '방 재시작 (배포 / 서버 오류)', pub === r.owner ? nick : '', room);
        a = await this.ctx.storage.get<DailyAttempt>(attemptKey(r.daily, 'u', r.owner));
      }
      daily = { day: r.daily, owner: r.owner, seed: await this.daySeed(r.daily), ...(a?.st === 'done' ? { done: true as const } : {}) };
    }
    return { maint: await this.maintenance(), exists: !!r, mode: roomMode(r?.mode), easy: !!r?.easy, ...(ti ? { ti } : {}), ...(daily ? { daily } : {}), ...(lost !== undefined ? { lost } : {}), ...(r?.owner && !r.daily ? { owner: r.owner } : {}), ...(r?.party ? { party: r.party } : {}) };
  }

  /** 개인 모드 together: a 개인 room for each member (only they sit there until its game starts), and the party (every
   *  member's room, the host's first) on all of them. A refusal (rooms full, the budget guard) makes none: the rooms
   *  made before it close by themselves (empty). */
  async createParty(hostRoom: number, mode: 'solo' | 'aug', easy: boolean, hostNick: string, members: { pub: string; nick: string }[]): Promise<{ party: PartyMember[] } | { error: string }> {
    const made: number[] = [];
    for (let i = 0; i < members.length; i++) {
      const r = await this.create(mode, easy);
      if ('error' in r) return r;
      made.push(r.room);
    }
    const party: PartyMember[] = [{ room: hostRoom, nick: hostNick }, ...members.map((m, i) => ({ room: made[i], nick: m.nick }))];
    const rooms = await this.load();
    const put: Record<string, RoomInfo> = {};
    for (const [i, no] of made.entries()) if (rooms[no]) put[`room:${no}`] = rooms[no] = { ...rooms[no], party, ...(members[i].pub ? { owner: members[i].pub } : {}) };
    if (rooms[hostRoom]) put[`room:${hostRoom}`] = rooms[hostRoom] = { ...rooms[hostRoom], party };
    await this.ctx.storage.put(put);
    await this.push();
    return { party };
  }

  private async usage(): Promise<{ key: string; gbs: number }> {
    const key = budgetKey(Date.now());
    if (this.today?.key !== key) this.today = { key, gbs: (await this.ctx.storage.get<number>(key)) ?? 0 };
    return this.today;
  }

  private async msg(): Promise<string> {
    const rooms = await this.load();
    const list = roomList(rooms).map(({ owner: _o, seen: _s, ...r }) => r);
    return JSON.stringify({ t: 'rooms', rooms: list, open2: secondRoomOpen((await this.usage()).gbs), season: (await this.season()).no, maint: (await this.maintenance()) || undefined, day: await this.dayNow() } satisfies LobbyMsg);
  }

  private async push() {
    const msg = await this.msg();
    for (const w of this.ctx.getWebSockets()) {
      try {
        w.send(msg);
      } catch {
        /* closed */
      }
    }
  }

  private limiter = new RateLimiter(); // (global edition) per hashed IP, in memory
  private ipSalt = crypto.randomUUID(); // changes with every start of this object: a hashed IP cannot be matched later

  /** The global edition: per-IP limits on 방 만들기, 1인 records and sign-up / log-in (src/net/ratelimit.ts). */
  private async limited(req: Request, path: string): Promise<boolean> {
    if (!GLOBAL || req.method !== 'POST') return false;
    const lim = GLOBAL_LIMITS[path];
    if (!lim) return false;
    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${this.ipSalt}|${ip}`)));
    const key = `${path}|${[...h.slice(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
    const now = Date.now();
    const day = GLOBAL_DAILY[path];
    return !this.limiter.allow(key, lim, now) || (!!day && !this.limiter.allow(`d${key}`, day, now));
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (await this.limited(req, url.pathname)) return Response.json({ ok: false, error: RATE_LIMITED_MSG }, { status: 429 });
    // records of the current season, or (?season=N, N = the 지난 시즌) the one before it, read only: every answer
    // carries `season` (the one shown), `cur` and `prev` (-1 = none) for the season selector
    const info = await this.season();
    const prev = prevSeason(info);
    const asked = url.searchParams.get('season');
    const past = asked !== null && Number(asked) === prev && prev >= 0;
    const season = past ? prev : info.no;
    const tag = { season, cur: info.no, prev };
    const withTitle = async (pr: Profile | undefined) => (pr ? { ...pr, ...tag, ti: (await this.titleOf(pr.pub)) || undefined } : null);
    if (url.pathname === '/profile') {
      const p = (url.searchParams.get('p') ?? '').replace(/[^0-9a-f]/g, '').slice(0, 16);
      return Response.json(await withTitle(p ? await this.ctx.storage.get<Profile>(profileKey(p, season)) : undefined));
    }
    if (url.pathname === '/daily') return this.dailyView(url.searchParams.get('day') ?? '');
    if (url.pathname === '/ach') return Response.json(await this.achView((url.searchParams.get('p') ?? '').replace(/[^0-9a-f]/g, '').slice(0, 16)), { headers: { 'Cache-Control': 'no-store' } });
    if (url.pathname === '/title') return this.setTitle(req);
    // 랭킹 (2026-12-10): the list alone (no ?me: the same for everyone, kept ~90 s at the edge: functions/api) and "my
    // rank" alone (?me=..&only=me: small, never cached); both from the ranking kept in memory (hofMem)
    const onlyMe = url.searchParams.get('only') === 'me';
    if (url.pathname === '/hof' && url.searchParams.get('mode') === 'vs') {
      // 2인 경쟁 rankings (승수, 승률) and my row in each
      const { all, ...h } = await this.vsReady(season, past);
      const me = (url.searchParams.get('me') ?? '').replace(/[^0-9a-f]/g, '').slice(0, 16);
      const pr = me ? await this.ctx.storage.get<Profile>(profileKey(me, season)) : undefined;
      const mine = myVsRanks(all, pr?.vs) ?? undefined;
      if (onlyMe) return Response.json({ ...tag, me: mine });
      return Response.json({ ...h, wins: await this.withTitles(h.wins ?? []), rate: await this.withTitles(h.rate ?? []), ...tag, me: mine });
    }
    if (url.pathname === '/hof') {
      const m = url.searchParams.get('mode');
      const mode: CoopMode = m === '4' ? 4 : m === '1' ? 1 : m === '3' ? 3 : m === '5' ? 5 : 2; // 2인 / 4인 / 개인 / 축성 / 증강 개인 rankings
      const tab = url.searchParams.get('tab'); // one ranking per request (avg / round / time / c100); absent = the three old ones
      const me = (url.searchParams.get('me') ?? '').replace(/[^0-9a-f]/g, '').slice(0, 16);
      if (tab === 'time' || tab === 'c100') {
        // 정복 시간 / 110R 클리어 횟수: the current season only (one key read + my profile)
        const cur = { ...tag, season: info.no };
        const { all, ...h } = await this.clearReady(info.no, mode);
        const pr = me ? await this.ctx.storage.get<Profile>(profileKey(me, info.no)) : undefined;
        const mine = myClearRanks(all, subProfile(pr, mode))?.[tab] ?? undefined;
        if (onlyMe) return Response.json({ ...cur, me: mine });
        return Response.json({ rows: await this.shown(h[tab], mode, info.no), ...cur, me: mine });
      }
      if (tab === 'duel') {
        // 일기토 승률 (1인): the rows of the ranking key already read for the others + my profile (no list of everyone:
        // my rank only when I am in the rows)
        const { all: _all, ...h } = await this.rankReady(season, mode, past);
        const pr = me ? await this.ctx.storage.get<Profile>(profileKey(me, season)) : undefined;
        const rows = await this.shown(h.duel ?? [], mode, season);
        const mine = duelValue(subProfile(pr, mode));
        const mineR = mine ? { ...mine, rank: rows.findIndex((r) => r.pub === me) + 1 } : undefined;
        return Response.json(onlyMe ? { ...tag, me: mineR } : { rows, ...tag, me: mineR });
      }
      if (tab === 'avg' || tab === 'round') {
        const { all, ...h } = await this.rankReady(season, mode, past);
        const pr = me ? await this.ctx.storage.get<Profile>(profileKey(me, season)) : undefined;
        const mine = myRanks(all, subProfile(pr, mode))?.[tab] ?? undefined;
        if (onlyMe) return Response.json({ ...tag, me: mine });
        return Response.json({ rows: await this.shown(h[tab], mode, season), ...tag, me: mine });
      }
      const { all, ...h } = await this.rankReady(season, mode, past);
      // my row under each column (?me=<pub>): one more read, my profile
      const pr = me ? await this.ctx.storage.get<Profile>(profileKey(me, season)) : undefined;
      return Response.json({ ...h, avg: await this.shown(h.avg, mode, season), round: await this.shown(h.round, mode, season), clears: await this.shown(h.clears, mode, season), ...tag, me: myRanks(all, subProfile(pr, mode)) ?? undefined });
    }
    if (url.pathname === '/game') {
      // 게임 상세: one read (immutable; the edge keeps it: functions/api/[[path]].ts)
      const p = (url.searchParams.get('p') ?? '').replace(/[^0-9a-f]/g, '').slice(0, 16);
      const at = Number(url.searchParams.get('at'));
      const det = p && Number.isSafeInteger(at) && at > 0 ? ((await this.ctx.storage.get<GameDetail>(detKey(season, p, at))) ?? null) : null;
      // today's 오늘의 도전: only its player (X-Samguk-U / X-Samguk-T) sees it, and nobody's copy is kept at the edge
      if (det?.dly && det.dly === (await this.dayNow())) {
        let me = await pubId((req.headers.get('X-Samguk-U') ?? '').slice(0, 64) || '-');
        const who = await this.identify((req.headers.get('X-Samguk-T') ?? '').slice(0, 400), '');
        if (who?.pub) me = who.pub;
        return Response.json(me === p ? det : { hidden: 1, dly: det.dly }, { headers: { 'Cache-Control': 'no-store' } });
      }
      return Response.json(det);
    }
    if (url.pathname === '/find') {
      const n = (url.searchParams.get('n') ?? '').trim().slice(0, 13);
      const p = n && (await this.ctx.storage.get<string>(nameKey(n)));
      return Response.json(await withTitle(p ? await this.ctx.storage.get<Profile>(profileKey(p, season)) : undefined));
    }
    if (url.pathname === '/solo/record') return Response.json(await this.soloRecord(await req.text().catch(() => '')));
    // 1인 game token: no storage at all (the first game, or after a lost one; the record's reply brings the next)
    if (url.pathname === '/solo/token') return Response.json({ tok: this.env.ADMIN_SECRET ? await issueToken(this.env.ADMIN_SECRET, Date.now()) : null });
    if (url.pathname.startsWith('/account/')) return this.account(req, url.pathname);
    // a start screen of a later deploy: restart onto the new code (the feeds reconnect; rooms' calls retry)
    if (isNewerBuild(url.searchParams.get('v') ?? '', BUILD_ID) && Date.now() - this.bornAt > RESTART_AFTER_MS) {
      console.log(`lobby: a newer build connected, restarting onto it (was ${BUILD_ID})`);
      this.ctx.abort('newer build');
    }
    if (url.pathname === '/create') {
      const b = (await req.json().catch(() => ({}))) as { mode?: unknown; easy?: unknown; daily?: unknown };
      if (b.daily === true) return Response.json(await this.createDaily(b as Record<string, unknown>));
      return Response.json(await this.create(roomMode(b.mode), b.easy === true));
    }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].send(await this.msg());
    // 오늘의 도전: this player's status, once (?p=<pub>&d=<device>)
    const me = (url.searchParams.get('p') ?? '').replace(/[^0-9a-f]/g, '').slice(0, 16);
    if (me) pair[1].send(JSON.stringify({ t: 'daily', ...(await this.dailyStatus(me, (url.searchParams.get('d') ?? '').slice(0, 40))) } satisfies LobbyMsg));
    // the start screen opened (or 새로고침): rooms that looked empty a while are checked once (after the reply)
    this.ctx.waitUntil(this.heal().catch(() => {}));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /** Called by the room (RPC) at a game's end: one profile write per recorded player + the hall of fame. */
  /** Called by a room at a 2인 경쟁 game's end: one profile write per player + the 경쟁 rankings. */
  async recordVs(rows: VsRow[], easy = false): Promise<number> {
    this.hofDirty();
    const season = (await this.season()).no;
    if (!easy && !this.rankBuilt.has(hofVsKey(season))) await this.vsReady(season);
    const n = await recordVs(this.ctx.storage, rows, season, easy);
    const now = Date.now();
    for (const r of rows) if (easy || r.res === 0) await this.achUpdate(r.pub, now, (st) => (easy ? (achEasy(st), []) : achVsWin(st, now)));
    this.holdersAt = 0;
    return n;
  }

  // ---------------------------------------------------------------- 업적 · 칭호 (src/net/achieve.ts)
  /** One player's achievements changed (one read + one write). */
  private async achUpdate(pub: string, at: number, f: (st: AchState) => string[]): Promise<string[]> {
    if (!pub) return [];
    const st = (await this.ctx.storage.get<AchState>(achKey(pub))) ?? emptyAch(at);
    const got = f(st);
    await this.ctx.storage.put(achKey(pub), st);
    if (got.length) console.log(`ach ${pub}: ${got.join(', ')}`);
    return got;
  }

  /** Called by a room at a game's end: the spectators who watched it ACH.specMs or longer. */
  async spectated(pubs: string[]): Promise<void> {
    const now = Date.now();
    for (const p of [...new Set(pubs)].slice(0, NET.maxSpectators)) await this.achUpdate(p, now, (st) => achSpectate(st, now));
  }

  private ttl: Record<string, string> | null = null; // pub -> chosen title (one read per wake-up)
  private async titleMap(): Promise<Record<string, string>> {
    return (this.ttl ??= (await this.ctx.storage.get<Record<string, string>>(TITLES_KEY)) ?? {});
  }
  private holders = new Map<string, Set<string>>();
  private holdersAt = 0;
  /** Who holds each seasonal title now (the current season's rankings; looked up again after a game or a minute). */
  private async seasonHolders(): Promise<Map<string, Set<string>>> {
    if (Date.now() - this.holdersAt < 60_000) return this.holders;
    const no = (await this.season()).no;
    const time: Partial<Record<CoopMode, HofRow[]>> = {};
    const round: Partial<Record<CoopMode, HofRow[]>> = {};
    const avg: Partial<Record<CoopMode, HofRow[]>> = {};
    const clears: Partial<Record<CoopMode, HofRow[]>> = {};
    for (const m of [1, 2, 4] as const) {
      // (the same two keys as before: 평균 피해량 1위 / 클리어 횟수 1위 come out of them too, no extra read)
      const hc = await this.ctx.storage.get<HofClear>(hofClearKey(m, no));
      const h = await this.ctx.storage.get<Hof>(hofKeyOf(m, no));
      time[m] = hc?.time ?? [];
      clears[m] = hc?.c100 ?? [];
      round[m] = h?.round ?? [];
      avg[m] = h?.avg ?? [];
    }
    this.holders = seasonHolders(time, round, (await this.ctx.storage.get<HofVs>(hofVsKey(no)))?.wins ?? [], avg, clears);
    this.holdersAt = Date.now();
    return this.holders;
  }
  /** The title a player shows now ('' = none; a seasonal one only while held). */
  async titleOf(pub: string): Promise<string> {
    const id = pub ? (await this.titleMap())[pub] : '';
    if (!id) return '';
    if (isSeasonTitle(id) && !(await this.seasonHolders()).get(id)?.has(pub)) return '';
    return id;
  }
  /** Rows with their players' titles. */
  private async withTitles<T extends { pub: string }>(rows: T[]): Promise<(T & { ti?: string })[]> {
    const out: (T & { ti?: string })[] = [];
    for (const r of rows) {
      const ti = await this.titleOf(r.pub);
      out.push(ti ? { ...r, ti } : r);
    }
    return out;
  }
  /** GET /ach?p=<pub>: a player's achievements, the titles they may show and the one shown. */
  private async achView(pub: string) {
    const st = pub ? ((await this.ctx.storage.get<AchState>(achKey(pub))) ?? null) : null;
    return { st, titles: titlesOf(st, pub, await this.seasonHolders()), ti: await this.titleOf(pub), season: (await this.season()).no };
  }
  /** POST /title {pid, u, t, nick, title}: show a title ('' = none). The same identity as a room's. */
  private async setTitle(req: Request): Promise<Response> {
    const b = (await req.json().catch(() => ({}))) as { pid?: unknown; u?: unknown; t?: unknown; nick?: unknown; title?: unknown };
    const pid = typeof b.pid === 'string' ? b.pid.slice(0, 64) : '';
    if (!pid) return Response.json({ ok: false }, { status: 400 });
    let pub = await pubId((typeof b.u === 'string' ? b.u.slice(0, 64) : '') || pid);
    const who = await this.identify(typeof b.t === 'string' ? b.t.slice(0, 400) : '', cleanNick(typeof b.nick === 'string' ? b.nick : '', GUEST));
    if (who?.pub) pub = who.pub;
    const id = typeof b.title === 'string' ? b.title.slice(0, 40) : '';
    const st = (await this.ctx.storage.get<AchState>(achKey(pub))) ?? null;
    if (id && !titleValid(id, st, pub, await this.seasonHolders())) return Response.json({ ok: false, error: '아직 얻지 못한 칭호예요' }, { status: 400 });
    const map = await this.titleMap();
    if (id) map[pub] = id;
    else delete map[pub];
    await this.ctx.storage.put(TITLES_KEY, map);
    if (st) {
      st.title = id;
      await this.ctx.storage.put(achKey(pub), st);
    }
    return Response.json({ ok: true, ti: await this.titleOf(pub) });
  }

  /** The 경쟁 rankings with their `all` lists (built once from every profile of the season when missing; a past
   *  season's are frozen at its end, else built in memory only: read only). */
  // 랭킹 in memory (2026-12-10): a ranking key read once is kept HOF_MEM_MS (the list and "my rank" are separate
  // requests now: no second read); anything that writes rankings clears it (hofDirty)
  private hofMem = new Map<string, { at: number; v: unknown }>();
  private memGet<T>(key: string): T | undefined {
    const m = this.hofMem.get(key);
    return m && Date.now() - m.at < HOF_MEM_MS ? (m.v as T) : undefined;
  }
  private memSet<T>(key: string, v: T): T {
    this.hofMem.set(key, { at: Date.now(), v });
    return v;
  }
  private hofDirty() {
    this.hofMem.clear();
  }

  private async vsReady(season: number, readOnly = false): Promise<HofVs> {
    const key = hofVsKey(season);
    const hit = this.memGet<HofVs>(key);
    if (hit) return hit;
    const h: HofVs = { ...emptyHofVs(), ...((await this.ctx.storage.get<HofVs>(key)) ?? {}) };
    if (!h.all) {
      const profiles = await this.ctx.storage.list<Profile>({ prefix: profileKey('', season) });
      h.all = buildVsAll(profiles.values());
      if (!readOnly) await this.ctx.storage.put(key, h);
    }
    this.rankBuilt.add(key);
    return this.memSet(key, h);
  }

  /** A game's end with no records to write: its usage estimate and who was watched (one call). */
  async finish(extra: { gbs?: number; watched?: string[] }): Promise<void> {
    if (extra.gbs) await this.addUsage(extra.gbs);
    if (extra.watched?.length) await this.spectated(extra.watched);
  }

  async record(games: PlayerGame[], mode: CoopMode = 2, easy = false, flag?: ClearFlag, replay?: ReplayData, daily?: string, extra?: { gbs?: number; watched?: string[] }): Promise<number> {
    if (extra) await this.finish(extra).catch(() => {}); // (riding along: one lobby call at a game's end)
    this.hofDirty();
    if (flag) await this.addFlag(flag);
    if (!games.length) return 0;
    const season = (await this.season()).no;
    if (!easy && !this.rankBuilt.has(hofKeyOf(mode, season))) await this.rankReady(season, mode);
    if (!easy && games.some((g) => g.row.conquered) && !this.rankBuilt.has(hofClearKey(mode, season))) await this.clearReady(season, mode);
    // 1인 기록 검증: a game that would show in a ranking keeps its input log for the offline check (others: the result only)
    const cand = replay && (mode === 1 || mode === 5) && !easy ? new Set<string>() : undefined;
    const st = this.ctx.storage;
    const kv: KV = { get: (k) => st.get(k), put: (k, v) => st.put(k, v), putMany: (e) => st.put(e), del: (ks) => st.delete(ks) };
    for (const g of games) {
      const ti = g.det ? await this.titleOf(g.p.pub) : '';
      if (ti && g.det) g.det.ti = ti; // (게임 상세: the title shown when it was played)
    }
    if (daily) for (const g of games) if (g.det) g.det.dly = daily; // (게임 상세: hidden from others until the day ends)
    // the round the game's kills and damage back, in the records and the achievements (the offline check and 오늘의 도전's row keep what the game reported)
    const backed = easy ? games : games.map((g) => backedGame(g, mode));
    for (const [i, g] of games.entries()) if (backed[i] !== g) console.log(`records: round ${g.row.round} cut to ${backed[i].row.round} (${g.kills} kills, ${Math.round(g.row.dmg)} damage)`);
    const writes = await recordGames(kv, backed, season, mode, easy, { cand, tabs: CAND_TABS });
    if (cand?.size && replay) for (const g of games) if (cand.has(g.p.pub) && !daily) await this.addPending(g, season, replay, undefined, mode === 5 ? 5 : 1);
    // 오늘의 도전: into the day's ranking, waiting for the offline check (⏳) like a ranking candidate
    if (daily && mode === 1 && !easy) for (const g of games) await this.dailyRecord(daily, g, season, replay);
    // 업적: one read + one write per player (쉬움: only the mark that 고행 is out)
    for (const g of backed) await this.achUpdate(g.p.pub, g.row.at, (st) => (easy ? (achEasy(st), []) : achGame(st, achGameOf(g, mode))));
    this.holdersAt = 0; // (a ranking may have changed: the seasonal titles are looked up again)
    return writes;
  }

  // ---------------------------------------------------------------- 1인 기록 검증 (offline check, scripts/verify.ts)
  private vpend: PendingRow[] | null = null; // the candidates waiting (one read per wake-up)
  private async pendingList(): Promise<PendingRow[]> {
    this.vpend ??= (await this.ctx.storage.get<PendingRow[]>(VPEND_KEY)) ?? [];
    return this.vpend;
  }
  /** A ranking candidate: its log under vlog:<id> and a row in the waiting list (two writes, candidates only). */
  private async addPending(g: PlayerGame, season: number, r: ReplayData, daily?: string, mode: 1 | 5 = 1) {
    const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    const claim: Claim = { round: g.row.round, won: g.row.won, conquered: !!g.row.conquered, dmg: g.row.dmg, kills: g.kills };
    const log = typeof r.log === 'string' ? r.log : await packLogServer(r.log);
    const e: VerifyEntry = { id, src: r.src, pub: g.p.pub, nick: g.p.nick, season, mode, at: g.row.at, t0: r.t0, build: r.build, roster: r.roster, seed: r.seed, easy: r.easy, ...(r.daily ? { daily: true as const } : {}), ...(r.aug ? { aug: true as const } : {}), ticks: r.ticks, log, claim, ...(r.lv ? { lv: r.lv } : {}) };
    await this.ctx.storage.put(`vlog:${id}`, e);
    const list = await this.pendingList();
    list.push({ id, pub: g.p.pub, mode, season, at: g.row.at, ...(daily ? { daily } : {}) });
    if (list.length > VPEND_MAX) for (const old of list.splice(0, list.length - VPEND_MAX)) await this.ctx.storage.delete(`vlog:${old.id}`);
    await this.ctx.storage.put(VPEND_KEY, list);
  }
  /** "검증 대기": this player's row in this mode's rankings has a game waiting for the check. */
  private async pendingSet(mode: CoopMode, season: number): Promise<Set<string>> {
    return new Set((await this.pendingList()).filter((p) => p.mode === mode && p.season === season).map((p) => p.pub));
  }
  /** Rows as shown: the top RECORDS.hof, "검증 대기" marked (p: 1). */
  private async shown(rows: HofRow[] | undefined, mode: CoopMode, season: number): Promise<(HofRow & { p?: 1 })[]> {
    const wait = await this.pendingSet(mode, season);
    return this.withTitles((rows ?? []).slice(0, RECORDS.hof).map((r) => (wait.has(r.pub) ? { ...r, p: 1 as const } : r)));
  }
  async verifyPending(): Promise<VerifyEntry[]> {
    const ids = (await this.pendingList()).map((p) => `vlog:${p.id}`);
    const out: VerifyEntry[] = [];
    for (let i = 0; i < ids.length; i += 100) for (const v of (await this.ctx.storage.get<VerifyEntry>(ids.slice(i, i + 100))).values()) out.push(v);
    return out;
  }
  /**
   * Results of the offline check: verified = the badge goes; rejected = the player is hidden from that mode's rankings;
   * old = cannot be checked (a build the checker cannot replay): the game leaves the waiting list and stays in the
   * rankings with no badge, like the records from before the check existed.
   */
  async verifyResult(results: { id: string; ok: boolean; why: string; old?: true }[]): Promise<{ verified: number; rejected: number; old: number }> {
    this.hofDirty();
    const list = await this.pendingList();
    let verified = 0;
    let rejected = 0;
    let old = 0;
    const log = (await this.ctx.storage.get<VerifyLog[]>(VRES_KEY)) ?? [];
    for (const r of results) {
      const i = list.findIndex((p) => p.id === r.id);
      if (i < 0) continue;
      const [row] = list.splice(i, 1);
      const e = await this.ctx.storage.get<VerifyEntry>(`vlog:${r.id}`);
      await this.ctx.storage.delete(`vlog:${r.id}`);
      log.unshift({ id: r.id, pub: row.pub, nick: e?.nick ?? '', season: row.season, ok: r.ok || !!r.old, why: r.why, at: Date.now() });
      if (row.daily) await this.dailyChecked(row.daily, row.pub, r.ok || !!r.old, row.at);
      if (r.old) old++;
      else if (r.ok) {
        verified++;
        if (e && row.mode === 5) await this.raiseAugBest(row.pub, row.season, e.claim, e.at); // (a game cut by the old floor)
      } else {
        rejected++;
        await this.hidePlayer(row.pub, row.mode, row.season, `검증 실패: ${r.why}`.slice(0, 200), true);
      }
    }
    await this.ctx.storage.put(VPEND_KEY, list);
    await this.ctx.storage.put(VRES_KEY, log.slice(0, 300));
    return { verified, rejected, old };
  }
  /** A verified 증강 개인 record: the replay proved the claimed round, so a best round that was cut below it (before the
   *  floor of mode 5 was right) is raised, in the profile and the hof5 'round' row. */
  private async raiseAugBest(pub: string, season: number, claim: { round: number; won: boolean; conquered: boolean }, at: number) {
    const key = profileKey(pub, season);
    const pr = await this.ctx.storage.get<Profile>(key);
    if (!pr) return;
    const dk = detKey(season, pub, at);
    const det = await this.ctx.storage.get<GameDetail>(dk);
    const before = det?.round;
    const lastHit = raiseVerifiedGame(pr, det, claim, at);
    if (det && det.round !== before) await this.ctx.storage.put(dk, det);
    const bestHit = raiseVerifiedBest(pr, 5, claim.round, at);
    if (!lastHit && !bestHit) return;
    await this.ctx.storage.put(key, pr);
    if (bestHit && pr.aug) {
      const hk = hofKeyOf(5, season);
      const h = await this.ctx.storage.get<Hof>(hk);
      if (h) await this.ctx.storage.put(hk, updateHof(h, { ...pr.aug, pub: pr.pub, nick: pr.nick }));
    }
    console.log(`records: raised ${pr.nick} (${pub}) 증강 개인 game ${at} to round ${claim.round} (verified)`);
  }

  /** Hide (or show again) a player in one mode's rankings of a season: Profile.hide on that mode's record (the data
   *  stays), the rows taken out of that mode's ranking keys (or put back). */
  async hidePlayer(pub: string, mode: CoopMode, season: number | undefined, why: string, on: boolean): Promise<{ ok: boolean; nick?: string }> {
    this.hofDirty();
    const no = season ?? (await this.season()).no;
    const key = profileKey(pub, no);
    const pr = await this.ctx.storage.get<Profile>(key);
    const sub = subProfile(pr, mode);
    if (!pr || !sub) return { ok: false };
    if (on) sub.hide = { why, at: Date.now() };
    else delete sub.hide;
    await this.ctx.storage.put(key, pr);
    const hk = hofKeyOf(mode, no);
    const h = await this.ctx.storage.get<Hof>(hk);
    if (h) await this.ctx.storage.put(hk, updateHof(h, { ...sub, pub: pr.pub, nick: pr.nick }));
    const ck = hofClearKey(mode, no);
    const hc = await this.ctx.storage.get<HofClear>(ck);
    if (hc) await this.ctx.storage.put(ck, updateHofClear(hc, sub, pr.pub, pr.nick, null));
    if (on) {
      // its waiting checks are moot now
      const list = await this.pendingList(); // (in place: verifyResult holds the same list)
      for (let i = list.length - 1; i >= 0; i--) {
        const x = list[i];
        if (x.pub !== pub || x.mode !== mode || x.season !== no) continue;
        await this.ctx.storage.delete(`vlog:${x.id}`);
        list.splice(i, 1);
      }
      await this.ctx.storage.put(VPEND_KEY, list);
    }
    console.log(`records: ${on ? 'hid' : 'showed'} ${pr.nick} (${pub}) in the ${mode}인 rankings of season ${no}: ${why}`);
    return { ok: true, nick: pr.nick };
  }

  /** A flagged final-round clear for the admin (one read + one write; only for flagged clears). */
  private async addFlag(f: ClearFlag) {
    console.log('clear flagged', JSON.stringify(f));
    const list = (await this.ctx.storage.get<ClearFlag[]>(FLAGS_KEY)) ?? [];
    await this.ctx.storage.put(FLAGS_KEY, [f, ...list].slice(0, CLEAR.flags));
  }
  async clearFlags(): Promise<ClearFlag[]> {
    return (await this.ctx.storage.get<ClearFlag[]>(FLAGS_KEY)) ?? [];
  }

  /** The 정복 시간 / 110R 클리어 횟수 rankings with their `all` lists, kept up by each clear. A missing key is an empty
   *  ranking (no 110R clear before 2026-11-14: no profile read); one of an older rule is rebuilt from the profiles. */
  private async clearReady(season: number, mode: CoopMode): Promise<HofClear> {
    const key = hofClearKey(mode, season);
    const hit = this.memGet<HofClear>(key);
    if (hit) return hit;
    let h: HofClear = { ...emptyHofClear(), ...((await this.ctx.storage.get<HofClear>(key)) ?? {}) };
    if (!h.all || h.rule !== CLEAR_RULE) {
      const profiles = await this.ctx.storage.list<Profile>({ prefix: profileKey('', season) });
      h = rebuildHofClear(profiles.values(), mode);
      await this.ctx.storage.put(key, h);
      console.log(`records: built ${key} from ${profiles.size} profiles`);
    }
    this.rankBuilt.add(key);
    return this.memSet(key, h);
  }

  private soloAt = new Map<string, number>(); // per player: when their last 1인 record was taken (in memory)
  /**
   * 1인: the one record of a game played on the player's own device ({pid, u, t, nick, sum, playMs}): who they are (the
   * same identity as in a room), plausible numbers (records.ts soloGame), not twice in a row (SOLO.minGapMs). One
   * profile write + the 1인 ranking (+ a name write when new).
   */
  private async soloRecord(raw: string): Promise<{ ok: boolean; counted?: boolean; error?: string; next?: string }> {
    // every reply brings the token of the player's next game (no request of its own for it)
    const next = this.env.ADMIN_SECRET ? await issueToken(this.env.ADMIN_SECRET, Date.now()) : undefined;
    const r = await this.soloRecordIn(raw);
    return { ...r, ...(next ? { next } : {}) };
  }

  private async soloRecordIn(raw: string): Promise<{ ok: boolean; counted?: boolean; error?: string }> {
    if (raw.length > SOLO_MAX_BODY) return { ok: false, error: 'too large' };
    let b: { pid?: unknown; u?: unknown; t?: unknown; nick?: unknown; sum?: unknown; playMs?: unknown; tok?: unknown; log?: unknown; build?: unknown; roster?: unknown; ticks?: unknown; lv?: unknown };
    try {
      b = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'bad request' };
    }
    const pid = typeof b.pid === 'string' ? b.pid.slice(0, 64) : '';
    if (!pid) return { ok: false, error: 'bad request' };
    let nick = cleanNick(typeof b.nick === 'string' ? b.nick : '', GUEST);
    let pub = await pubId((typeof b.u === 'string' ? b.u.slice(0, 64) : '') || pid);
    const who = await this.identify(typeof b.t === 'string' ? b.t.slice(0, 400) : '', nick);
    if (who) {
      nick = who.nick;
      if (who.pub) pub = who.pub;
    }
    const now = Date.now();
    if (now - (this.soloAt.get(pub) ?? 0) < SOLO.minGapMs) return { ok: false, error: 'too soon' };
    const game = soloGame(b.sum, b.playMs, { pub, nick }, now);
    if (!game) return { ok: true, counted: false }; // (round 1 never reached, or numbers that cannot be)
    // 기록 검증: the game must name a token we issued, newer than the last one this player used (one token = one game),
    // issued long enough ago for the rounds claimed (server clock); no simulation here
    const tok = this.env.ADMIN_SECRET ? await verifyGameToken(this.env.ADMIN_SECRET, b.tok) : null;
    if (!tok) return { ok: true, counted: false, error: 'no game token' };
    const season = (await this.season()).no;
    const easy = !!(b.sum as { easy?: unknown } | undefined)?.easy;
    const pr = await this.ctx.storage.get<Profile>(profileKey(pub, season)); // (cached: recordGames reads it again)
    const part = easy ? pr?.one?.easy : pr?.one;
    if (tok.t <= (part?.tokT ?? 0)) return { ok: true, counted: false, error: 'token used' };
    if (now - tok.t < game.row.round * SOLO.minMsPerRound || Number(b.playMs) > now - tok.t + 60_000) return { ok: true, counted: false, error: 'too fast' };
    game.tok = tok.t;
    this.soloAt.set(pub, now);
    if (this.soloAt.size > 500) for (const [k, t] of this.soloAt) if (now - t > SOLO.minGapMs) this.soloAt.delete(k);
    const log = typeof b.log === 'string' && b.log.length < SOLO_MAX_LOG ? b.log : '';
    const ticks = Number(b.ticks);
    const replay: ReplayData | undefined = log && Number.isInteger(ticks) ? { src: 'solo', t0: tok.t, build: String(b.build ?? '').slice(0, 40), roster: Number.isInteger(b.roster) ? Number(b.roster) : 1, seed: tok.s, easy, ticks, log, ...([2, 3, 4].includes(Number(b.lv)) ? { lv: Number(b.lv) } : {}) } : undefined;
    await this.record([game], 1, easy, undefined, replay); // (1인: the client's own game)
    return { ok: true, counted: true };
  }

  private rankBuilt = new Set<string>(); // ranking keys known to have their `all` lists (this wake-up)
  /** A ranking key with its `all` lists ("my rank"): built once from every profile of the season when missing. */
  private async rankReady(season: number, mode: CoopMode, readOnly = false): Promise<Hof> {
    const key = hofKeyOf(mode, season);
    const hit = this.memGet<Hof>(key);
    if (hit) return hit;
    let h: Hof = { ...emptyHof(), ...((await this.ctx.storage.get<Hof>(key)) ?? {}) };
    if (!h.all || h.rule !== RANK_RULE) {
      // no "my rank" lists yet, or built under an older rule (RANK_RULE): rows and lists again from every profile
      const profiles = await this.ctx.storage.list<Profile>({ prefix: profileKey('', season) });
      h = rebuildHof(profiles.values(), mode);
      if (!readOnly) await this.ctx.storage.put(key, h);
      console.log(`records: built the rank lists of ${key} from ${profiles.size} profiles`);
    }
    this.rankBuilt.add(key);
    return this.memSet(key, h);
  }

  // ---------------------------------------------------------------- 오늘의 도전 (src/net/daily.ts)
  private dayCur = ''; // the day last seen (memory; DAILY_DAY_KEY in storage)
  /** Today (KST; global: UTC). A new day first closes the old one: its top 10 into the history, its #1 the
   *  achievement, its attempts and full ranking removed. */
  private async dayNow(): Promise<string> {
    const day = dayKey(Date.now(), GLOBAL);
    if (day === this.dayCur) return day;
    const old = (await this.ctx.storage.get<string>(DAILY_DAY_KEY)) ?? '';
    if (old && old !== day) await this.closeDay(old);
    if (old !== day) await this.ctx.storage.put(DAILY_DAY_KEY, day);
    this.dayCur = day;
    return day;
  }
  private async closeDay(day: string) {
    const rows = (await this.ctx.storage.get<DailyRow[]>(dailyRankKey(day))) ?? [];
    const hist = (await this.ctx.storage.get<DailyDay[]>(DAILY_HIST_KEY)) ?? [];
    if (rows.length) await this.ctx.storage.put(DAILY_HIST_KEY, [{ day, top: rows.slice(0, DAILY.top) }, ...hist.filter((h) => h.day !== day)].slice(0, DAILY.days));
    // 오늘의 도전 1위: the best checked game of the day (a game still waiting: the best of all)
    const win = rows.find((r) => !r.p) ?? rows[0];
    if (win) await this.achUpdate(win.pub, Date.now(), (st) => achDailyWin(st, Date.now()));
    const keys = [...(await this.ctx.storage.list({ prefix: `dly:${day}:` })).keys(), dailyRankKey(day)];
    for (let i = 0; i < keys.length; i += 128) await this.ctx.storage.delete(keys.slice(i, i + 128));
    console.log(`daily ${day} closed: ${rows.length} players, #1 ${win?.nick ?? '-'}`);
  }
  private seeds = new Map<string, number>();
  private async daySeed(day: string): Promise<number> {
    let s = this.seeds.get(day);
    if (s === undefined) this.seeds.set(day, (s = await dailySeed(this.env.ADMIN_SECRET || 'samguk-daily', day)));
    return s;
  }
  /** 오늘의 도전 asked ({pid, u, t, nick, dev}): a new run (a 1인 어려움 room on the day's seed), the player's own run
   *  again (back after a crash), or why not (one a day per player and per device). */
  private async createDaily(b: Record<string, unknown>): Promise<{ room: number; resume?: true; day: string } | { error: string; day?: string }> {
    const day = await this.dayNow();
    const pid = typeof b.pid === 'string' ? b.pid.slice(0, 64) : '';
    const dev = typeof b.dev === 'string' ? b.dev.replace(/[^0-9a-z-]/gi, '').slice(0, 40) : '';
    if (!pid || !dev) return { error: '잘못된 요청' };
    let pub = await pubId((typeof b.u === 'string' ? b.u.slice(0, 64) : '') || pid);
    const who = await this.identify(typeof b.t === 'string' ? b.t.slice(0, 400) : '', cleanNick(typeof b.nick === 'string' ? b.nick : '', GUEST));
    if (who?.pub) pub = who.pub;
    const rooms = await this.load();
    const live = (a: DailyAttempt) => rooms[a.room]?.daily === day && rooms[a.room]?.owner === a.pub;
    await this.dailyLostCheck(day, pub, live);
    const [byUser, byDev] = [await this.ctx.storage.get<DailyAttempt>(attemptKey(day, 'u', pub)), await this.ctx.storage.get<DailyAttempt>(attemptKey(day, 'd', dev))];
    const d = dailyDecision(byUser, byDev, pub, live);
    if (d.go === 'resume') return { room: d.room, ...(d.sit ? {} : { resume: true as const }), day };
    if (d.go === 'no') return { error: d.why, day };
    const made = await this.create('solo', false, { day, owner: pub });
    if ('error' in made) return { ...made, day };
    // (a run given back: the day's retries used stay counted)
    const rt = Math.max(byUser?.rt ?? 0, byDev?.pub === pub ? (byDev.rt ?? 0) : 0);
    const nick = (who?.nick ?? cleanNick(typeof b.nick === 'string' ? b.nick : '', GUEST)).slice(0, 13);
    const a: DailyAttempt = { pub, dev, room: made.room, at: Date.now(), st: 'made', nick, ...(rt ? { rt } : {}) };
    await this.ctx.storage.put({ [attemptKey(day, 'u', pub)]: a, [attemptKey(day, 'd', dev)]: a });
    return { room: made.room, day };
  }
  /** Called by a 오늘의 도전 room when its player starts: the attempt counts from now (false: it was used already). */
  async dailyStart(day: string, pub: string): Promise<boolean> {
    if (day !== (await this.dayNow())) return false; // (made yesterday: a new day, a new seed)
    const a = await this.ctx.storage.get<DailyAttempt>(attemptKey(day, 'u', pub));
    if (!a || a.st !== 'made') return false;
    const { vd: _vd, ...rest } = a;
    const next: DailyAttempt = { ...rest, st: 'play', at: Date.now() };
    await this.ctx.storage.put({ [attemptKey(day, 'u', pub)]: next, [attemptKey(day, 'd', a.dev)]: next });
    if (!a.rt && !_vd) await this.achUpdate(pub, Date.now(), (st) => achDaily(st, Date.now()));
    return true;
  }
  /** A started run whose room is gone (the room lost it and closed, or its end never reached the Lobby): the server's
   *  fault (the player's own drops end in dailyEnd), so given back once (dailyVoid). */
  private async dailyLostCheck(day: string, pub: string, live: (a: DailyAttempt) => boolean, nick = '') {
    const a = await this.ctx.storage.get<DailyAttempt>(attemptKey(day, 'u', pub));
    if (a?.st === 'play' && !live(a)) await this.dailyVoid(day, pub, 'auto', '방 사라짐 (배포 / 서버 오류)', nick);
  }
  /** A 오늘의 도전 run given back: by the server (a run it lost; DAILY.retries a day, then it counts) or by the admin
   *  (always; that day's ranking row goes). Every one is logged (DAILY_VOID_KEY). Returns whether it was given back. */
  async dailyVoid(day: string, pub: string, by: 'auto' | 'admin', why: string, nick = '', room = -1): Promise<boolean> {
    const a = await this.ctx.storage.get<DailyAttempt>(attemptKey(day, 'u', pub));
    if (!a || (by === 'auto' && a.st !== 'play')) return !!a && a.st !== 'done'; // (nothing to give back: may it be played?)
    const { next, ok } = voidAttempt(a, by, room);
    await this.ctx.storage.put({ [attemptKey(day, 'u', pub)]: next, [attemptKey(day, 'd', a.dev)]: next });
    const key = dailyRankKey(day);
    const rows = (await this.ctx.storage.get<DailyRow[]>(key)) ?? [];
    const row = rows.find((r) => r.pub === pub);
    if (ok && by === 'admin' && row) await this.ctx.storage.put(key, rows.filter((r) => r !== row));
    const log = (await this.ctx.storage.get<DailyVoid[]>(DAILY_VOID_KEY)) ?? [];
    const name = nick || a.nick || row?.nick;
    const e: DailyVoid = { at: Date.now(), day, pub, ...(name ? { nick: name } : {}), by, why: why.slice(0, 120), ok };
    await this.ctx.storage.put(DAILY_VOID_KEY, [e, ...log].slice(0, DAILY.voidLog));
    console.log(`daily ${day}: run ${ok ? 'given back' : 'NOT given back (retry used)'} (${by}: ${e.why})`);
    return ok;
  }
  /** Admin: give a player's run of a day (default today) back; `who` a nickname or a pub. */
  async dailyReset(who: string, day = '', why = ''): Promise<{ ok: boolean; pub?: string; day: string; error?: string }> {
    const d = day || (await this.dayNow());
    let pub = (await this.ctx.storage.get<DailyAttempt>(attemptKey(d, 'u', who))) ? who : await this.ctx.storage.get<string>(nameKey(who));
    if (!pub) pub = ((await this.ctx.storage.get<DailyRow[]>(dailyRankKey(d))) ?? []).find((r) => r.nick === who)?.pub;
    if (!pub) pub = [...(await this.ctx.storage.list<DailyAttempt>({ prefix: `dly:${d}:u:` })).values()].find((x) => x.nick === who)?.pub;
    if (!pub) return { ok: false, day: d, error: 'no such player' };
    if (!(await this.ctx.storage.get<DailyAttempt>(attemptKey(d, 'u', pub)))) return { ok: false, pub, day: d, error: 'no run that day' };
    const ok = await this.dailyVoid(d, pub, 'admin', why || '관리자', pub === who ? '' : who);
    return { ok, pub, day: d };
  }
  /** Admin: a game's row out of a day's ranking (today's or that day's top 10). The run stays used. */
  async dailyRemove(day: string, pub: string, at?: number): Promise<{ removed: number }> {
    const count = async () => ((await this.ctx.storage.get<DailyRow[]>(dailyRankKey(day))) ?? (await this.ctx.storage.get<DailyDay[]>(DAILY_HIST_KEY))?.find((h) => h.day === day)?.top ?? []).filter((r) => r.pub === pub && (at === undefined || r.at === at)).length;
    const removed = await count();
    if (removed) await this.dailyChecked(day, pub, false, at);
    return { removed };
  }
  /** Admin: the given-back runs, newest first. */
  async dailyVoids(): Promise<DailyVoid[]> {
    return (await this.ctx.storage.get<DailyVoid[]>(DAILY_VOID_KEY)) ?? [];
  }
  /** Called by a 오늘의 도전 room when the run is over (any way): locked until the next day. */
  async dailyEnd(day: string, pub: string, room?: number): Promise<void> {
    const a = await this.ctx.storage.get<DailyAttempt>(attemptKey(day, 'u', pub));
    // (given back meanwhile, or a new run in another room: not this run's to end)
    if (!a || a.st !== 'play' || (room !== undefined && a.room !== room)) return;
    const next: DailyAttempt = { ...a, st: 'done' };
    await this.ctx.storage.put({ [attemptKey(day, 'u', pub)]: next, [attemptKey(day, 'd', a.dev)]: next });
  }
  /** A finished 오늘의 도전 game: its row in the day's ranking (⏳ until checked) and its input log for the check. */
  private async dailyRecord(day: string, g: PlayerGame, season: number, replay?: ReplayData) {
    const key = dailyRankKey(day);
    const rows = (await this.ctx.storage.get<DailyRow[]>(key)) ?? [];
    const row: DailyRow = { ...dailyRowOf({ pub: g.p.pub, nick: g.p.nick, round: g.row.round, ms: g.row.conquered ? (g.row.ms ?? 0) : 0, dmg: g.row.dmg, kills: g.kills, at: g.row.at }), ...(replay ? { p: 1 as const } : {}) };
    if (row.rc) console.log(`daily ${day}: round ${row.rc} cut to ${row.round} (${g.kills} kills, ${row.dmg} damage)`);
    await this.ctx.storage.put(key, addDailyRow(rows, row));
    if (replay) await this.addPending(g, season, replay, day);
  }
  /** The offline check of a 오늘의 도전 game: the ⏳ goes, or the row goes (today's ranking or that day's top 10). */
  private async dailyChecked(day: string, pub: string, ok: boolean, at?: number) {
    // (that game's row only: a run given back and played again has a new one)
    const its = (r: DailyRow) => r.pub === pub && (at === undefined || r.at === at);
    const fix = (rows: DailyRow[]) => (ok ? rows.map((r) => (its(r) ? (({ p: _p, ...x }) => x)(r) : r)) : rows.filter((r) => !its(r)));
    const key = dailyRankKey(day);
    const rows = await this.ctx.storage.get<DailyRow[]>(key);
    if (rows) return void (await this.ctx.storage.put(key, fix(rows)));
    const hist = (await this.ctx.storage.get<DailyDay[]>(DAILY_HIST_KEY)) ?? [];
    const h = hist.find((x) => x.day === day);
    if (h) ((h.top = fix(h.top)), await this.ctx.storage.put(DAILY_HIST_KEY, hist));
  }
  /** The start screen's 오늘의 도전 line for one player. */
  private async dailyStatus(pub: string, dev: string): Promise<DailyStatus> {
    const day = await this.dayNow();
    const rooms = await this.load();
    const isLive = (x: DailyAttempt) => rooms[x.room]?.daily === day && rooms[x.room]?.owner === x.pub;
    await this.dailyLostCheck(day, pub, isLive);
    const a = (await this.ctx.storage.get<DailyAttempt>(attemptKey(day, 'u', pub))) ?? (dev ? await this.ctx.storage.get<DailyAttempt>(attemptKey(day, 'd', dev)) : undefined);
    const live = !!a && isLive(a);
    if (a?.vd && a.st === 'made' && a.pub === pub) return { day, st: 'none', retry: 1 };
    if (!a || (a.st === 'made' && !live)) return { day, st: 'none' };
    if (a.st !== 'done' && live && a.pub === pub) return { day, st: 'play', room: a.room };
    const rows = (await this.ctx.storage.get<DailyRow[]>(dailyRankKey(day))) ?? [];
    const rank = dailyRank(rows, pub);
    return { day, st: 'done', ...(rank ? { rank } : {}), n: rows.length };
  }
  /** GET /daily: today's whole ranking (with titles) and the past days' top 10. Cached at the edge a little while. */
  private async dailyView(_asked: string): Promise<Response> {
    const day = await this.dayNow();
    const rows = await this.withTitles((await this.ctx.storage.get<DailyRow[]>(dailyRankKey(day))) ?? []);
    const hist = (await this.ctx.storage.get<DailyDay[]>(DAILY_HIST_KEY)) ?? [];
    return Response.json({ day, rows, hist }, { headers: { 'Cache-Control': 'public, max-age=30' } });
  }

  private maint: string | null = null; // 서버 패치 중 message ('' = off), one read per wake-up
  async maintenance(): Promise<string> {
    this.maint ??= (await this.ctx.storage.get<string>('maintenance')) ?? '';
    return this.maint;
  }
  /** Admin: turn 서버 패치 중 on (message) or off (''); the start screens update at once. */
  async setMaintenance(msg: string): Promise<void> {
    this.maint = msg;
    await this.ctx.storage.put('maintenance', msg);
    await this.push();
  }

  private seasonInfo: SeasonInfo | null = null;
  /** The current season (one read per wake-up); 0 = before seasons. */
  private async season(): Promise<SeasonInfo> {
    this.seasonInfo ??= (await this.ctx.storage.get<SeasonInfo>(SEASON_KEY)) ?? { no: 0, startedAt: 0 };
    return this.seasonInfo;
  }

  /** Admin: archive this season's top 3 of each ranking (지난 시즌) and start the next one (two writes). */
  async endSeason(to?: number): Promise<{ ended: number; started: number; archived: boolean }> {
    this.hofDirty();
    const cur = await this.season();
    if (to !== undefined && to <= cur.no) throw new Error(`season ${to} is not after ${cur.no}`);
    // freeze the ending season's "my rank" lists, so its read-only view (지난 시즌) never writes later
    for (const mode of [1, 2, 4] as const) await this.rankReady(cur.no, mode);
    await this.vsReady(cur.no);
    const now = Date.now();
    const past = archiveSeason(cur, { ...emptyHof(), ...((await this.ctx.storage.get<Hof>(hofKey(cur.no))) ?? {}) }, now);
    if (past) await this.ctx.storage.put(PAST_SEASONS_KEY, [...((await this.ctx.storage.get<PastSeason[]>(PAST_SEASONS_KEY)) ?? []), past]);
    this.seasonInfo = { no: to ?? cur.no + 1, startedAt: now, prev: cur.no };
    this.holdersAt = 0; // (the seasonal titles go with the season)
    await this.ctx.storage.put(SEASON_KEY, this.seasonInfo);
    console.log('season', cur.no, '->', this.seasonInfo.no);
    await this.push();
    return { ended: cur.no, started: this.seasonInfo.no, archived: !!past };
  }

  /** Admin: delete one season's records (profiles + rankings); back up first (scripts/admin.mjs backup). */
  /** 삭제 요청: everything kept about the player with this nickname (records.ts forgetPlayer). */
  async forget(nick: string): Promise<{ pub: string | null; deleted: number; updated: number }> {
    this.hofDirty();
    // (global edition: the sign-in account of that nickname goes too - nickname, salted password hash)
    if (GLOBAL) await this.ctx.storage.delete(accountKey(nick));
    const pub = await this.ctx.storage.get<string>(nameKey(nick));
    if (!pub) return { pub: null, deleted: 0, updated: 0 };
    const { put, del } = forgetPlayer(await this.ctx.storage.list(), pub);
    this.ttl = null;
    for (let i = 0; i < del.length; i += 128) await this.ctx.storage.delete(del.slice(i, i + 128));
    const entries = [...put.entries()];
    for (let i = 0; i < entries.length; i += 128) await this.ctx.storage.put(Object.fromEntries(entries.slice(i, i + 128)));
    console.log('forget: a player removed', del.length, 'keys deleted', put.size, 'updated');
    return { pub, deleted: del.length, updated: put.size };
  }

  async wipeSeason(no: number): Promise<{ season: number; deleted: number }> {
    this.hofDirty();
    const keys = [...(await this.ctx.storage.list({ start: `p${no}:`, end: `p${no};` })).keys(), ...(await this.ctx.storage.list({ start: `gd${no}:`, end: `gd${no};` })).keys(), hofKey(no), hof4Key(no), hof1Key(no), hof3Key(no), hofVsKey(no), hofClearKey(1, no), hofClearKey(2, no), hofClearKey(3, no), hofClearKey(4, no), ...([1, 2, 3, 4] as const).map((m) => hofClear100Key(m, no))].filter((k) => isSeasonRecordKey(k, no));
    let deleted = 0;
    for (let i = 0; i < keys.length; i += 128) deleted += await this.ctx.storage.delete(keys.slice(i, i + 128));
    console.log('season wipe', no, deleted, 'keys');
    return { season: no, deleted };
  }

  /** Admin: every key of this object's storage (backup before a season reset). */
  async exportAll(): Promise<Record<string, unknown>> {
    return Object.fromEntries(await this.ctx.storage.list());
  }

  /** Called by the room (RPC) when its status changes. */
  async update(info: RoomInfo): Promise<void> {
    const rooms = await this.load();
    this.verify.delete(info.room); // it reported: its status is live
    const prev = rooms[info.room];
    // a closed room reporting itself empty stays closed; one in use is listed again (it must be findable)
    if (!prev && !info.playing && !info.seated && !info.spectators) return;
    const next = withEmptySince(prev, info, Date.now());
    if (prev?.owner && info.daily) next.owner = prev.owner; // (오늘의 도전: whose run it is stays with the Lobby)
    // 개인 모드 together: the member's room stays theirs until its game is over; the party is the room's to report
    if (prev?.owner && !info.daily && prev.party && !(prev.playing && !info.playing)) next.owner = prev.owner;
    next.seen = Date.now();
    rooms[info.room] = next;
    // stored with its round (rooms report it rarely: a Lobby that woke up must not lose the "N라운드" until the next one)
    await this.ctx.storage.put(`room:${info.room}`, next);
    await this.push();
    if (next.emptySince !== prev?.emptySince && next.emptySince) await this.armClose();
  }

  /** Called by a room at a game end: its duration estimate is added to today's total (one write). */
  async addUsage(gbs: number): Promise<void> {
    const u = await this.usage();
    const wasOpen = secondRoomOpen(u.gbs);
    u.gbs += Math.max(0, Math.min(gbs, 5000));
    await this.ctx.storage.put(u.key, u.gbs);
    if (secondRoomOpen(u.gbs) !== wasOpen) await this.push();
  }

  /** May this room start a new game? Below the budget guard always; over it while no other room is playing. */
  async roomOpen(room: number): Promise<boolean> {
    return mayStart(await this.load(), room, secondRoomOpen((await this.usage()).gbs));
  }

  async webSocketMessage() {
    // browsers never need to send anything; the status is push-only
  }

  async webSocketClose(ws: WebSocket) {
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
  }
}

/**
 * Matchmaking (onestore edition): one object, hibernating WebSockets. A browser connects to /match and sends one
 * `join`; everything after is pushed: the searching count when it changes, an offer (to a player who started alone),
 * the match (a room made by the Lobby, each player's seat). The waiting state lives in the sockets' attachments
 * (it survives hibernation). An alarm runs only while 2+ 경쟁 players wait unmatched (the rating gap widens) or an
 * offer is pending; nothing polls. Costs per match: docs/network.md "Matchmaking".
 */
export class Match extends DurableObject<Env> {
  private maint = '';

  async fetch(_req: Request): Promise<Response> {
    const pair = new WebSocketPair();
    if (this.maint) {
      pair[1].accept();
      pair[1].send(JSON.stringify({ t: 'err', msg: `서버 패치 중: ${this.maint}` } satisfies MatchServerMsg));
      pair[1].close(1000, 'maintenance');
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  /** The patch screen (admin): new searches are refused while it is on. */
  async setMaintenance(msg: string): Promise<void> {
    this.maint = msg;
  }

  private waiter(ws: WebSocket): (Waiter & { n?: number }) | null {
    try {
      return (ws.deserializeAttachment() as (Waiter & { n?: number }) | null) ?? null;
    } catch {
      return null;
    }
  }

  private waiting(kind?: MatchKind): { ws: WebSocket; w: Waiter & { n?: number } }[] {
    const out: { ws: WebSocket; w: Waiter & { n?: number } }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const w = this.waiter(ws);
      if (w && (!kind || w.kind === kind)) out.push({ ws, w });
    }
    return out;
  }

  private send(ws: WebSocket, m: MatchServerMsg) {
    try {
      ws.send(JSON.stringify(m));
    } catch {
      /* gone */
    }
  }

  /** The searching count of a kind and 난이도 to everyone in it (only to those who have not seen this count yet). */
  private counts(kind: MatchKind, easy = false) {
    const list = this.waiting(kind).filter((x) => !!x.w.easy === easy);
    for (const { ws, w } of list) {
      if (w.n === list.length) continue;
      ws.serializeAttachment({ ...w, n: list.length });
      this.send(ws, { t: 'wait', n: list.length });
    }
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    let m: MatchClientMsg;
    try {
      m = JSON.parse(String(data)) as MatchClientMsg;
    } catch {
      return;
    }
    const now = Date.now();
    const w = this.waiter(ws);
    if (m.t === 'join' && !w) {
      const kind: MatchKind = m.kind === 'vs' ? 'vs' : m.kind === 'coop4' ? 'coop4' : 'coop';
      const rating = Number.isFinite(m.rating) ? Math.max(0, Math.min(4000, Math.round(m.rating))) : MATCH.ratingStart;
      ws.serializeAttachment({ pid: String(m.pid).slice(0, 40), nick: cleanNick(String(m.nick || ''), GUEST), kind, ...easyField(m.easy), rating, since: now } satisfies Waiter);
      if (kind === 'coop4') await this.tryGroup4(now);
      else await this.tryPair(kind, now);
      this.counts(kind);
      this.counts(kind, true);
      return;
    }
    if (!w) return;
    if (m.t === 'soft') {
      ws.serializeAttachment({ ...w, soft: true });
      await this.tryPair(w.kind, now);
    } else if (m.t === 'accept' && w.offer) {
      ws.serializeAttachment({ ...w, accepted: true });
      await this.settle(w.offer, now);
    } else if (m.t === 'decline' && w.offer) {
      this.unoffer(w.offer);
      ws.serializeAttachment(null);
      ws.close(1000, 'declined'); // (declined: this player keeps playing alone and leaves the queue)
      this.counts(w.kind, !!w.easy);
    }
  }

  /** Make the pairs that may be made now; a pair with a player who started alone becomes an offer first. */
  private async tryPair(kind: MatchKind, now: number) {
    const list = this.waiting(kind);
    for (const [a, b] of pairs(list.map((x) => x.w), now)) {
      const wa = list.find((x) => x.w.pid === a.pid)!;
      const wb = list.find((x) => x.w.pid === b.pid)!;
      if (!a.soft && !b.soft) {
        await this.makeRoom(wa, wb);
        continue;
      }
      const until = now + MATCH.offerMs;
      wa.ws.serializeAttachment({ ...a, offer: b.pid, offerUntil: until });
      wb.ws.serializeAttachment({ ...b, offer: a.pid, offerUntil: until });
      if (a.soft) this.send(wa.ws, { t: 'offer', opp: { nick: b.nick, rating: b.rating } });
      if (b.soft) this.send(wb.ws, { t: 'offer', opp: { nick: a.nick, rating: a.rating } });
    }
    await this.arm(now);
  }

  /** 4인 협동: the first four waiting players make a 4-player room together (no offer: all are at the screen). */
  private async tryGroup4(now: number) {
    const list = this.waiting('coop4');
    const g = group4(list.map((x) => x.w));
    if (g.length < 4) return void (await this.arm(now));
    const picked = g.map((w) => list.find((x) => x.w.pid === w.pid)!);
    await this.makeRoom4(picked);
    await this.arm(now);
  }

  /** An offer partner answered: if every soft one accepted, the room. */
  private async settle(pid: string, now: number) {
    const all = this.waiting();
    const b = all.find((x) => x.w.pid === pid);
    const a = b && all.find((x) => x.w.pid === b.w.offer);
    if (!a || !b) return;
    if (offerReady(a.w, b.w)) await this.makeRoom(a, b);
    else await this.arm(now);
  }

  /** An offer fell through: both free again (the one waiting at the screen keeps its place). */
  private unoffer(pid: string) {
    for (const { ws, w } of this.waiting()) {
      if (w.pid !== pid && w.offer !== pid) continue;
      const { offer: _o, offerUntil: _u, accepted: _a, ...rest } = w;
      ws.serializeAttachment(rest);
      if (!w.soft) this.send(ws, { t: 'requeue' });
    }
  }

  private async makeRoom(a: { ws: WebSocket; w: Waiter }, b: { ws: WebSocket; w: Waiter }) {
    // taken while the Lobby makes the room (other messages / the alarm may run during the call)
    a.ws.serializeAttachment({ ...a.w, offer: b.w.pid });
    b.ws.serializeAttachment({ ...b.w, offer: a.w.pid });
    let r: { room: number } | { error: string };
    try {
      r = await this.env.LOBBY.get(this.env.LOBBY.idFromName(LOBBY_NAME), APAC).createRoom(a.w.kind === 'vs' ? 'vs' : 2, !!a.w.easy);
    } catch (e) {
      r = { error: '방을 만들지 못했어요. 잠시 후 다시 해 주세요.' };
      console.log('match createRoom', String(e));
    }
    if (!('room' in r)) {
      for (const x of [a, b]) {
        this.send(x.ws, { t: 'err', msg: r.error });
        x.ws.serializeAttachment(null);
        x.ws.close(1000, 'error');
      }
      this.counts(a.w.kind, !!a.w.easy);
      return;
    }
    // the longer waiter is the host (seat 1)
    const [first, second] = a.w.since <= b.w.since ? [a, b] : [b, a];
    this.send(first.ws, { t: 'matched', room: r.room, seat: 1, opp: { nick: second.w.nick, rating: second.w.rating } });
    this.send(second.ws, { t: 'matched', room: r.room, seat: 2, opp: { nick: first.w.nick, rating: first.w.rating } });
    for (const x of [first, second]) {
      x.ws.serializeAttachment(null);
      x.ws.close(1000, 'matched');
    }
    this.counts(a.w.kind, !!a.w.easy);
  }

  /** 4인 협동: a 4-player room, the longest waiter in seat 1 (host), then the others in order. */
  private async makeRoom4(g: { ws: WebSocket; w: Waiter }[]) {
    for (const x of g) x.ws.serializeAttachment({ ...x.w, offer: 'group' }); // taken while the Lobby makes the room
    let r: { room: number } | { error: string };
    try {
      r = await this.env.LOBBY.get(this.env.LOBBY.idFromName(LOBBY_NAME), APAC).createRoom(4, !!g[0].w.easy);
    } catch (e) {
      r = { error: '방을 만들지 못했어요. 잠시 후 다시 해 주세요.' };
      console.log('match createRoom4', String(e));
    }
    if (!('room' in r)) {
      for (const x of g) {
        this.send(x.ws, { t: 'err', msg: r.error });
        x.ws.serializeAttachment(null);
        x.ws.close(1000, 'error');
      }
      this.counts('coop4', !!g[0]?.w.easy);
      return;
    }
    const sorted = [...g].sort((a, b) => a.w.since - b.w.since);
    sorted.forEach((x, i) => {
      const mates = sorted.filter((y) => y !== x).map((y) => ({ nick: y.w.nick, rating: y.w.rating }));
      this.send(x.ws, { t: 'matched', room: r.room, seat: i + 1, opp: mates[0], mates });
    });
    for (const x of sorted) {
      x.ws.serializeAttachment(null);
      x.ws.close(1000, 'matched');
    }
    this.counts('coop4', !!g[0]?.w.easy);
  }

  /** The alarm: only while an offer is pending or 2+ 경쟁 players wait unmatched (their gap widens). */
  private async arm(now: number) {
    const list = this.waiting();
    const offers = list.filter((x) => x.w.offerUntil).map((x) => x.w.offerUntil!);
    const vsFree = list.filter((x) => x.w.kind === 'vs' && !x.w.offer).length;
    const at = Math.min(...offers, vsFree >= 2 ? now + MATCH.recheckMs : Infinity);
    if (Number.isFinite(at)) await this.ctx.storage.setAlarm(at);
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const now = Date.now();
    for (const { w } of this.waiting()) if (w.offerUntil && w.offerUntil <= now && !w.soft) this.unoffer(w.pid);
    await this.tryPair('vs', now);
    await this.tryPair('coop', now);
    await this.tryGroup4(now);
  }

  async webSocketClose(ws: WebSocket) {
    const w = this.waiter(ws);
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
    if (!w) return;
    if (w.offer) this.unoffer(w.offer);
    ws.serializeAttachment(null);
    this.counts(w.kind, !!w.easy);
    await this.arm(Date.now());
  }
}
