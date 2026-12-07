# 증강 개인 (augment solo): the contract

A room mode built on 개인 모드: one archer general, 3 augment cards after every round, nothing else. This file is the
contract between the engine and the block modules / UI. Read it before touching any `aug` file.

## Files

| File | Owner | What |
|---|---|---|
| `config/augment.ts` | commander | the 75 building blocks (id, kind, unit, max, n range, tags), offer rules, caps, the 20 archer generals and their traits |
| `src/data/augments.json` | commander (`scripts/aug-cards.ts`) | the 500 cards: blocks + numbers. Never hand-edit; change the generator |
| `src/sim/aug.ts` | commander | the engine: state, volleys, shots in flight, the damage pipeline, zones, offers, commands |
| `src/sim/aug/registry.ts` | commander | hooks (`augHook`) and the helper API (`AUG_API`) |
| `src/sim/aug/types.ts` | commander | AugState, AugShot, AugZone, AugHit |
| `src/sim/aug/basic.ts` | commander | conditionals, split / pierce / bounce / boomerang / homing / fan, simple quests, dice, 홀짝 |
| `src/sim/aug/shapes.ts` | worker-main-1 | 연노 burst, 화살비 rain, giant arrow, 쌍궁 twin, 초선차전 store |
| `src/sim/aug/onhit.ts` | worker-main-1 | burn, link, critbolt, corpse, frost, poison, mark, armorbreak, knock, stun, chain, bleed, overkill; element amps + hidden sets / two-tag combos |
| `src/sim/aug/big.ts` | worker-moonshot | beam, railgun, lasernet, meteor, dragon, phoenix, tornado, blackhole, orbs, shadow, pillar, chakram, quake |
| `src/sim/aug/quest.ts`, `odd.ts` | worker-moonshot | 삼고초려; 공성계, 역린, 팔진도 |
| `src/sim/aug/synergy.ts` | worker (aug/synergy) | tag tiers (AUG_SYNERGY: 2 / 4 / 6 cards of a tag -> tier 1 / 2 / 3), named two-block combos (AUG_COMBOS), the offers' tag lean; pure UI helpers `tagCounts`, `tierOf`, `nextNeed`, `wouldRaise`, `comboList`, `activeCombos` (state: `ag.syn`, `ag.synN`, `ag.combos`, `ag.camp`; events `augSyn` { tag, tier }, `augCombo` { id } once a game) |
| `src/sim/aug/gimmick.ts` | worker (aug/gimmicks) | the 20 prism gimmicks: 이간계, 귀순, 공명의 부채, 시간 역행, 축지법, 중력 반전, 무쌍, 거인 장수, 포탑, 보스 길들이기, 별자리, 북소리, 체력 바꾸기, 혼돈, 거울 궁수, 원하는 카드, 도박사, 달, 연쇄 처치, 화살 크기 반전 (state: `ag.gm`) |
| `src/game/aug-*.ts`, CSS | worker-main-2 | general pick screen, card panel, the mode's HUD, picked-augment list |

Never edit a file you do not own; ask the commander for an engine change (a new hook, a new API helper).

## Rules every block follows

- **Deterministic**: only the sim state, `s.tick` and `AUG_API.rand(s)` (the general's own RNG). No `Math.random`, no
  `Date`, no iteration over a `Set` / object whose order depends on insertion from non-deterministic sources.
- **Plain data** in `s.ag` (it is JSON-copied for snapshots and hashed). New fields: add them to `AugState` / `q`.
- **Continuous effects** (beam, tornado, black hole, orbs, traps) are `AugZone`s: they act every `every` ticks on the sim
  clock until `end`. Start them with `AUG_API.zone`; act on them in a `zone` hook that checks `z.k === '<your block>'`.
- **Caps**: never create objects past `AUG.caps` (`shots` 160, `zones` 24, `blasts` 40 per tick): `shoot` / `zone` already
  turn overflow into an immediate act. A module that spawns many hits in one tick must merge them (one hit with the
  summed multiplier on the same enemy).
- **Damage** always through `AUG_API.hit(s, e, base, { src, elem?, nf? })`. A secondary hit (a proc of a proc) passes
  `nf: true` (no on-hit chains forever). Base = `AUG_API.baseHit(s) * multiplier`.
- **Speed** (it runs on phones; late games have 1000+ enemies and thousands of hits a tick): find enemies with
  `AUG_API.near` / `AUG_API.nearest` (a bucket grid, rebuilt once a tick) instead of scanning `AUG_API.enemies(s)` per
  hit; a block that moves an enemy (x / y) inside the tick calls `AUG_GRID.moved(e)` (`AUG_API.push` and big.ts
  `moveTo` do). Time it with `scripts/aug-perf.ts` (per round + hashes; `--save` / `--from` late states) and the phone
  FPS with `scripts/aug-fps.cjs`.
- **Numbers** come from the cards: `sv(ag, id)` (summed v) and `nv(ag, id, default)` (the best n). Never hard-code a
  power that should be on a card; constants that are part of a block's meaning (x0.8 per pierce) go in a top-of-file
  table.
- **Events for drawing**: `{ e: 'augFx', k: '<block>', x, y, x1?, y1?, r?, n? }` for one-off effects, `augZone` is pushed by
  the engine. Phase 1 has no art: the scene draws simple shapes for them; phase 2 replaces that.
- **No gold, no skills, no other system**: never touch coins, units other than the general, upgrades, merges.

## Hooks (registry.ts)

`mult` (conditional factor of a hit), `hit` (after a hit landed, not for `nf`), `kill`, `volley` (targets of a volley),
`shot` (a shot about to fly), `land` (a shot landed), `tick` (every running tick), `zone` (a zone acts), `round` (a round
starts), `leak` (an enemy got through: factor on castle damage), `speed` (attack speed factor), `pick` (a card was picked).

Commands: `augGen`, `augPick`, `augReroll`, `augTarget`, `augWish` (원하는 카드: `{ card }`, valid only while `ag.q.wish > 0`, any card
not picked yet except wish / gambler cards). 도박사 (`ag.q.gamble`) skips offers inside the engine's `openOffer` (not counted as
the player's skips) and then adds 2 prism cards keyed by the seed (`auggamble`).

## Synergies (2026-12-06)

- Every card has 1-2 tags (`AUG_TAGS`: fire, frost, poison, bolt, rapid 연사, pierce 관통, blast 폭발, bounce 튕김, growth 성장,
  gamble 도박, execute 처형, summon 소환), from its blocks (`AUG_BLOCK_TAGS`, applied by scripts/aug-cards.ts).
- A tier adds its blocks to `ag.st` once (they never go away: cards are never lost). Synergy-only blocks live in
  `AUG_SYN_BLOCKS` (synfire, synfrost, synpoison, synbolt, steam, toxic, ignite, reroll) with effect lines in aug-nums.ts.
- A combo is active while both its blocks are on picked cards (trait blocks do not count); it adds its blocks once and
  multiplies hits whose `src` is in its `amp.src`.
- Offers: a card sharing a held tag weighs x `AUG_SYN_WEIGHT` inside its rarity (same keyed rolls).
- Caps (2026-12-07): a poison stack is v of the hit with the hit counted at most 2x `baseHit` (burn / bleed: 5x), at most
  10 stacks; stacks a burst (synpoison) gives away never reach a neighbour's burst (no chain through a crowd: tier 3 was +19 rounds).
- Balance: scripts/aug-syn.ts (`--probe`: each tag's tier-3 effect by a fast damage probe; survival games per tag;
  `--sys`: bots with synergies on / off); scripts/aug-bal.ts
  `--bot smart|random|avg` (`smartChoice` builds around its top 1-2 tags).

## Tests

Short: one `test/aug-<module>.test.ts` per module, each block checked with a hand-made state (createSim(seed, 'solo',
false, false, true), pick cards by pushing them through `augPick` or by setting `ag.st` directly), plus one replay test
(the same commands -> the same hash). `npx vitest run test/aug-*.test.ts` must stay under ~10 s.

## Phase 2 (only after the user's "2단계 진행")

- VFX: read `D:\ai-game\_tools\TOOLS.md`; pixelfx and Sprite Aligner (sa-fx) for every effect; per-general arrow trail /
  hit / crit; shared block effects layered over the general's arrow colour; late-game spectacle by size and additive
  glow (not object count); max ~1 full-screen flash per second; setting "이펙트 줄이기" (en / zh / ja); credits.
- SFX (this mode only; TOOLS.md audio tools; licenses in docs/credits.md): layered shot (string twang + whoosh + deep
  thump); every general clearly different (shot, hit and crit each with its own character - 황충 heavy iron longbow, a
  fire general's flaring hiss, 조선 / 일본 bow types): a shared base layer + a per-general accent layer (small files);
  hit, crit (heavy, crunchy, short low boom), kill; big shapes (beam hum loop, railgun charge + crack, meteor, dragon
  roar, phoenix, tornado, black hole, lightning, explosion), sets and prism procs. Anti-spam: a voice limit per sound
  type, random pitch / volume, a rapid-fire loop past a high attack speed; a limiter on the SFX bus (never clips);
  the existing volume settings; "이펙트 줄이기" lowers SFX density; the general's set previews on the pick screen.
  Report the total added audio size.
- Report: FPS on a phone viewport at round 100 with a heavy build; a short GIF at rounds 10 / 50 / 100.

## Wave size, crowd control, late HP (2026-12-07)

- No far-end twins in this mode (`s.delayed` stays empty): each non-boss enemy has `AUG.hp.twin` x the old HP (0.8, found by bot games: x2 dropped the smart-bot median 29 -> 22). `AUG.caps.field` 300.
- Crowd control on one enemy weakens on repeat (`AUG.cc`, `AUG_API.cc / stun`, push, black hole / tornado pulls, gravity): x1, x0.5, x0.25 (floor) within 4 s, nothing after 12 uses until the window passes; a boss: floor 0.15, nothing after 4. (A floor alone let fast sources keep a stun refreshed: 1000+ enemies held at the spawn 30 s+; the use cap fixes it.)
- Offers (2026-12-07): one at the start (round 1) and after every 10th round (rounds 11, 21, ...: `AUG.offerEvery`), ~11 a game; the first offer is silver or gold, a prism is due by the 3rd offer (`AUG.offer.due`), `bossGold` still applies (each later offer follows a boss round); pickSeconds 30. 삼고초려 (skip 3 picks) and 도박사 (skip 3 offers) were NOT scaled: they are nearly unusable with 11 offers.
- HP curve: x1.01 a round to round 30, x0.985 from 31, x1.02 from 60 (`AUG.hp`); the general reaches 9.1 tiles; smart bot median 31, p90 61.
- Gold economy prices (2026-12-08, `AUG.up` / `AUG.buy`, with the HP curve now x1.03 to 30, x1.05 from 31, x1.06 from 40): 강화 15 / 20 / 25 / 30 gold x1.6 a level (atk +4%, speed +2.5%, crit +1%, crit dmg +4% a level); 구매 silver 80 x3, gold 350 x3.5, prism 1200 x2.5 a purchase (bought cards snowball through synergies: cheap repeat buys sent every game to 115). Smart bot (300 games, fresh seeds): median 41, p90 66, p99 93, 3% reach 80, none 110 (best 108); first 강화 round 2, silver 7, gold 16, prism 35 (57% of games); gold spent 53% 강화 / 47% 구매. Random bot median 31, max 59. The bots' buy rule (scripts/aug-bal.ts botBuys): value per gold in one unit (damage gained), saving for the best option. Runner: drafts/econ.ts + drafts/econ-par.mjs (not committed).
- Tune with `scripts/aug-tune.ts` (smart / random bot games, JSON lines; run 4 parts in parallel).
