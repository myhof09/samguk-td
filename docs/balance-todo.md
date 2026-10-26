# Final balance pass (TODO)

Balance is done ONCE at the end, after all generals, skills and effects are in. Until then the
numbers in `config/balance.ts` stay as they are (category multipliers sword 1.189, spear 0.797,
cavalry 1.108, bow 0.561, strategist 1.695; enemy hpMult 1.345).

## Goals (from the user)
1. **Mono test**: bots that keep only ONE category — the 5 mono **clear rates within ±5 percentage points** of each other (2000 games each, same enemy HP).
2. **Role DPS order** (same tier, single target): **sword > spear > cavalry > bow > strategist**. Spear's pierce and the strategist's area/slow/armor-down come on top of that order, not instead of it.
3. **Slows do not stack**: only the strongest slow applies (no stacking of several slows on one enemy, also not with general skills); bosses still take 30% of it.
4. **Counters**: a ▲▲ (+60%) matchup clears a wave **at least 35% faster** than a neutral one (time-to-clear, matchup table in `npm run balance-report`).
5. **Economy and ancient targets** (per team):
   - first rare general around round 5-8, first legend around round 15-20, first ancient around round 30-40;
   - 1-2 ancients per team at game end. The old rules already created 11.8 ancients per game (both teams), far too many, and the new merge rules make ancients ~2x faster (expected draws to the first ancient 106 → 50), so the final pass must lower the ancient draw rate and/or the +2 / +3 merge jump chances;
   - report coins per team per round (allowance + kills + sells) so the draw counts can be checked against these targets.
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

## Findings for the final balance pass
Measured with the greedy bots on the OLD merge rules (identical units only) and the numbers of commit 3080893 (category multipliers as now, enemy hpMult 1.345), 400 games, no changes made:
- **Losses come from boss rounds.** Castle damage happens only right after boss rounds (rounds 11, 21-22, 31-32, 41-42, 51-52; average castle HP lost there: R11 19.9, R21 16.6, R22 21.5, R31 5.0, R32 36.2, R41 2.3, R42 33.4, R51 1.4, R52 20.6). Normal waves cause practically no castle damage.
- A leaked boss costs 25 castle HP and every boss round has **two bosses** (one per end), so one failed boss round costs **50 HP**; two failed boss rounds end the game. Games ended at R21-22 (132 of 400), R31-32 (133), R41-42 (98), R51-52 (20).
- Boss waves are a huge HP spike against the same team damage: team damage per round (field DPS x 40 s) over the HP to remove (both sides' wave) is ~7.7 at R9 but 1.7 at R10 (boss), ~6.7 at R11; R20 1.3, R30 1.1, R40 1.0. A boss is one target, so only the units in range of it deal damage.
- **Ancients are not the problem.** Created: 11.5 per game (both teams); first ancient per team at round ~15 (median 15, 87% of teams), first legend ~8, first rare ~2 — all far earlier than the targets above. Ancients alive on the field per team at round start: R10 0.24, R20 1.0, R30 3.4, R40 8.4, R50 17.2. None sat in the barracks, ~2% stood where they could not reach any enemy of their area, none were used as merge material and none were sold.
- Late game (R45+) even normal waves get close to the team's total damage (ratio ~0.8-1.0).
- Coins per team per round (allowance + kills): R1 18, R5 24, R10 20 (boss round: few kills), R15 40, R20 28, R25 61, R30 39, R35 83, R40 54, R45 114, R50 74, R55 143.
- A temporary 10% difficulty tune with the NEW merge rules (stopped, not kept) gave: enemy hpMult 1.345 → 0.0%, 1.047 → 0.4%, 0.937 → 4.3%, 0.895 → 7.2%, 0.816 → 21.9% bot clear rate.

## Dense waves (2026-10-27, feel change, not tuned)
Rounds 5+ have 3-5x more enemies (`BALANCE.rounds.waveDensity`), each wave's total HP, kill coins and leak damage split between them (integers). Re-check in the final balance:
- 손견 (+1 coin per kill) now earns 3-5x more per wave; 감녕/공손찬-style per-hit effects scale with the count too.
- AoE generals (주유, 제갈량, 장비, 관우 sweep, 육손 chains, strategists, spears) vs single-target ones (위연, 황충, 하후연, 안량 first hit): many small enemies favour AoE a lot; also 하후돈's execute and 안량's x2 first hit per enemy.
- Leak damage: split leaks are 0 or 1 per enemy now; check castle loss pacing and the boss leak (unchanged, 25).
