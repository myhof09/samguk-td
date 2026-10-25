# Hosting & multiplayer

- Static game: Cloudflare Pages `samguk-td` → https://samguk-td.pages.dev (`npm run deploy`). Static assets only, 0 Worker requests.
- Room server: Worker `samguk-td-room` + Durable Object `Room` (SQLite-backed, free plan) → `wss://samguk-td-room.myhof09-deb.workers.dev/room/<CODE>` (`npm run deploy:room`, local: `npm run dev:room` on :8787).
  The client picks the server from `VITE_ROOM_URL`, else localhost → `ws://127.0.0.1:8787`, else the workers.dev URL.

## Lobby
- "방 만들기": the client picks a random 4-letter code (no I/O) and connects with `create=1`; if the code is taken it retries another one.
- "참가": connect with the code. Seats A1 A2 (team A) and B1 B2 (team B); click a seat, "준비", the host (first player who joined and is still online) presses "시작" when every player in the room is seated and ready. Empty seats are allowed (the teammate plays the shared team).
- Identity: nickname + a random per-tab `pid` (sessionStorage), no accounts. Reloading the tab rejoins the same seat.

## Lockstep
- The DO never runs the sim. On start it picks one seed and broadcasts it; every client builds the same sim.
- Client → room: `{t:'cmd', tick: myTick + 3, cmd}` (draw, place/move, store, merge, sell, upgrade, autoMerge).
  The room overwrites `cmd.seat` with the sender's seat, rejects a command naming the other team's seat, clamps the tick to `[upTo+1, upTo+40]`, and keeps arrival order.
- The room clock seals ticks every 150 ms (`20 tps × speed`) and broadcasts ONE `turn` message per seal: `{upTo, cmds:[[tick, cmd]...]}`. Clients only simulate ticks ≤ upTo (catching up faster when behind). The sim itself still rejects acting on another team's units.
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
