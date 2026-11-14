# samguk-td

- Art requests: follow the art-tool rule in [docs/art-tools.md](docs/art-tools.md) (which tool for which art; other
  people's art = words only; no models that exclude South Korea; every license in docs/credits.md).
- Every deploy: first add that day's player-facing notes to [src/data/patchnotes.json](src/data/patchnotes.json) (newest
  day first; friendly Korean, no dev terms; categories graphics / new / map / fix / music; NO balance changes or numbers unless the user says to publish them,
  e.g. 장수 상향 under the `buff` category), then deploy.

- Before any art/animation/audio task, read D:\ai-game\_tools\TOOLS.md and follow it.
- All UI controls must use the shared components of [docs/ui-kit.md](docs/ui-kit.md) (`.wbtn` / `.wbtn.sm` /
  `.wbtn.primary` / `.hero` / `.tile` / `.icon` / `.linkbtn`, `toggleBtn` and `rangeInput` from src/game/controls.ts,
  `select.uisel`): never a one-off button style, a flat light-gold selected / ON state, a plain rounded pill or a
  browser-default control. `test/ui-kit.test.ts` fails otherwise. After UI changes, run `node scripts/ui-audit.cjs`
  and look at the screens.
- Any tuned number (probabilities, rates, HP, rewards): after implementing, ALWAYS verify end-to-end by running the real
  sim / game and measuring the actual outcome against the target (e.g. real rounds-to-awaken, real awakenings per
  game). Report target vs measured. Also sanity-check intermediate measurements (e.g. kills / rolls per round) against
  common sense before using them.
- Reports to the user: Korean, at most ~10 short lines: what changed, what's live, anything I must decide. No
  step-by-step narration, no full test lists, no long tables unless I ask. Screenshots/GIFs only when visual changes
  need my review.
- Global edition (en / 한국어 / 简体中文 / 日本語, `EDITION=global`, see [docs/i18n.md](docs/i18n.md)): every new or changed
  player-facing text must also go into the en / zh / ja catalogs (`src/i18n/lang/*.json`; write it with `t` / `tt` / `td`),
  and every deploy day's patch notes in Korean (`patchnotes.json`) AND English (`patchnotes.en.json`, same order).
  `npx vitest run` (test/i18n.test.ts) fails when a catalog entry or an English note is missing. The global edition is
  deployed only on the user's word (`node scripts/deploy-all.mjs --only=global`); a plain deploy is web + onestore.


## Work split
- Claude: multi-file code changes, debugging, design decisions, VFX (pixelfx + sa-fx), reviewing others' output.
- Codex: all art, only through the art repo's style_batch.py (picks.json records). Never draw outside it.
- DeepSeek (through OpenCode; tools/deepseek_gen.py only for huge batches): bulk text (dialogue, quest text, item descriptions, NPC gossip), translations, data/test-data drafts, small single-file scripts.

## Rules
1. Each agent writes only in its own area: art → art repo; code → game repo; DeepSeek → `drafts/` (gitignored) first, never straight into the game.
2. Claude spot-checks a sample of DeepSeek output and integrates it; it doesn't rewrite it.
3. Never let two agents edit the same file at once.
4. Start a fresh agent session after each finished task; progress lives in HANDOFF.md.
5. Screenshots only when truly needed; keep reports short.
6. Secrets: API keys only in .env (gitignored); never print, paste or commit them.
7. Ask me before deploys, git push, deletes, global installs or anything touching secrets.

## 에셋 스튜디오 (2026-11-15)
- "에셋 스튜디오 돌려줘" for a new image: run `py -3.13 D:/ai-game/_tools/asset_studio/auto.py <image> --game samguk-td` (it decides:
  pixel art -> the 자동 정리 preset, painted art -> the studio's painted chain; results next to the image) and report only its
  3 output lines (the flags and the output path). Settings: `_tools/asset_studio/configs/pixel/samguk-td.json` (도트 도구 page).
