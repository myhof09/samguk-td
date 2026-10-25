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
