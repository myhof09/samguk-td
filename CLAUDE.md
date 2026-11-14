# samguk-td

- Art requests: follow the art-tool rule in [docs/art-tools.md](docs/art-tools.md) (which tool for which art; other
  people's art = words only; no models that exclude South Korea; every license in docs/credits.md).
- Every deploy: first add that day's player-facing notes to [src/data/patchnotes.json](src/data/patchnotes.json) (newest
  day first; friendly Korean, no dev terms; categories graphics / new / map / fix / music; NO balance changes or numbers unless the user says to publish them,
  e.g. 장수 상향 under the `buff` category), then deploy.

- Before any art/animation/audio task, read D:\ai-game\_tools\TOOLS.md and follow it.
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


## 에셋 스튜디오 (2026-11-15)
- "에셋 스튜디오 돌려줘" for a new image: run `py -3.13 D:/ai-game/_tools/asset_studio/auto.py <image> --game samguk-nerf` (it decides:
  pixel art -> the 자동 정리 preset, painted art -> the studio's painted chain; results next to the image) and report only its
  3 output lines (the flags and the output path). Settings: `_tools/asset_studio/configs/pixel/samguk-nerf.json` (도트 도구 page).
