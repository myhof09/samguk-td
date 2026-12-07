# HANDOFF (samguk-td) — state at 2026-12-08

## 증강 개인 (augment solo) — live state
- **Web** = c0c3ff2-202612071801 (2026-12-08): 증강 개인 with gold / 장수 강화 / 증강 구매, picked-augment panel, orbs +
  shadow archer visible, mode-5 best-round fix (backedGame used the 1인 floors: rounds were cut ~35%; src/net/daily.ts).
- **OneStore + global** = c31d6f2 (2026-12-07): the first 증강 개인 release (no gold economy, the old records cap).
  Next deploy there: `node scripts/deploy-all.mjs --only=onestore` / `--only=global` (global: patch screen on with
  `node scripts/admin.mjs maintenance on <msg> --edition=global`, wait for its games, deploy, `maintenance off`), then
  `node scripts/admin.mjs verify --edition=global` restores the 19 cut 증강 개인 best rounds (verifyResult raises them).
- master == aug/base == c0c3ff2 (not pushed). Docs: docs/augment-solo.md (contract, balance, economy notes).

## Open (ask the user)
- 초선차전 (store) card texts are unclear: proposed "맞힌 화살 N발마다, 성에 가까운 적들에게 N발을 한꺼번에 되쏨 (발당 X%)"
  in all 4 languages (src/data/aug-text/*.json; keep scripts/aug-fit.cjs at 0 overflow). Not done yet.
- Phone: moving the general on a real iPhone was reported broken; safeguards added (touchcancel / stuck first finger);
  `?aug&touchdebug` logs why a press sends nothing. Not confirmed on a real phone.
- 2-player rooms show "2배속 투표 0/1" (each plays their own room): maybe just "2배속" (asked, no answer).

## Tools / checks
- Balance: scripts/aug-bal.ts (smart / random bots incl. botBuys), aug-tune.ts, aug-reach.ts; records floor check
  scripts/aug-plaus.ts; perf scripts/aug-perf.ts + aug-fps.cjs (--gpu --warm 25 --partner); card text fit
  scripts/aug-fit.cjs (global dev server); touch scripts/aug-touch.cjs.
- Paseo worker worktrees (all merged, safe to archive): .paseo/worktrees/2lsjt7qi/aug-render, aug-perf, aug-r60.

# HANDOFF (samguk-td) — state at 2026-11-08

## Live
- **2026-11-14**: web + OneStore = 54332e8-202611131856 (rounds 101-110 백귀야행 with Codex art loaded from round 90, 염라대왕;
  110R rankings in keys hofx<mode>; 24 new generals (roster 2) + 19 new 조합 with art; enemies walk on the ground; per
  mini-boss HP). Web maintenance off. Global = c0e67c6-202611131905 (same code; patch screen on, waited for its games, off). Barracks attacks: asked, then
  cancelled by the user (not built).
- **2026-11-08 late**: web + OneStore = f4275b6 (축성: strike only when every way is shut; 9c278c5 reverted). Global left on
  5f13006 (user: its pathing is already right; it lacks only the 게임 방법 tidy, 4ac018c). All patch screens off.
- **2026-11-08**: OneStore = 1e67944-202611081038 (축성 + lobby, enemy HP x0.9; 610d33c's x0.8 NOT on it yet).
  Web + global: patch screen ON (`admin.mjs maintenance on`), `.dry-out/wait-deploy.sh <web|global>` retries
  `deploy-all --only=<ed>` every 30 s until no game is playing, then turns the patch screen off. If a session ends
  before that: check the live build, and run `node scripts/admin.mjs maintenance off [--edition=global]` after deploying.
- **OneStore** (samguk-td-one.pages.dev + samguk-td-one-room): build **a791a22-202611011238** (season 3 since 2026-11-01; backup lobby-2026-11-01T11-13-11-036Z.json), deployed with
  `node scripts/deploy-all.mjs --only=onestore` (no `--force`).
- **Web** (samguk-td.pages.dev + samguk-td-room): build **a791a22-202611011238** (both editions with `node scripts/deploy-all.mjs`, no running game). First web
  deploy after the hold: 6afcfce with `--only=web --force` (the user OKd cutting the one running game). Season 3 since then
  (season-end 2 -> 3; backup lobby-2026-11-01T11-30-40-822Z.json). The web hold is over: both editions deploy normally.
- Every deploy: add the day's player notes to `src/data/patchnotes.json` first (friendly Korean, no dev terms, no balance
  numbers unless the user says so).

## Done today (2026-11-01)
- **조선 + 일본** (25 generals, 13 per kingdom with 이순신): tier / category mix = 오 (조선) and 촉 (일본).
  - Data: `config/balance.ts` (GENERALS, combos, synergy, realm), `config/kits.ts` (skills, one data-driven engine),
    `config/weapons.ts` (25 weapons + awakened skills), `config/generalQuotes.ts`.
  - Skills (sim.ts `kitTimer` / `kitFire` / `zoneTick`): lingering poison cloud, delayed arrow rain, mine, matchlock volley,
    sky bolts, smoke stun, decoy, 풍림화산 cycle, plus plain fx skills. Lingering ones live in `SimState.zones` (absent until used).
  - 진영 시너지: 조선 = range, 일본 = damage to rare+ enemies. 이순신 is 조선 only (the +1 wildcard is gone).
  - **진영 통일 = 12 of 13** for all six kingdoms (`BALANCE.realm.need`); 조선 range +20%, 일본 rare+ damage +25%.
    Measured draws to unite (median generals): old 170-212, new 169-227 (`scripts/realm-odds.ts`).
  - 8 new 조합 (임진 3대첩, 행주의 화약, 홍의장군과 의병, 삼도 수군, 가와나카지마, 도쿠가와 가신단, 나가시노, 전국의 창).
  - Balance: `scripts/kits-calibrate.ts` (each `base` vs the old generals' tier average, HP 20000 + 200000);
    awakening chances matched to bot-game rolls for the outliers (`scripts/awaken-kills.ts`, 20 games).
  - Tests: `test/kits.test.ts` (38), realm / synergy / combos / codex tests updated. 417 pass.
- **Art from the user's GPT sheets** (all credited "GPT image (user-generated)" in `docs/credits.md`; originals in `art/ref/`, never imported, not in the bundle):
  - portraits + field sprites: `art/portraits/cut_new_sheets.py` -> `build_portraits.py` / `art/units/build_gpt_sprites.py`
    (the first cut used a wrong cell-border search and clipped the horses; fixed, all 25 re-cut);
  - weapon icons: `art/weapons/cut_new_weapon_sheets.py` -> `cut_weapons.py`;
  - 조합 cards (575x421, hanja seal drawn in code): `art/tools/gencombo_sheets.py`.
  - Flag font re-subset for 조 / 일 (`art/fonts/subset.py`, run with `PYTHONIOENCODING=utf-8`).
- **Earlier today** (already committed): 합성 by hand (select mode, 확인), end-of-game summary screen, 1인 (solo) mode
  (sim + client + its own records / ranking), records rule (every game counts from round 1; rankings need 10 games).

- **Rounds 91-100, 산해경** (`BALANCE.shanhai`, sim `shanhaiActs`, `test/shanhai.test.ts`): round r = round r - 10 x1.2
  (plan, speed, kinds by tier like 81-90: 구미호 / 삼족오, 필방 -> 2 불씨, 상류 regen 2%/s); 사흉 on 92/94/96/98 (one per
  road, round legend clump x0.5 with hpBoss = ~0.47 of a 손오공; 도철 leak x2, 혼돈 no control, 도올 x0.7 damage, 궁기 x1.5
  speed); 치우천왕 (100) = 손오공 x1.5: 병장기 안개 (seal zone), 청동 형제 at 70/40%, 격노 under 30%. Game end = 100.
  Records: `wukong` flag for boss 90. Measured spawned HP: x1.200 / x1.500 in co-op, solo, vs, 4p.
  Art: the user's 3 GPT sheets -> `art/enemies/cut_shanhai.py` (BiRefNet). Music: 91-99 reuse wukong, 100 wukong_boss.

- **Start gold in parts** (`BALANCE.duo.startGold` [40, 20, 10, 10, 10, 10], rounds 1-6, all modes but 4인; round 1's at the
  game's first tick in prep; `startGold` event -> "+N" popup).
- **난이도 + Season 3** (`test/difficulty.test.ts`): 쉬움 = enemy HP x`BALANCE.enemies.easyHp` 0.7 (`SimState.easy`,
  `createSim(seed, mode, easy)`); rooms carry `easy` (host `{t:'diff'}`, lobby room info, start / resume), quick match
  pairs the same 난이도, 1인 / 혼자 연습 use the player's choice (`src/game/difficulty.ts`, localStorage). Records: a
  room records by its own setting; 쉬움 games go into the mode part's `easy` profile (경쟁: `vsEasy`), never ranked.
  Seasons: `SeasonInfo.prev`; `/hof`, `/profile`, `/find` take `?season=<prev>` (read only) and answer `{season, cur,
  prev}`; `admin.mjs season-end [N]` freezes the ending season's rank lists and starts N. 기록 window rewritten
  (`records-ui.ts openRecords`: season row, 랭킹 | 내 기록, mode chips, 어려움/쉬움, lazy loads cached per visit,
  `recordsChanged()` after a game). The web's season-1 tab and past top-3 box are gone (season1.json still feeds the
  codex). (Web: done at its 2026-11-01 deploy.)
- **받는 피해 증가 stacking** (`Enemy.amp` per source = general def key, 책략병 one; `addAmp` / `ampOf`, `BALANCE.amp.falloff`
  0.5; `test/amp.test.ts`): one general = its strongest only; different generals strongest-first x1 / x0.5 / x0.25 ...
- **Web rooms 4 -> 8** (`NET.webRooms`; 30 spectators per room kept): live on web since 6afcfce. The maintenance notice now goes to the lobby's existing rooms in both editions.

- **Live since a791a22**: 관전 팀 보기 picker + zoom (pinch / wheel / + - 맞춤; scene.ts zoomBy,
  fitView, fitTeam; `client.teamViewSeq`), 4인 shared-road label (no cap there by design). 
  Also: rankings RANK_RULE 2 (평균 피해량 from 10 games, 최고 라운드 / 클리어 from the first; stored
  web rankings rebuilt on the first look after the deploy), CLEAR = round 90 survived
  (`BALANCE.rounds.recordClearRound`, `isClear`; the round-60 추악 rule in the sim is unchanged). Clears already in season-3
  profiles were counted at round 60 (a handful of games since the reset).

## Global edition (i18n), 2026-11-01 - committed, NOT deployed
- Third build target `EDITION=global` (web + language menu en / 한국어 / 简体中文 / 日本語; `npm run dev:global` on :5197,
  `npm run build:global` -> `dist-global`). `scripts/deploy-all.mjs` still knows only web and onestore; a global Pages project /
  room Worker is not set up. Web and onestore bundles are unchanged (DOM compared with the pre-i18n build: identical).
- How it works, how to add text: [docs/i18n.md](docs/i18n.md). Catalogs: `src/i18n/lang/*.json` (1432 keys each),
  patch notes English: `src/data/patchnotes.en.json` (add it with every deploy day), fonts `art/fonts/subset_global.py`.
- Global site prepared, NOT deployed: `deploy-all.mjs --only=global` (opt-in), `rollback-global.mjs`, `admin.mjs --edition=global`,
  English privacy page, per-IP limits + nickname filter (docs/i18n.md "The global site"). Address: samguk-td-global.pages.dev.
- Open: the soldier cell letters (`SOLDIER_SHORT`, only seen when a sprite is missing) and `UnitDef.short` stay Korean;
  Phaser canvas text uses the system font (not the CJK subsets); the records window / lobby with a live room server were
  checked only for keys, not by eye in zh / ja.

## 2026-11-08 축성 mode + lobby redesign (1e67944, x0.8 in 610d33c)
- 축성 room mode 'hex' (방 만들기 > 축성; offline `?hex`): 1인 on a 9 x 11 hex field (`src/sim/map.ts buildMapHex`, cells
  under CENTER_BASE). Enemies walk hex to hex on a BFS field (`src/sim/hex.ts`); cut off they strike the nearest wall / unit
  (`blow`). Walls: `wall` / `unwall` commands (rooms allow them; they count as moves while paused), 10 free then
  `hex.wallCost`. Units have field HP (`hex.unitHp`, full each round). Prep 60 s (`hex.prepExtra`). Enemy HP x
  `hex.enemyHp` 0.8 (the user's call: 0.9 after play, then 0.8 for an easier game; bot games median round 25 -> 36 at
  0.8; measured spawn HP ratio vs 1인 0.800; bot parity was 0.28, `scripts/hexsim.ts`, hex bot `src/sim/hexbot.ts`).
  Records: CoopMode 3, `Profile.hex`, `hof3`, at the game's end only (no replay check). `scripts/hexroomtest.ts`.
  Art: `art/map/hex/` (Codex sheet, credits), forest / camp / barracks cropped from `gptvs.webp` (`src/game/mapart-hex.ts`).
- Lobby redesign (`src/game/lobby.ts`): mode tabs, room table + filters, 빠른 참가, 오늘의 도전 in the button row,
  avatar picker (`src/game/avatar.ts`, localStorage only, unlocks from game events).

## Open / next
- 산해경 has no own music and no fog / brothers effect art (code-drawn fog only).
- Awakening chances of the new generals were matched from a 20-game sample (rare generals stood on the field only 25-116
  rounds): re-measure with more games if awakenings feel off.
- 오다 노부나가 is +18% at low HP (1.04 averaged over both HPs); the dummy test rewards area damage at low HP.
- 신겐's horse tail tip and 나오마사's front hoof touch the sheet cell edge (source art), barely visible.
- No unification banner art for any kingdom (text band only); 조선 / 일본 follow that.
- Skill-sandbox for checks: `?sandbox=1` on the dev server.

## Tools / commands
- ComfyUI python (has PIL, fontTools): `D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\python_embeded\python.exe`; ComfyUI must be
  running (port 8188) for BiRefNet cutouts. Face detector: `D:\ai-game\_tools\anime-face\venv\Scripts\python.exe art/portraits/detect_faces.py`.
- Art rules: `D:\ai-game\_tools\TOOLS.md`, `docs/art-tools.md`. Tests: `npx vitest run`; types: `npx tsc --noEmit` (+ `-p worker`).

## PLiCy upload (global edition)

`node scripts/build-plicy.mjs` -> `samguk-td-global-plicy.zip`, page text in `docs/plicy.md`, details in `docs/i18n.md`. **The PLiCy origin allowlist (`plicy.net` in `ORIGINS`, `worker/src/index.ts`) must never be removed.**
