# PixelFX for Unity

A reusable folder: copy `tools/pixelfx-unity/` into any Unity project as `Assets/PixelFX/` (keep `Editor/` and
`Runtime/`). Unity 2021.2 or newer (Unity 6 included), with the 2D Sprite package (`com.unity.2d.sprite`, in every 2D
template).

- **Tools > PixelFX > Import Sheet**: pick a pixelfx sheet JSON. Its PNG must sit next to it. The sheet comes from
  pixelfx `node tools/render.mjs <id> --sheet`, or from samguk-td `npm run fx:render <category/name>` (that one also
  adds `meta.play`: impact frame and blend). The importer:
  - copies the pair into `Assets/PixelFX/<name>/`, unless it is already under Assets;
  - sets the PNG to Sprite (Multiple), Point filter, uncompressed, no mipmaps, 16 pixels per unit (edit
    `PixelsPerUnit` to match your art);
  - slices it into the JSON frames, with the effect's pivot (`meta.pixelfx.pivot`) as each sprite's custom pivot;
  - writes `<name>.anim`, a SpriteRenderer clip. Each frame keeps its own duration, the clip loops when the effect
    loops, and an `OnPixelFxImpact(float hitStop)` event sits on the impact frame.
- **PixelFxImpact** (Runtime) receives that event and does two things. It exposes it as a UnityEvent for sound,
  shake or damage. It can also pause the Animator for the effect's hit-stop.
- **Blend**: the console line says whether the effect is additive. For additive effects, give the SpriteRenderer an
  additive sprite material. For example, URP's `Sprite-Unlit-Default` with an additive blend, or a Particles/Additive
  material.
- Scripted use: `PixelFx.Editor.PixelFxSheetImporter.Import("path/to/name.json")` returns the clip.

pixelfx is MIT (https://github.com/patch-gg/pixelfx). Keep its license with what you ship (see THIRD_PARTY_NOTICES.md
in samguk-td). Do not use its Patch Pixel font.
