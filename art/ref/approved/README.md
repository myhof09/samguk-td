# Approved reference sprites (tier 0)

sword_0 도부수, spear_0 창병, cavalry_0 경기병, bow_0 궁병, strategist_0 서생 — 64 x 64, feet on row 60.

- Pipeline: Animagine XL 4.0 Opt draft -> SDXL base + Pixel Art XL LoRA img2img (0.55) -> BiRefNet cutout ->
  whole-sprite scale + plain area downscale (AI shading, eyes and faces kept) -> stray edge pixels removed.
- Face ~13 px cheek to cheek for all; infantry 52 px from head gear to feet (only the body below the chin
  resampled), cavalry ~50 px.
- Tier 0 clothing recolored to grey by luminance (shading kept); irises darkened to brown; spear_0's cloth mask
  recolored to a grey scarf. Skin, hair, wood, metal and the horse coat are natural.
- Build: `build_v4.py` with `v4.json` (sources in `src/`, masks cached next to them). History: `art/ref/v4/`.
