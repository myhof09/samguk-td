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
