# 삼국 랜덤 디펜스 (samguk-td) — Design

A 4-player co-op Three Kingdoms random tower defense web game.

## Roadmap

- **Step 1 (this)**: project setup + the core game running in ONE browser with placeholder shapes (no art, no multiplayer).
- Later: art (possibly from the shared local ComfyUI, see `D:\ai-game\_tools\ComfyUI\README_ko.md`), 4-player co-op networking (likely lockstep with commands).

## Tech

- Vite + TypeScript + Phaser 3.
- ALL game rules live in a pure TypeScript "sim" module (`src/sim`, no Phaser, no DOM) that runs the same in the browser and in Node: fixed tick (20 ticks/s), seeded RNG, deterministic.
- Rendering and UI only read sim state and send commands.
- All numbers live in ONE config file (`config/balance.ts`).

## Game rules (v0)

### Map
- Two zones side by side, A and B. Each zone = a square road loop around a grid of placement cells (default 7x5).
- Enemies spawn at BOTH ends at the same time: A-side enemies walk one lap of zone A, then one lap of zone B, then hit the castle; B-side enemies do B then A then the castle (figure-8).
- Castle HP 100; reaching it costs HP by enemy tier: normal 1, rare 2, elite 4, legend 8, boss 25. HP 0 = game over for all.

### Teams
- Team A (2 players) can only place/act in zone A, team B only in zone B.
- Inside a team, coins, units, barracks (9 slots) and upgrades are SHARED and both players can do everything.
- For now one browser controls all 4 seats with a seat switcher (1-4) for testing.

### Draw (cost 5 coins)
normal soldier 50%, skilled soldier 30%, elite soldier 10%, rare general 8%, legend general 1.5%, ancient general 0.5%.

### Categories (allies AND enemies)
- sword, spear, cavalry, bow, strategist.
- Cycle order: sword -> spear -> cavalry -> bow -> strategist -> sword.
- Damage multiplier by cycle distance from attacker to target: next = +60% (strong counter), two ahead = +25%, same = 0, two behind = -20%, directly behind = -40%.

### Soldiers (one per category per tier)
| tier | sword | spear | cavalry | bow | strategist |
|---|---|---|---|---|---|
| normal | 도부수 | 창병 | 경기병 | 궁병 | 서생 |
| skilled | 쌍검병 | 장창병 | 철기병 | 연노병 | 책사 |
| elite | 단양병 | 함진영 | 호표기 | 선등사 | 모사 |

### Generals (each has a category and one unique trait; placeholder traits OK)
- ancient: 조조, 제갈량, 관우, 여포, 사마의
- legend: 유비, 손책, 주유, 장비, 조운, 마초, 장료, 육손
- rare: 하후돈, 하후연, 허저, 전위, 서황, 장합, 황충, 위연, 감녕, 태사자, 여몽, 안량

### Merge (v2, step 10: by category / tier)
- Roll for the result tier: same 20%, +1 70%, +2 9%, +3 1% (cap at ancient).
- Soldiers: ANY 3 soldiers of the SAME CATEGORY merge. The roll starts from the LOWEST tier among the 3. The result stays in that category; past elite it becomes a general of that category if one exists at that tier, else a random general of that tier. (config `merge.keepCategory = false` makes the category random.)
- Generals: ANY 3 generals of the SAME TIER merge; result tier by the same roll from that tier; the general is random, preferring the category that appears most among the 3.
- UI: selecting a unit highlights its valid partners (white = same tier, no loss; orange = other tiers). Clicking it again (or M / the button) merges with the sim's choice of partners (closest tier first); if the 3 have mixed tiers a confirm asks first: "높은 등급이 손해를 볼 수 있어요".
- Auto-merge only combines units of the same category AND the same tier, lowest tier first (never ancients).
- Padlock (🔒, key L): a kept unit is never used as merge material, manual or auto.
- (v1 merged only 3 IDENTICAL units; a specific rare general is 0.5% of a draw, so general merges almost never happened.)

### Boss resistance
- Bosses take only 30% of any stop / freeze / stun / slow, both duration and strength (`BALANCE.boss.controlFactor`); all control goes through `applyControl()` in the sim. A small "보스 저항" text shows when it happens.
- Bosses are immune to execute effects (`canExecute()`); every future skill must use these.

### Pause (multiplayer)
- Each player can pause at most 3 times per game, 60 s max each (remaining count on the pause button). The player who paused or the host can unpause.

### Combat
- Melee (sword, spear) only on cells next to the road; bow/strategist/cavalry anywhere.
- Units attack the nearest enemy in range; strategist = small area + slow; cavalry = fast attacks.

### Economy
- Coins per kill, per-round allowance equal for both teams, sell refund.
- Tier-group upgrades (normal-skilled-elite / rare-legend / ancient) raise attack for the whole team.

### Rounds
- 60 rounds, 40 s each, boss every 10 rounds.
- Each wave shows its main enemy category in advance ("next wave: spear").

## Placeholder look
- Units = colored circles by category (sword orange, spear green, cavalry red, bow blue, strategist purple) with a tier ring and a 1-2 letter label.
- Enemies = squares in faction colors.
- Floating damage numbers colored by matchup.

## Step 1 "done"
- The repo builds and runs with `npm run dev`.
- The sim has Node unit tests (determinism with a fixed seed, draw odds, merge odds, counter multipliers, figure-8 path, castle damage).
- A few rounds were played in the browser and checked.
- Changes are committed.

## v0 implementation defaults (Step 1)

Chosen where the spec was open. All numbers are in `config/balance.ts`.

- **Map**: tiles; zone ring 9x7 around the 7x5 grid, 1 empty column between zones holding the castle. Spawn portals at the far left (A) and far right (B).
  A-end path: full clockwise lap of A from its outer middle, then over the top to A's inner gate, across the connector, full lap of B, then into the castle (B-end mirrors). Both paths are 75 tiles. (Because a lap has to start/end at the gate, the first zone is walked ~1.5x.)
- **Melee cells**: the 20 grid cells touching the road ring (8-neighbour); the inner 5x3 is ranged-only.
- **Barracks**: drawn units go to the team barracks (9 slots); full barracks = cannot draw. Units in the barracks do not attack. Place/move by clicking; Shift+click on an occupied cell swaps.
- **Merge**: needs 3 units with the same identity (same soldier type, or the same named general) anywhere in the team (field or barracks); the result takes the clicked unit's spot.
- **Units**: attack by tier 10/24/55/120/280/700; cooldown sword 1.0s, spear 1.15s, cavalry 0.5s, bow 1.0s, strategist 1.5s; range (tiles) 1.5/1.8/2.2/3.5/3.0. Strategist hits everything within 0.9 tiles of the target and slows 30% for 1.5s.
- **General traits** (placeholder): atk %, attack speed %, +range, crit chance (x2), splash, slow, +coins per kill, adjacent-ally attack aura.
- **Economy**: start 25 coins/team; allowance 8 + 1 per round, same for both teams at each round start; kill coins normal 1 / rare 3 / elite 6 / legend 15 / boss 40 go to the killer's team; sell refund 2/5/10/20/50/120 by tier.
- **Upgrades**: 3 tier groups, +10% attack per level, cost 20+10·lvl / 40+20·lvl / 80+40·lvl, max lv 20.
- **Waves**: 5 s prep, then 40 s rounds (next round starts on the timer even if enemies remain). Each round spawns the same wave at both ends, 1 enemy/s, 10 + round/4 enemies; 75% are the announced main category. Rare/elite/legend enemies appear from rounds 3/12/25 with growing odds. Every 10th round is one boss per end. Win = round 60 cleared; lose = castle HP 0.
- **Enemy HP**: 30 · (1 + 0.3·(r-1) + 0.065·(r-1)²) · tier mult (1/3/7/16/60). Tuned so the simple test bot sometimes wins, sometimes loses around rounds 30-40.
- **Factions** (enemy square color): 황건적, 동탁군, 원소군, 남만, 오환, cycling per round. The enemy's category letter is drawn on the square.
- **Determinism**: sim state is plain JSON; RNG is mulberry32 stored in the state; only + - * / sqrt floor round are used, no Date/Math.random. Commands are applied at the start of a tick in list order. `hashState()` gives an FNV-1a hash for desync checks. The browser drives the sim from a timer (not the render loop) so it keeps ticking when frames are throttled.
- **Testing aids**: seat switcher 1-4, speed x1/x2/x4, pause, per-team "자동" bot, `?seed=N` URL param, `window.td` debug handle.

## Step 2 defaults

- **UI**: top bar = round, time, castle HP, both team coins, pause, x1/x2, new game (+ seat switcher and per-team bot for testing). Team panel = [뽑기 5원], [자동 합성] toggle, 3 upgrades, current/next wave with matchup icons per own category (▲▲ +60%, ▲ +25%, – 0, ▼ -20%, ▼▼ -40%). The barracks row sits under each zone.
- **Controls**: drag a unit to a cell (move/swap) or to an empty barracks slot (store). Click selects and pulses all identical units; clicking the selected unit again merges when there are 3. Right-click or long-press (0.55 s) sells immediately.
- **Auto-merge** is a team setting inside the sim (`autoMerge` command, so it stays deterministic): every 10 ticks one triple is merged, lowest tier first, ancients never.
- **Difficulty**: single difficulty (Step 3). `BALANCE.enemies.hpMult` is tuned by `npm run tune` to a ~5% greedy-bot clear rate, the old "hell" level (2000 games per check; result x1.495 → 5.3% on map v1, x1.164 → 4.4% on map v2 with the center corridor).
- **Headless simulator**: `npm run sim -- --games 2000` (worker threads). Greedy bot: merge first, place best units (melee next to road, ranged inner), swap out weaker field units, upgrade the strongest group once 20 units are on the field, draw, sell the weakest barracks unit when stuck. Step-2 results in `docs/sim-report-step2.txt`.
- **Hosting**: Cloudflare Pages static (`npm run deploy`), see `docs/network.md` for the multiplayer plan and free-tier budget.
- **Art**: soldiers are 48 px pixel sprites from `art/sprites/soldiers/<category>_<tier>.png` (pipeline in `docs/art.md`); generals stay placeholder circles until their art batch.

## Map v2 (Step 5): center corridor

```
 [ loop A ]  c | c  [ loop B ]     loops: road ring around a 7x5 grid per team
 [ 7 x 5  ]  c | c  [ 7 x 5  ]     top row between the loops = bridge
 [ cells  ]  c | c  [ cells  ]     '|' = center corridor, 'c' = shared center cells (2 x 8)
  barracks   c | c   barracks
               castle              castle at the bottom of the corridor
```
- Enemy path: A-end enemies do one lap of A (they start at A's outer middle, walk the full loop and on along the top to the bridge), cross the bridge, one full lap of B, then walk the bridge back to the corridor top and down the corridor to the castle. B-end enemies mirror this (B, then A). Both paths are 82 tiles. Castle damage by tier unchanged (1/2/4/8/25), castle HP 100.
- Every path segment has an area: loop A, loop B, bridge, corridor. Zone A units shoot only loop-A enemies, zone B units only loop-B enemies, center units only corridor enemies (splash too). Nobody can hit enemies on the 4-tile bridge.
- Center cells are shared by both teams (a cell held by one team cannot be taken by the other), at most `center.maxUnitsPerTeam` = 3 units per team; any category may stand there.
- Moving a unit from the zone/barracks into the center locks it for `center.lockSeconds` = 60 s: it cannot be moved back, stored, merged (also not as an ingredient) or sold. Moving between center cells is allowed and does not reset the lock.
- UI: purple center cells, "중앙 n/3" per team panel and under the corridor, a team letter + lock countdown on each center unit.
- Greedy bot: once its zone has 15 units, it moves its strongest zone units into its own center column (bottom first) up to 3.

## 4-player map route (2026-10-29)

Enemies enter a corner zone at the outer side's middle (the edge bridge), walk 1.5 laps of its loop, take the exit
road and the joined road to the central loop, then go 3/4 of a lap straight to its left exit and down the short road
to the castle: top zones (1, 2) enter at the loop's top and go clockwise (right side down, bottom side left, left side
up), bottom zones (3, 4) enter at the bottom and go counter-clockwise (right side up, top side left, left side down).
Bosses walk the same. Path length 70.5 tiles (was 78.5: a whole lap + a quarter in the central loop, 20 tiles -> 12).
Source: src/map4/geo4.ts.
