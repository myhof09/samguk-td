# Final balance pass (TODO)

Balance is done ONCE at the end, after all generals, skills and effects are in. Until then the
numbers in `config/balance.ts` stay as they are (category multipliers sword 1.189, spear 0.797,
cavalry 1.108, bow 0.561, strategist 1.695; enemy hpMult 1.345).

## Goals (from the user)
1. **Mono test**: bots that keep only ONE category — the 5 mono **clear rates within ±5 percentage points** of each other (2000 games each, same enemy HP).
2. **Role DPS order** (same tier, single target): **sword > spear > cavalry > bow > strategist**. Spear's pierce and the strategist's area/slow/armor-down come on top of that order, not instead of it.
3. **Slows do not stack**: only the strongest slow applies (no stacking of several slows on one enemy, also not with general skills); bosses still take 30% of it.
4. **Counters**: a ▲▲ (+60%) matchup clears a wave **at least 35% faster** than a neutral one (time-to-clear, matchup table in `npm run balance-report`).
5. **Economy and ancient targets**: as specified by the user for the final pass (coins per round / per kill, how often players reach legend and ancient generals per game). The exact numbers were not part of this session — fill them in before tuning.
6. **Final difficulty**: greedy-bot clear rate **5% ±2%** (`npm run tune`), after everything above.

## Tools
- `npm run balance-report` — stats table, mono tests, mixed damage shares, matchup clear times.
- `npm run tune-categories` — adjusts `units.categoryMult` (mono rounds + damage shares; update its goals to the list above first).
- `npm run tune` — overall enemy HP (`enemies.hpMult`) for the 5% ±2% bot clear rate.
- `npm run sim -- --games 2000` — clear rate, tier reach per game, generals in winning games.
- `npm run draws` — expected draws to the first rare / legend / ancient general (old vs new merge rules).

## Notes from step 10 (merge by category / tier)
- The new merge rules were measured but NOT re-tuned (tuning stopped on request):
  - draws to the first general (old → new rules): rare 11.0 → 11.0, legend 42.4 → 25.7, ancient 106.1 → 49.9.
  - tier reach per game before the change (2000 games, both teams): normal 368.8, skilled 291.7, elite 145.8, rare 99.2, legend 33.7, ancient 11.8 units created; ancient reached in 95.7% of games.
- An interrupted tuning run with the new rules and the current numbers showed the mixed greedy bot clearing **0%** (was 4.5% with the old merge rules) and mono spread ~20%. Expect the final pass to lower enemy HP noticeably. The bot only does lossless merges (same category and tier); human players can also use mixed-tier merges.
