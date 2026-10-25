# Hosting & multiplayer plan

## Now (Step 2): static only
- `npm run deploy` = `vite build` + `wrangler pages deploy dist --project-name samguk-td`.
- Cloudflare Pages static assets only: no `functions/`, no `_worker.js`, so **0 Worker requests**.
  (Static asset requests on Pages are free and not counted against Worker limits.)

## Next: 4-player co-op (lockstep through one Durable Object room)
The sim is already shaped for it:
- `src/sim` is pure and deterministic (seeded RNG in state, fixed 20 tps, no Date/Math.random).
- All player actions are `Command` objects (`draw`, `place`, `store`, `merge`, `sell`, `upgrade`, `autoMerge`) carrying their `seat`; the sim validates seat → team.
- `step(state, commands)` applies a tick's commands in list order; `hashState()` gives a desync check.
- `src/game/client.ts` is the only place that feeds commands to the sim (`send()` → queue → `step`). Lockstep replaces that queue with "commands for tick N from the room".

Planned protocol (WebSocket to one DO per room, hibernation API):
- Client sends `{tick, cmd}` only when the player acts (no heartbeat traffic, no polling).
- The room stamps each command with an execution tick (current tick + input delay, e.g. 4 ticks = 200 ms) and broadcasts it to all 4 sockets; every client runs the same commands on the same tick.
- Every 10 s each client sends its `hashState()`; mismatch → resync from a peer's JSON state.
- Turn-based idle: when nobody acts the room sends nothing; clients advance ticks by their own clocks and only stall if they reach a tick the room has not sealed yet (room seals ticks lazily: "no commands up to tick N" piggybacks on the next broadcast or a 1 s idle seal).

## Free-tier budget (per day) — every server feature must be counted here
| Resource | Free limit/day | Planned use |
|---|---|---|
| Worker requests | 100,000 | 1 per room create/join (HTTP → WebSocket upgrade). ~4 per game. |
| Durable Object requests | 100,000 | Each incoming WebSocket message = 1 request (hibernation API counts messages at a 20:1 ratio). Est. ~2,000 player commands per 4-player game → ~100 billed + idle seals 1/s × 40 min ≈ 2,400 → **~2,500 per game** → ~40 games/day max on free tier unless seals are batched further. |
| SQLite rows read | 5,000,000 | Room state only on (re)join: ~10 rows per join. |
| SQLite rows written | 100,000 | Room metadata at create/end: ~5 rows per game. No per-tick writes. |

Rules: no polling anywhere; outgoing broadcasts from the DO are not billed requests; idle seals must stop when all sockets are gone; count every new endpoint in this table before shipping it.
