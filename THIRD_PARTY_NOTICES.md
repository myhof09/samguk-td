# Third-party notices

Third-party code and tools vendored in this repository, with their licenses. Art, music, fonts and AI models are
listed in [docs/credits.md](docs/credits.md).

## pixelfx

Code-driven pixel art effects (`tools/pixelfx/`, pinned commit in `tools/pixelfx/VERSION`; its Claude Code skill in
`.claude/skills/pixelfx/`). It renders the effect sheets in `art/fx-pixelfx/`. Our scripts around it
(`scripts/fx-render.mjs`, `src/game/pixelfx.ts`, `tools/pixelfx-unity/`) are ours.
Source: https://github.com/patch-gg/pixelfx

```
MIT License

Copyright (c) 2026 Patch
Copyright (c) 2026 Hugo Duprez

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Attributions (from pixelfx's NOTICE.md):

- **Hugo Duprez.** `src/core/sim.js` and the effects that say so at the top of their file adapt Sprite Fusion's
  open-source pixel art VFX (https://www.spritefusion.com/pixel-art-vfx), Copyright (c) 2026 Hugo Duprez, MIT License.
- **Hollow Crown.** `src/core/act.js` adapts how Hollow Crown plays its skills (poses on 12 fps steps, hit-stops, the
  springy straw target), from https://github.com/rehan-remade/hollow-crown, Copyright (c) 2026 rehan-remade, MIT
  License.
- **Patch Pixel font: not included.** pixelfx's `gallery/fonts` (the Patch Pixel font) is Patch's own and is not
  covered by its MIT license. It is not in this repository, and it is not used in anything we make or ship.

## claude-pxl

Pixel art as code (sprites, animations, sheets, Aseprite-style JSON, GIF): `tools/claude-pxl/`, pinned commit in
`tools/claude-pxl/VERSION`; its skill in `.claude/skills/pxl-pixel-art/` (paths adjusted).
Source: https://github.com/crsolver/claude-pxl (commit 21fee41f7ecce00bc868d7567f24ffd0f3acc8fa)

```
MIT License

Copyright (c) 2026 crsolver

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## animation-principles (skills `game-development`, `game-designer`)

Knowledge-only Claude skills, unchanged: `.claude/skills/game-development/`, `.claude/skills/game-designer/`.
Source: https://github.com/dylantarre/animation-principles (commit 83597134ba8ff59838270f94d7ac7282ffa3b54d)

```
MIT License

Copyright (c) 2024 Dylan Tarre

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## AbsolutelySkilled pixel-art-sprites (skill `pixel-art-sprites`)

Knowledge-only Claude skill: `.claude/skills/pixel-art-sprites/`. Taken from the last commit that has it (removed upstream
later). Local changes: the forced-emoji line, the companion check (it ran `ls` on skill folders and offered
`npx skills add` installs) and `recommended_skills` are removed.
Source: https://github.com/AbsolutelySkilled/AbsolutelySkilled (commit 2f13162194ef2896ee497d398fd9354e8ebe2ca6)

```
MIT License

Copyright (c) 2026 AbsolutelySkilled

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Fonts: Pretendard, Noto Sans SC, Noto Sans JP (the 증강 개인 card panel)

Subsets (WOFF2, `src/assets/fonts/aug-*.woff2`, made by `art/fonts/subset_aug.py`; list in docs/credits.md) of:

- Pretendard, Copyright (c) 2021, Kil Hyung-jin (https://github.com/orioncactus/pretendard), with Reserved Font Name
  "Pretendard". The subset is a Modified Version and carries its own name, "Samguk Sans".
- Noto Sans SC, Noto Sans JP, Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'
  (https://github.com/google/fonts/tree/main/ofl/notosanssc, .../notosansjp).

All are licensed under the SIL Open Font License, Version 1.1 (https://openfontlicense.org): use, study, modify and
redistribute freely, also bundled with software, as long as the fonts are not sold by themselves, Modified Versions do
not use a Reserved Font Name, and this notice and the licence go with them. The full licence text is in each font's
source package (Pretendard `dist/LICENSE.txt`, google/fonts `OFL.txt`).
