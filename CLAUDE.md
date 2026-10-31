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
