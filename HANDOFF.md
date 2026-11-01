# HANDOFF (samguk-td) — state at 2026-11-01

## Live
- **OneStore** (samguk-td-one.pages.dev + samguk-td-one-room): build **891de81-202611011024**, deployed with
  `node scripts/deploy-all.mjs --only=onestore` (no `--force`).
- **Web** (samguk-td.pages.dev): still **3b3c99c** (2026-10-30), on hold: a web deploy would ship the server / login changes
  made since. Do not run `npm run deploy` or `--only=web` until the user OKs it.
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

## Open / next
- Awakening chances of the new generals were matched from a 20-game sample (rare generals stood on the field only 25-116
  rounds): re-measure with more games if awakenings feel off.
- 오다 노부나가 is +18% at low HP (1.04 averaged over both HPs); the dummy test rewards area damage at low HP.
- 신겐's horse tail tip and 나오마사's front hoof touch the sheet cell edge (source art), barely visible.
- No unification banner art for any kingdom (text band only); 조선 / 일본 follow that.
- Web deploy hold (above). Skill-sandbox for checks: `?sandbox=1` on the dev server.

## Tools / commands
- ComfyUI python (has PIL, fontTools): `D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\python_embeded\python.exe`; ComfyUI must be
  running (port 8188) for BiRefNet cutouts. Face detector: `D:\ai-game\_tools\anime-face\venv\Scripts\python.exe art/portraits/detect_faces.py`.
- Art rules: `D:\ai-game\_tools\TOOLS.md`, `docs/art-tools.md`. Tests: `npx vitest run`; types: `npx tsc --noEmit` (+ `-p worker`).
