# Hosting & multiplayer

- Static game: Cloudflare Pages `samguk-td` → https://samguk-td.pages.dev (`npm run deploy`). Static assets only, 0 Worker requests.
- Room server: Worker `samguk-td-room` + Durable Object `Room` (SQLite-backed, free plan) → `wss://samguk-td-room.samguk-td.workers.dev/room/<CODE>` on samguk-td's own Cloudflare account (token in the gitignored `.cf_token.txt`, passed by `scripts/cf.mjs`; `npm run deploy:room`, local: `npm run dev:room` on :8787).
  The client picks the server from `VITE_ROOM_URL`, else localhost → `ws://127.0.0.1:8787`, else the workers.dev URL.

## Lobby
- "방 만들기": the client picks a random 4-letter code (no I/O) and connects with `create=1`; if the code is taken it retries another one.
- "참가": connect with the code. Seats A1 A2 (team A) and B1 B2 (team B); click a seat, "준비", the host (first player who joined and is still online) presses "시작" when every player in the room is seated and ready. Empty seats are allowed (the teammate plays the shared team).
- Identity: nickname + a random per-tab `pid` (sessionStorage), no accounts. Reloading the tab rejoins the same seat.

## Lockstep
- The DO never runs the sim. On start it picks one seed and broadcasts it; every client builds the same sim.
- Client → room: `{t:'cmd', tick: myTick + 3, cmd}` (draw, place/move, store, merge, sell, upgrade, autoMerge).
  The room overwrites `cmd.seat` with the sender's seat, rejects a command naming the other team's seat, clamps the tick to `[upTo+1, upTo+40]`, and keeps arrival order.
- The room has no clock (since 2026-10-27): during a game it seals ticks whenever a message arrives (`20 tps × speed` × elapsed time) and broadcasts ONE `turn` message per seal: `{upTo, cmds:[[tick, cmd]...]}`. A command is sealed the moment it arrives (its tick = max(sender tick + 3, sealed + 1); only the sealed edge moves ahead, never the clock). While nobody acts, the host sends a heartbeat (`hb`) on a fixed 150 ms cadence (its own messages count); another seated player only if no turn came for 1 s; spectators every 0.5 s only while no seated player is online (Web Worker timer, so background tabs are not throttled). Clients only simulate ticks ≤ upTo: they hurry (2x) to their own sealed command, slow down (to 0.7x) when fewer than 3 sealed ticks are left instead of stopping, and speed up (1.25x) above 6. View-only feedback while a command is on its way: `Client.pendingCmds` (뽑는 중, placeholder cell, dimmed unit). The sim itself still rejects acting on another team's units.
- Desync check: at every tick divisible by 200 each client sends `hashState()`; when all seated online players reported and the hashes differ, the room asks the host for a snapshot and sends it with the commands since then to the others (`load`).
- Reconnect: the host uploads a full snapshot every 1200 ticks (kept in DO memory). A returning pid gets `resume` = latest snapshot (or the seed) + all sealed commands since, and fast-forwards. A player who leaves keeps their seat; the teammate plays on (team state is shared).
- Speed x2 only when every seated online player voted x2. Pause by any player, auto-resume after 60 s (any player can resume earlier).
- Game end: the host reports the result; the room writes ONE storage row (`result:<time>`) and stops its clock. A started room with nobody online stops after 2 minutes.

## Free-plan cost per game (4 players, 60 rounds, ~48,100 ticks ≈ 40 min at x1)
| Item | Count | Notes |
|---|---|---|
| Worker requests | **4** (+1 per reconnect) | one WebSocket upgrade per player; static files are on Pages |
| DO requests | **≈ 210** | 4 upgrades + incoming WebSocket messages ÷ 20: commands ≈ 3,000 (bots average ~1,000 per 28 rounds for both teams; humans assumed higher) + hashes 4 × 240 = 960 + snapshots 40 + lobby/vote/pause ≈ 30 → ≈ 4,030 msgs ≈ 202 |
| Rows read | **0** | nothing is read during a game |
| Rows written | **1** | one result row at game end |
| Outgoing messages | ~16,000 × 4 sockets | `turn` broadcasts, not billed as requests |

Daily free limits: 100k Worker req, 100k DO req, 5M rows read, 100k rows written → requests allow ~470 games/day.
**Watch out — DO duration:** the room's clock (setInterval) keeps the DO in memory for the whole game: ~128 MB × 2,400 s ≈ 307 GB-s per game, against 13,000 GB-s/day free → **≈ 40 full games/day** is the real free-plan ceiling. (Lobby time is cheap: the DO hibernates between lobby messages.) If that becomes a limit: seal turns on demand instead of with a timer, or move to the paid plan.

Rules for any new server feature: no polling, count it in this table first.

## Public room list (Step 6)
- Worker route `/lobby` → one `Lobby` Durable Object (`idFromName('main')`). Browsers on the lobby screen open one WebSocket there (Hibernation API) and receive the full list `{t:'rooms', rooms:[{code,title,locked,players,playing,emptySince}]}` on connect and then **only when a room changes**. They send nothing.
- Room DOs call `Lobby.update()` (RPC) only on changes: created (after the creator's `setup` with title/password), a player joined (after the password, if any) or left, game started, game ended, room closed. Deduplicated, never periodic.
- Removal: a waiting room whose last player left is closed at once (nobody can rejoin it); a game in progress stays listed (게임 중, no join) until it ends or its clock stops after 2 minutes with nobody online; the Lobby also drops any entry empty for 2 minutes when it next wakes.
- Password: optional, sent in the first message after connecting (never in the URL), stored only as SHA-256(code:password) in the room's socket attachments; a wrong password closes the socket. Join-by-code still works and asks for the password when the room is locked.
- Browser: the list socket is closed when the player enters a room or after 5 minutes without input on the lobby screen ("갱신 멈춤 · 다시 연결"); a refresh or the button reopens it.
- The list lives in memory; because a hibernating object loses its memory it is mirrored in ONE storage key (`rooms`): 1 row written per change, 1 row read only when the Lobby wakes from hibernation/eviction.

### Cost: one player browsing the lobby for 5 minutes (no room changes)
| Item | Count |
|---|---|
| Worker requests | 1 (the `/lobby` WebSocket upgrade; the page itself is static on Pages) |
| DO requests | 1 (upgrade; the browser sends no messages) |
| Rows read | 0–1 (1 only if the Lobby had to reload its list) |
| Rows written | 0 (1 if stale rooms were pruned on connect) |
| DO duration | ≈ 1–2 GB-s: the Lobby is awake only around the connect (~10 s before it hibernates × 128 MB); idle sockets cost nothing while hibernated |

### Cost: one room lifecycle (created → 4 players join → game → end), lobby part
| Item | Count |
|---|---|
| Worker requests | 4 room WebSocket upgrades (+1 per reconnect) |
| DO requests | Lobby: ≈ 6 updates (created 1 + joins 3 + start 1 + end 1; +1 per extra join/leave). Room: 4 + messages ÷ 20 (≈ 210 for a full 60-round game, see above) |
| Rows read | Lobby: 0–6 (only when it wakes up between updates) |
| Rows written | Lobby: ≈ 6 (one per update) + Room: 1 result row |
| DO duration | Lobby: ≈ 6 × ≤1.3 GB-s ≈ 8 GB-s. Room: lobby phase hibernates (cheap); the game clock keeps it awake ≈ 307 GB-s per 40-minute game (still the daily bottleneck: ≈ 40 full games/day on 13,000 GB-s) |

## Daily duration guard (Step 7)
Free plan: 13,000 GB-s of Durable Object duration per day for the whole account (pingpong too). A running game must never be cut off, so games are admitted, not stopped.
- The `Lobby` DO keeps `budget = {day, usedGBs, res: {code: {gbs, at}}}` in memory + one storage row (`budget`), next to the room list.
- Start: the room asks `Lobby.reserve(code, fullGame)` with fullGame = 0.128 GB × (2,405 s game at x1 + 120 s empty-room grace) ≈ 323 GB-s. (removed in single-room mode) Refused when `used + reserved + misc 300 + fullGame > 80% × 13,000` (samguk-td has its own Cloudflare account; no ping-pong share any more) → every player in the room sees "오늘은 서버 사용량이 많아요. 오전 9시 이후에 다시 시작해 주세요."; the room stays open (seats/ready still work). If the Lobby cannot be reached the start is refused too (safe side).
- End / abandoned (game over, or the clock stops 2 minutes after everyone left): the room calls `Lobby.release(code, measured awake GB-s)`; the reservation is replaced by the measured time. A reservation that is never released (room killed by a redeploy) expires after 3 hours.
- New UTC day (00:00 UTC = 09:00 KST): `usedGBs` restarts at 0 on the first call of the day; games in progress keep their reservations.
- Lobby screen shows "오늘 가능한 판 수: N판" (rides on the existing push-only list message).
- Config: `BUDGET` in `src/net/protocol.ts` (limit, 80% share, misc reserve 300 GB-s).
- With today's numbers: (10,400 − 300) / 323 ≈ **31 full games per day** (was 28 while the ping-pong lobby shared the account).

### Cost of the guard itself (per game)
| Item | Count |
|---|---|
| Worker requests | 0 |
| DO requests | +2 (reserve at start, release at end; RPC room → Lobby) |
| Rows written | +2 (`budget` row at reserve and at release) |
| Rows read | 0–2 (the Lobby reads `rooms` + `budget` only when it wakes up cold) |
| DO duration | ≈ 0–3 GB-s (the Lobby is woken at start/end anyway for the room list) |
| Lobby viewers | 0 extra (the number rides on list pushes) |

Limits of the estimate: it assumes 128 MB billing while awake; long pauses (60 s each, repeatable) can make a game run longer than its reservation (the measured time is booked at the end); x2 games use about half.

## Room chat (Step 8)
- One chat per room, in the room screen and in game, relayed by the room DO over the existing room WebSocket: `{t:'chat', text, team}` → `{t:'chat', line}`. "전체" or "A팀/B팀" only (team-only needs a seat; it is delivered only to seated players of that team).
- Max 200 characters, 1 message per second per player (`reject` otherwise). The room keeps the last 50 lines in memory and sends them (filtered by the player's team) on connect, reconnect and after the password. No storage.
- The panel lives in the side panel under the unit info (in game) or in the room card (waiting), never over the map.

### Cost
| Item | Count |
|---|---|
| Worker requests | 0 (existing room socket) |
| DO requests | 1 per 20 chat messages (e.g. 100 messages in a game ≈ +5) |
| Rows read / written | 0 |
| DO duration | in game 0 extra (the room is awake anyway); in a waiting room a message may wake the hibernated room for ~10 s ≈ ≤1.3 GB-s (inside the 300 GB-s misc reserve) |

Updated per-game estimate (4 players, full game, ~100 chat lines): DO requests ≈ 210 (lockstep) + 5 (chat) + 8 (room list 6 + budget 2) ≈ 225.

## Two rooms (since 2026-10-27): no room clock + daily budget guard
Before: the turn clock (`setInterval(turn, 150 ms)`) kept the room DO in memory for the whole game:
128 MB × (≈2,405 s game + 120 s grace) ≈ **323 GB-s per game** (measured live: 23.77 GB-s for a 183 s bot game).
One room awake 24 h ≈ 11,000 GB-s/day; two would pass the free 13,000.

Now:
- No interval during a game. Turns are sealed when commands or heartbeats arrive; between messages the DO is idle
  and may hibernate (WebSocket Hibernation API: `ctx.acceptWebSocket`, `webSocketMessage`, socket attachments).
  The room state lives in memory and in the sockets' attachments; a 60 s storage alarm is the watchdog.
- `keepAwake` (1 s interval) runs only while a game has no source of heartbeats (no seated player online and no
  spectator), until the 30 s reconnect hold / abandon rule ends it.
- State hash every 600 ticks (was 200).
- Two rooms: Room DO `MAIN` (방 1) and `MAIN-2` (방 2), chosen by `?room=`. Same rules per room (seats, AFK,
  reconnect, late join, spectators, version guard). Records and rankings stay global.
- Daily budget guard (`src/net/budget.ts`, `test/budget.test.ts`): each room estimates its game's GB-s at the game
  end (`messages × secondsPerMessage + kept-awake seconds`) × 0.128 GB and the Lobby DO adds it to `gbs:YYYY-MM-DD`
  (one write per game end, nothing polls). When today's total + 300 GB-s headroom reaches 80% of 13,000, room 2
  refuses new games (running games finish) and the start screen shows "오늘은 방 1개만 열려 있습니다".
  Room 1 is never limited.

Measured on live (2026-10-27, Cloudflare GraphQL `durableObjectsPeriodicGroups`, `scripts/gbsgame.ts 180` +
`scripts/dousage.mjs`): the same 183 s two-bot game (round 5, tick ~3,600)
| | Room GB-s | active s | requests (analytics) |
|---|---|---|---|
| before (150 ms clock, build 5f95160) | 23.77 | 185.7 | 100 |
| after (no clock, build 65d51fa) | **0.78** | 6.1 | 821 (heartbeats) |
→ a full game (~2,405 s) ≈ 10 GB-s instead of ≈ 323 GB-s (≈ 30× less). Per handled message ≈ 0.0075 s active;
`BUDGET.secondsPerMessage = 0.01` stays on the safe side.

Worst case per day, both rooms playing back to back for 24 h with 2 players: 2 × 86,400 s × 0.0043 GB-s/s ≈
**740 GB-s/day** (6% of 13,000). With 30 spectators per room (more outgoing fan-out per turn) maybe 2–3× that,
still under ~2,500. The guard (10,100 GB-s) is a safety net, not expected to close room 2.

Requests (incoming WebSocket messages bill 20:1): heartbeats 2 players × 2/s = 345,600 messages per busy room-day
≈ 17,300 billed; + commands ≈ 7,000; + connects / lobby ≈ 3,600 → ≈ 28,000 per busy room, **≈ 55,000/day for both
rooms busy all day** (free 100,000). Only chat at the rate limit all day in both rooms (spectators 30 × 1 line / 3 s,
players 1 line / s) would pass 100k (≈ +104,000).

Measured 2026-11-05 (14.7 h, `durableObjectsInvocationsAdaptiveGroups` by `type`; `hibernation` = incoming messages, the
Periodic groups' inbound count reads 0): web ≈ 22,200 billed, of it incoming ÷ 20 ≈ 7,100, **RPC ≈ 9,900 (mostly rooms ->
Lobby)**, alarms ≈ 3,300, HTTP ≈ 1,900; ≈ 640 billed per seated player-hour. Since then (`src/net/rooms.ts`):
a report with only a new round goes to the Lobby at most every 2 minutes per room (anything else at once), the Lobby
stores the round with the status (a woken Lobby still shows it) and does not ask a playing room heard from in the last
3 minutes whether it is alive; a game's watchdog alarm runs every 2 minutes instead of 1. The 150 ms heartbeat stays.

## Responsiveness (2026-10-27, `scripts/latency.ts`: press -> command run in each client's sim)
| | sealed (A) | runs on A (acting) | runs on B |
|---|---|---|---|
| old 150 ms room clock (5f95160), local | 106 ms | 196 ms | 196 ms |
| no clock, 0.5 s heartbeats (65d51fa), local | 225 ms | 511 ms | 511 ms |
| no clock, 0.5 s heartbeats, **live** | 286 ms | **526 ms** | 495 ms |
| seal on command + host beat 150 ms (393b30e), local | 15 ms | 150 ms | 318 ms |
| same, **live** (LAX edge, rooms SJC / LAX) | 150 ms | **271 ms** | 450 ms |
| rooms in Asia + Seoul edge, hurry 3x (ed2f7b7), **live** | 15 ms | **106 ms** | 303 ms |
Live from Korea the Worker's workers.dev host is served by the **LAX** edge (TCP connect ≈ 145 ms; the Pages site
itself is served from ICN), and the rooms run in **SJC** (방 1) / **LAX** (방 2) (`/room?where=1&room=N`). That round
trip is now most of the remaining delay; the press itself shows at once (button press, 뽑는 중, placeholder cell).
**Since 46669fd:** the client connects to its own host + `/api` (Pages Function `functions/api/[[path]].ts` -> the room
Worker through a Service binding, which runs the Worker where the Function runs: ICN), and the Durable Objects have new
names created with `locationHint: 'apac'` (`MAIN-apac`, `MAIN-2-apac`, lobby `main-apac`) -> they run in **ICN**.
`scripts/rtt.mjs`: edge round trip 150 -> 13 ms, edge -> Worker -> Lobby 168 -> 33 ms. The new lobby copied every
key of the old one (`main`, kept untouched as a backup) on its first start (`migratedFrom` key). On the Free plan
the `workers.dev` host still reaches LAX from Korea; the Pages host reaches ICN, so nothing had to be bought. Pages
Function calls (one per WebSocket connect / record request, not per message) count toward the Workers 100k/day.
Cost: the same 183 s two-bot game = 0.73 GB-s (933 requests, ~5 incoming messages/s) → ≈ 10 GB-s per full game,
≈ 50,000 billed requests/day with both rooms busy all day.

## Room rules (per room; originally single-room mode)
- Each game room (Durable Object `MAIN` / `MAIN-2`, path `/room?room=1|2`) has 2 seats (홍군, 청군), up to 30 spectators. The start screen (Lobby DO, `/lobby`, push-only) shows its status: waiting with free seats, or playing; spectators; queue.
- Anyone without a seat waits (before a game) or spectates (during a game). Spectators get the same `turn` stream as the players and run the sim locally; they send nothing but chat (1 line / 3 s, 60 chars, shown as [관전]; players can hide it), "다음 판 참가" (queue) and offer answers. No hashes, no heartbeats.
- Late join / reconnect: the room keeps every sealed command of the current game in memory; a newcomer gets `resume` = seed + all commands and fast-forwards locally ("따라잡는 중...", no effects while replaying, ≤ 30 ms of sim per update). No host snapshot needed (snapshots are only requested to repair a desync).
- Queue: first come, first served. When a game ends every seat is freed; the first in line get seat offers (20 s to accept, then the next in line); seats not promised to the queue are open to anyone. Seat rules: `src/net/seats.ts` (tested in `test/room.test.ts`).
- A player who drops keeps the seat for 60 s (reconnect = replay). After that the game goes on without them (their units stay; the teammate controls the team). When no player is left, the game ends (abandoned).
- The daily game cap (duration reservation) is removed.

### Free-plan numbers with one room
DO duration: one room awake 24 h = 0.128 GB × 86,400 s = **11,059 GB-s** (85% of the free 13,000). The Lobby DO only wakes for a status push (measured ≈ 0.08 GB-s for a test day). Spectators and players do not add duration (one object). → no guard needed: even a room that never sleeps stays under the limit.

DO requests (billed: 1 per WebSocket connect / RPC, incoming WebSocket messages at 20:1; outgoing messages are free), 24 h of back-to-back games at x1 (≈ 2,500 s per game incl. offers and seat picking → ~35 games):
| What | Per day |
|---|---|
| Player messages (commands ~3,000 + hashes 960 + votes/pauses per game) ≈ 4,030 × 35 / 20 | ≈ 7,100 |
| Connects: 30 spectators re-joining every game (worst) + 4 players | ≈ 1,200 |
| Start-screen status sockets (guess) + room → lobby RPCs (~10 per game) | ≈ 2,400 |
| Spectator chat at the limit (30 people × 1 line / 3 s, all day) | ≤ 43,200 |
| Player chat at the limit (4 × 1 line / s, all day) | ≤ 17,300 |
| **Total, worst case** | **≈ 71,000** (free: 100,000) |
Realistic (chat a few hundred lines per game): ≈ 12,000–15,000 requests/day. Nothing polls: the room clock runs only during a game, the start screen and room screen are push-only.

### Room safety rules (single room)
- Start: 2+ seated players who are all ready start the game at once (ready vote); with all 4 seats filled it starts 10 s later, ready or not. No host start button.
- AFK: a player with no game command for 3 full rounds gets a warning (15 s, "여기 있어요" or any command clears it), then the seat is freed (the player spectates, the game goes on, units stay). Seats freed mid-game (AFK or a dropped player after 60 s; not seats that were empty from the start) are offered to the queue at the next round start; the newcomer is already in step (they spectated).
- Surrender: players vote; a strict majority of the connected players ends the game as a defeat and resets the room.
- Watchdog: a game over 70 minutes, or with no tick progress for 2 minutes (not paused), is ended and the room reset; reason logged (`console.log`, result row, `ended.reason`). A storage alarm every minute during a game also catches a game lost with the object's memory (sockets survive hibernation/restart) and resets the room.
- Rules in `src/net/seats.ts` (`RULES`, tested in `test/room.test.ts`); live checks: `scripts/spectest.ts` (spectators, late join, queue, surrender), `scripts/afktest.ts` (auto start, AFK, mid-game offer).
- Cost: alarms add 1 storage write per game minute (≤ ~1,500/day, free 100,000).

## Version guard
- Cloudflare keeps a Durable Object that is in use (a game: messages every 150 ms) on the code it started with after a
  deploy; an idle one hibernates and wakes on the new code. So (since 2026-10-28): a room / the lobby that a client of a
  later build (`isNewerBuild`, the deploy time in the build id) reaches restarts itself (`ctx.abort`) when no game runs;
  a room in a game tells that client `oldroom` (this room plays an older build's game) and restarts 2 s after the
  game's end (after the 'ended' message). An object younger than 10 s never restarts (no loop if the deploy has not
  reached it yet). `scripts/deploy-all.mjs` puts the patch screen on for the deploy (no game can start in the gap
  between its check and the deploy; one already on stays on), checks again under it, and afterwards asks every
  listed room with the new build id and reports rooms still on an older game. Check: `scripts/restartcheck.ts`.

- `npm run deploy` (scripts/deploy-all.mjs) builds Pages and deploys the room Worker with one build id
  (`<git hash>-<UTC yyyymmddhhmm>`): Vite define for the client, a wrangler define for the Worker. Locally both are `dev`.
- The client sends `v=<build id>` when it connects to `/room` (only then: no polling). Another build gets
  `err code 'version'` ("새 버전이 있습니다. 새로고침해 주세요") and the start screen shows a 새로고침 button.
  Exception: a pid seated in the running game may reconnect with its old build and keep playing that game.
- A Worker deploy restarts the room DO, which ends a running game, so the deploy script refuses while a game is
  playing (room status from `/lobby`) unless `--force`. Pages-only changes still need the shared id: always deploy both.
- Test scripts against the live room: `BUILD_ID=<deployed id> npx tsx scripts/spectest.ts --server wss://...`.

## Seats (since 2026-10-27; replaces the queue / offers / ready vote)

Rules in `src/net/seats.ts` (pure, tested in `test/room.test.ts`), applied by the room DO:
- Anyone clicks an empty seat at any time, also during a game and on seats nobody used yet. The DO handles
  messages one at a time, so the first click wins; the second gets a `reject`.
- Host = the online seated player who sat first (crown). The host leaving (or dropping) passes the crown on.
- Before a game, every seated non-host presses 출진 준비 within 10 s of sitting or goes back to spectating.
  The host's 출진하기 works when all seated non-hosts are ready (1-2 players). No auto start.
- Mid-game joiners need no ready: they were spectating, so their sim is already in step; they share the team coins.
- 나가기 (socket closed with code 1000 'leave') frees the seat at once; a dropped connection keeps it 30 s.
- AFK unchanged (3 rounds without a command -> 15 s warning -> seat freed).
- After a game every seat frees and its players have 5 s to sit first; then everyone.
- Everything is pushed in the existing `lobby` message (players with `readyBy`, `priorityUntil`); no polling.

## Records (since 2026-10-27)

- Identity: a random secret id in the browser's localStorage, sent as `u=` when connecting to `/room`; the room
  publishes only `pub` = the first 8 bytes of SHA-256("samguk:" + id), hex. Profiles are keyed by `pub`.
- At a game's end the host's client sends a summary of the deterministic state with `end` (team damage, kills, draws,
  first ancient). A game that ends without it (surrender, timeout) makes the room ask one seated player (`sum_req`,
  answer `summary`, 3 s timeout). The room only checks plausibility.
- Every player seated at the end with 10+ rounds seated is recorded: the room calls `Lobby.record(games)`, which reads
  and writes each profile key `p:<pub>` once and the rankings key `hof` once (`src/net/records.ts`). No writes during play.
- `GET /profile?p=<pub>` and `GET /hof` on the room Worker: one storage read each, CORS for the game's origins.

## Accounts (optional) and the 기록지

- Guests play as before (records on the browser's random id). An account = nickname (unique, 2-12 Korean / English /
  digits) + password (8+). The Lobby DO keeps one key per account (`a:<nick>`: salted PBKDF2-SHA-256, 100k
  iterations, never the password). Sign-up takes this browser's profile id, so its records stay with the account
  (profile and hall-of-fame names renamed, name index written).
- Log-in returns a signed session token (HMAC, 30 days, key in the Lobby DO's storage). The client keeps it in
  localStorage and sends it on connect; the Room asks the Lobby (RPC) to check it, which reads no storage. A guest
  using an account's nickname is shown as "~nickname".
- Failed log-ins: 5 per 10 minutes per nickname and per IP (memory only, no writes).
- 기록지: `GET /hof` (1 read), `/profile?p=` (1 read), `/find?n=` name search (2 reads: name index, profile).
- 1인 (`?solo`, the 1인 button): the game runs on the player's own device (no room, no socket). One `POST /solo/record {pid, u, t, nick, sum, playMs}` at its end or when it was left (a copy of the summary is kept in localStorage every round and sent at the next start if the game was never finished). The Lobby checks the identity like a room does, `soloGame` (src/net/records.ts) the numbers (10+ rounds from round 1, pace >= 3 s/round, CLEAR needs round 60, 완전 정복 round 90), and takes one record per player per 20 s. Folded into `profile.one` and the `hof1` ranking; `GET /hof?mode=1` reads it.
- Storage per event: sign-up 3 reads + 4 writes, log-in 1 read, connect 1 read for a guest (nickname check), 0 for
  an account, game end as before (+1 name-index write when a profile is new or renamed).
- Estimate at 200 players a day (50 sign-ups, 200 log-ins, 1,000 connects, 300 기록지 opens, 100 recorded games):
  about 2,500 rows read and 1,000 written a day, against the Workers Free limits of 5,000,000 reads and 100,000
  writes a day (Durable Objects with SQLite storage), and well under 100,000 requests a day.

## Seasons (since 2026-10-27)
Records and rankings are per season (`src/net/records.ts`: `SEASON_KEY`, `profileKey(pub, season)` = `p<N>:<pub>`,
`hofKey(season)` = `hof:<N>`; season 0 = the records from before seasons under `p:` / `hof`, kept but unused). Accounts,
the token key and the name index are not per season. `/hof` answers `{...rankings, season, past}`; profiles carry
`season`; the start-screen feed carries `season`. Admin (Worker secret `ADMIN_SECRET`, local copy `.admin_secret.txt`,
git-ignored): `node scripts/admin.mjs backup` (whole lobby storage -> `D:/ai-game/samguk-td-private/backups/`, outside
the repository: it holds account data) and `node scripts/admin.mjs season-end` (archives the top 3 of each ranking
into `seasons`, the 지난 시즌 view, and starts the next season: two writes). Season 1 started 2026-10-27.

## Patch screen (서버 패치 중, since 2026-10-27)
`node scripts/admin.mjs maintenance on [message]` before a deploy, `... maintenance off` after (admin secret as above).
While on: the start screen's feed carries `maint` and shows it instead of the room cards, rooms refuse new connections
(`err` code `maintenance`; a player of the running game may still reconnect), and turning it on sends a `notice`
banner (2 minutes) to everyone in a room. A Worker deploy ends running games: `npm run deploy` refuses while one runs;
`--force` only when the players may be cut. Admin calls can fail for a few seconds right after a deploy (objects
restarting): retry.

## Rooms on demand (since 2026-10-28; replaces the two fixed rooms)
- Up to 4 rooms (`src/net/rooms.ts`, `test/rooms.test.ts`). Start screen: 방 만들기 → 2인용 / 4인용 → `POST /api/create {mode}`;
  the Lobby DO takes the lowest free number (방 1-4) and the maker enters and sits in seat 1 (host). With 4 rooms:
  "방이 모두 만들어졌습니다. 빈 방이 생기면 다시 시도해 주세요." and nothing is made. The host can still switch 2인용 / 4인용
  before a game (4 → 2: seats 3-4 become spectators).
- Room N = Durable Object `MAIN-apac` (방 1), `MAIN-2-apac`, `MAIN-3-seoul`, `MAIN-4-seoul`. An object stays where its
  first request created it (inside the `apac` hint): every request must come through the site's `/api` (Seoul edge);
  the deploy check once asked 방 3 / 방 4 via workers.dev (LAX) and they landed in Osaka / Singapore, hence the new names. A room asks the Lobby on each connect (`admit`: patch
  notice + whether it exists + its mode, one RPC as before); a closed room refuses newcomers (`err gone`), a running game
  keeps its room.
- Registry: one storage key per room (`room:N`), written on create / close and when its stored status changes (seats,
  playing; the round stays in memory) — never per message. A room with no player, no spectator and no game is stamped
  `emptySince`; a Lobby alarm 30 s later asks the room (`closeIfEmpty`, authoritative: its sockets) and deletes the key.
  After a Lobby wake-up, rooms that look in use are asked once 30 s later (a lost report cannot keep a dead room listed).
- Start screen: the rooms come on the feed's connect (= fetch) and its 새로고침 button; pushes only when a room is made,
  closes or changes status. No polling.
- Budget guard (`src/net/budget.ts`): over 80% of the daily GB-s, no second room is made and a room starts a game only
  while no other room is playing (was: 방 2 closed).
- Cost per room: make = 1 Pages Function call + 1 Lobby request + 2 writes (key + alarm); close = 1 Lobby alarm + 1
  room RPC + 1 delete (+ 1 alarm write if another room waits). Checks: `scripts/roomscheck.ts` (local room server).

## ONE store edition and matchmaking (since 2026-10-31)

The same code builds two editions (`EDITION=web|onestore`, `src/edition.ts`; the Worker gets `__EDITION__` as a
define): **web** = samguk-td.pages.dev + samguk-td-room (unchanged: 롤캐 login, the public room list), **onestore** =
samguk-td-one.pages.dev + samguk-td-one-room, its own Worker, so its own Durable Objects (rooms, lobby, records,
rankings) in the same account. `npm run deploy` builds and deploys both; the "no game running" check and the patch
screen cover both servers (`scripts/deploy-all.mjs`). The onestore Lobby never copies the old lobby (it has none).

Onestore home: 빠른 매칭 (2인 협동, any two), 경쟁 매칭 (1:1, rating), 혼자 하기, 친구와 하기 (room number; the only way to
4인). No public room list, so no lobby feed socket. Matchmaking is one `Match` DO (`match-apac`, APAC) with hibernating
WebSockets: the browser sends one `join`; the server pushes the searching count (only when it changes), an offer, or
the match. The waiting state is in the socket attachments (survives hibernation). An alarm runs only while 2+ 경쟁
players wait unmatched (every 3 s; the allowed rating gap is 150 + 25 per second of the longer wait, up to 1200) or an
offer is pending. After 25 s alone the client offers 혼자 시작; that solo game's round 1 waits up to 15 s more for a
partner (바로 시작 skips it) and an offer (수락 / 혼자 계속) can still come until round 1. A match = the Lobby makes the
room (the same call as 방 만들기), both clients get its number and seat, sit, ready and start by themselves. Ratings
(Elo, K 32, start 1000) are kept on the device and only used for matching.

### Requests per match (onestore)

| Step | Worker requests | DO requests | Storage |
|---|---|---|---|
| 2 players open `/match` (Pages Function -> Service binding -> Match DO WebSocket) | 2 | 2 | - |
| 2 `join` messages (incoming WS messages are billed 20:1) | - | 0.1 | - |
| the Match DO asks the Lobby for a room (RPC) | - | 1 | 1 write (the room) |
| **빠른 매칭 total** | **2** | **≈ 3.1** | **1 write** |
| 경쟁, while 2+ wait unmatched: one alarm per 3 s (e.g. a 450 gap: ~12 s = 4 alarms) | - | +1 per alarm | - |
| started alone, then an offer: `soft` + `accept` messages, one alarm for the offer's end | - | +0.1 + 1 | - |

Pushes (count, offer, matched) are outgoing messages: free. Nothing polls; an idle searcher costs nothing (the DO
hibernates). After the match each player joins the room as before (the room's own costs, sections above). The
cancelled search: 1 Worker + 1 DO request. A rough day of 1,000 matches: ~2,000 Worker + ~3,100-7,000 DO requests,
well inside the paid plan's included 10M / 1M.

**Web edition: no extra requests from the split.** `/match` exists only in the onestore Worker; the web client never
opens it; the web Lobby and rooms do exactly what they did (the edition checks are build-time constants). The web Worker
has the `Match` class bound (one config for both) but nothing ever creates one.

## 1인 rooms: the player's client leads (2026-11-02)

A 1인 room has one player, so lockstep heartbeats buy nothing. The seated player's client runs the game at its own pace
(like a game on the device) and sends every command with the exact tick it ran on (`cmd`), plus its tick every
`NET.leadProgMs` (10 s since 2026-12-10, was 3 s; the state hash every `hashEvery` ticks seals too and resets it, so
about one checkpoint per ~10 s; 3 s while paused; `leadProgSpecMs` 2 s while someone watches) as `prog`. The room never
seals by its own clock in a 1인 game: it seals up to each `prog` / hash (capped at 2.6x its own clock since the start,
+5%; a client ahead of that keeps playing, the game is flagged and gets no record) and relays the turns to the
spectators as before; 다음 웨이브 and 항복 come as commands with their tick. The room keeps the seed and the command log
(1인 기록 검증, `docs/record-verify.md`), and the record's start / end times are the room's own. A resume (reconnect)
first seals the player's pending commands (they ran them), so the resume brings them back; `test/solo-checkpoint.test.ts`
replays a full bot game sealed this way with the offline checker (`scripts/replay-run.ts`) and matches the device.
`scripts/solotest.ts` (local): 53 player messages in 62 s of game (lockstep: ~400); the spectator's state is identical.

