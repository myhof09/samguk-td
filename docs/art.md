# Art pipeline (shared ComfyUI)

ComfyUI: `D:\ai-game\_tools\ComfyUI` (see its README_ko.md). Run the scripts with its embedded python:
`D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\python_embeded\python.exe`.

1. `art/prompts/style_base.txt` is prepended to every prompt; per-soldier prompts in `art/prompts/soldiers.json`.
2. `python art/tools/gen.py draft` — FLUX schnell Q4_K_S, 512x512, 4 steps, batch 4 per soldier, all jobs queued at once, seed 1000 → `art/raw/soldiers/draft_<id>_0000N_.png` (local only, gitignored).
3. Pick one per soldier, then `python art/tools/gen.py final id:N ...` with `FINAL_CACHE=1` — FLUX dev Q4_K_S img2img (denoise 0.5, 14 steps, built-in EasyCache node) → `art/raw/soldiers/final_<id>_00001_.png`.
4. `python art/tools/process.py` — runs `D:\ai-game\_tools\pixel\pixel_cleanup.py` (48 px tall, 24 colors; per-sprite flags in soldiers.json `cleanup`) → `art/sprites/soldiers/<id>.png` + `_sheet.png`.

Batch 1 (soldiers) timing on the RTX 4060 8 GB, 512x512:
- schnell 4 steps: ~4.5–6 s per image (batch of 4 in 18–25 s)
- dev 14 steps: ~43 s per image; dev 14 steps + EasyCache: ~19 s (same look on 2 test images → used)
- dev 8 steps + FLUX.1-Turbo-Alpha LoRA (alimama-creative, official): ~28–33 s (LoRA on GGUF is slow) → not used
- final img2img (dev, 0.5, 14 steps, EasyCache): ~30 s per image (CPU was busy with the simulator)

Chosen drafts: sword_0:4 spear_0:1 cavalry_0:1 bow_0:1 strategist_0:1 sword_1:1 spear_1:2 cavalry_1:2 bow_1:1 strategist_1:1 sword_2:4 spear_2:2 cavalry_2:2 bow_2:1 strategist_2:1.
Known issues: 연노병 (bow_1) crossbow reads like a rifle; 호표기 (cavalry_2) has no tiger motif; 함진영 (spear_2) shield looks Western (cross emblem).

## Step 3 fixes
- Re-rendered (schnell drafts seeds 1000/2000 → dev img2img 0.5 + EasyCache): bow_0:5, bow_1:9, bow_2:10, spear_0:7, spear_1:5, spear_2:6, sword_1:5.
  Prompts now force the main clothing color (spear = green tunic/scarf, bow = blue tunic/headband), a Zhuge repeating crossbow with "no gun, no firearm, no rifle, no barrel" for bow_1/bow_2, and "one sword in each hand" for sword_1.
- pixel_cleanup: color is averaged over foreground pixels only; thin lines (far from the body, long components) are kept as unbroken 1-px lines and are not darkened by the outline; stray specks < 4 px are dropped.
- Hand fix: bow_0 bowstring drawn as a 1-px line from the top tip to the bottom tip (`lines` in soldiers.json, applied by process.py).

## Batch 2: the map (Three Kingdoms camps + Hulao-style pass)
Pipeline: `python art/tools/genmap.py draft` (schnell, 4 steps, batch 4, all queued) → pick → `genmap.py final id:N ...` (dev img2img 0.5, 14 steps, EasyCache) → `genmap.py variant` for the damaged / burning castle → `python art/tools/buildmap.py` → `art/map/atlas.webp` + `atlas.json` (Phaser JSON-hash atlas, lossless WebP, 2048×697, 367 frames, ~160 KB). Prompts: `art/prompts/map.json` (object style vs a separate texture-only style; the first texture drafts drew whole camps because of the "military camp" style words).
- Ground: 144×144 seamless textures (downscale + half-offset blend) cut into 3×3 tiles of 48×48; tile (x%3, y%3) is placed so neighbours always match. Muted: zone A yellowed steppe + dirt road (ruts rotated on horizontal stretches), zone B green meadow + gravel, paving for the pass, planks for the bridge, water for the river.
- Road edges: 16 neighbour masks × 9 subtiles per grass type; a shared jagged profile per side lets grass creep over the road where it does not continue.
- Objects: pixel_cleanup (`--largest` drops props the model put next to the banner/pine; the castle is cropped to the gate tower `--crop-x 0.3 0.7`, 128 px tall).
- Code: `src/game/mapart.ts` draws the map (48 px tiles, 2-tile scenery margins, 3 tiles under the castle), stone walls with battlements and braziers along the pass, raised center platforms with a purple edge, melee cells with a warm border, castle state by HP (smoke and flames added in code), hit flash on leaks, flames (4 procedural frames), waving banners (4 frames), river shimmer, enemy-faction tint on the spawn-gate banners.
- Picks: grass_a 8, road_a 7, grass_b 5, road_b 8, water 5, paving 1, planks 1, banner 4, cart 2, palisade 3, rack 4, reeds 4, tent 2, torch 4, arch 2, bamboo 2, brazier 3, dock 2, gate 1 (gate 2 had a sign with text), watchtower 2, castle 1, mountains 2, pine 2.
- Time: about 35 minutes (drafts ~13 min incl. ComfyUI start, texture re-draft 2 min, finals ~8.5 min at ~22 s/image, castle variants 1.5 min, build/code the rest).

## Map polish (v3)
- The ground is painted once at load into one canvas texture (no tile grid): soft-blurred masks blend the two camps, roads are curved strokes with roughened edges and a darker worn shoulder, wheel ruts on the northern road, ~500 scattered details (grass tufts, stones with shadows, flowers/seed heads, puddles), big soft light/shade blotches against visible repeats, a warm top-left light.
- River: smooth irregular shoreline (roughened + quadratic curves) with a sand bank, mud line, foam dashes, pebbles and reeds along it; shimmer only on open water.
- Pass: darker worn road down the middle; center cells are raised stone platforms (drop shadow, side face, lit edge, purple border). The entrance arch sits below the bridge row, so the wooden bridge is fully visible.
- Props stand on contact shadows; fences are lower (62%) so the mountains (faded into the camps) show.
- UI: castle HP panel right of the castle, center counters left of it, barracks labels above the barracks; damage numbers on the same spot within 0.2 s are summed, max 40 on screen, kept inside the map.
- Screenshot: `docs/map_v3.png`.

## Reference pass (v4): two moods
Reference: a vivid island TD map (sandy rounded road, fenced bright field, dense tree clusters, blue sea with foam and rocks).
- North (zone A): warm golden grading, sparse autumn trees (orange/brown), dead trees, sandstone boulders, dark wooden stake fence around the field, drifting dust.
- South (zone B): cool fresh grading, dense lush round trees and bamboo clumps, pale bamboo fence around the field, fireflies, a vivid blue river with a turquoise shallow band, double foam line and rocks with foam rings.
- Trees/bushes/rocks are painted at half resolution and scaled up (chunky pixels), only in the scenery margins (never on roads, cells, the pass or barracks); the whole ground layer gets a saturation/contrast pass.
- Screenshot: `docs/map_v4.png`.

## Unit readability
- Every unit is fitted by its sprite's bounding box into a tier footprint (fraction of the 48 px cell: normal .78, skilled .82, elite .86, rare .90, legend .93, ancient .96), feet on a common baseline; wide cavalry gets the same footprint as standing infantry. Nothing is drawn outside the unit's cell.
- Tier: oval base under the feet (grey, green, blue, purple, gold, purple-red) + ★ / ★★ / ★★★ for soldiers or a crown for generals (top-left); elite+ get a faint outline glow (3 px reserved inside the footprint), legend/ancient floating light particles (ancient stronger).
- Category: small icon top-right (sword, spear, horse head, bow, fan) in the category color; the big colored circle is gone. Generals without art yet are a small dark token with their name.
- Merge-ready: 3 identical own units get a soft pulsing outline.

## Map v5: one pixel-art scene
- The ground is painted at load from small procedural pixel tiles (grass with half-tone patches, packed-dirt road, stone blocks, planks, sand, water) and pixel-drawn trees, then every pixel is snapped to ONE shared palette (34 colors, `HEX` in `src/game/mapart.ts`). Props from the atlas (castle, tents, gates, braziers, dock, banners, flames) are snapped to the same palette and drawn 1:1, so the whole map has the unit sprites' pixel size. No hi-res textures, sky band or floating pines are left.
- Top edge: a pixel mountain range (pale far range, 2 rock ridges lit from the top-left with snow on the high peaks, foothills in the season grass with a few trees); no sky. Seasons: autumn grass dithered into green across the bridge and the pass (Bayer dither + noise), mixed orange/green trees, fallen leaves thinning out to the south.
- Both fields use the same flat grass cells with a 1px border (warm border = melee cells), only the season differs. The enemy road (loops, lanes, bridge approach, pass) is a darker packed-dirt road with a light 2px edge line.
- Light from the top-left: every tree, tent, gate, brazier, the castle and every unit has a pixel shadow to the bottom-right; unit tier bases are hard-edged pixel ovals.
- Decorations: an enemy camp at each spawn gate (gate, 2 tent variants, faction banners, campfire); the random props (weapon rack, cart, watchtower, fences, extra tents/torches) are gone. Water: tiled pixel water with a 2-frame shimmer. Barracks slots are woven mats.
- HUD: one chip per value (round, time, castle HP, coins A/B, enemies); kill coins merge into one "+N" per team per 0.5 s and fade fast; damage numbers merge within 0.3 s and move up instead of overlapping.
- Before / after (same moment: seed 5, tick 4500, both bots): `docs/map_v5_before.png`, `docs/map_v5.png`.
- Castle (v6): a pixel gate tower drawn in code (`drawCastle` in `src/game/mapart.ts`, Korean city-gate style: stone podium with an arched red gate, stairs on both sides, two-storey pavilion with red pillars, dancheong bands and dark tiled roofs with upturned eaves). It stops at the stairs: no city wall to the sides. Three frames by HP (intact / cracks and missing tiles / scorched + flames). Screenshots: `docs/map_castle.png`, `docs/castle_states.png`.

## Map v6: AI tiles and props (same pipeline as the approved unit sprites)
- Layout, cells, paths, bridge, pass and castle position are unchanged (visual only; sim untouched).
- Assets: `art/map6/assets.json` (prompts, on-screen sizes in px). `gen_map.py draft` (props: Animagine XL 4.0 Opt + Pixel Art XL LoRA; tiles: SDXL base + the LoRA; `sdraft` = SDXL for props Animagine keeps cropping) → pick → `gen_map.py repixel id:N` (SDXL + LoRA img2img 0.55) → `gen_map.py variant` (castle damaged / burning by img2img) → `picks.json` → `build_atlas.py` (BiRefNet cutout, plain area downscale, seamless tile blend, 256-colour palette) → `art/map/atlas6.webp` + `atlas6.json` (~155 KB). Raw renders stay local (`art/map6/raw/`, gitignored).
- Renderer (`src/game/mapart.ts`): tiles are repeated and composed in code on the layout, props are separate sprites. Calm grass (autumn = the green tile recoloured), season blend in noise clumps, placement cells at 35% contrast with a thin worn border; roads and the stone pass have a ragged pixel edge, a darker worn rim and grass tufts outside; stream → under the bridge → stone channel beside the pass → lake (2-frame shimmer); woven mats on the barracks slots; forest edge on top; farms + village bottom left, fishing village at the lake; enemy camps inside the margins. Props never overlap cells, barracks, labels, the pass or the HP / center panels (checked at placement).
- Castle: AI Korean gate (동대문 style), 3 frames by HP (>60 intact, ≥30 cracked, else burning).
- Before / after with the 5 approved soldiers and the 3 castle states: `docs/map_v6.png`.

## Units v6: 15 soldiers + 29 generals in the approved reference style
- Generation (`art/units/`, prompts and identity lines in `units.json`): FLUX.2 klein 4B multi-reference, image 1 = the approved category reference (`art/ref/approved/src`), image 2 = the user's own concept (`art/generals_src/<이름>-공격.png`, identity only; files unchanged). Soldiers draw their cloth in solid magenta. `gen_units.py edit` (klein edit of one render) fixed 장비's wavy snake blade and 여포's halberd. Picks: `picks.json`.
- Finish (`build_units.py`): BiRefNet cutout, klein's ground shadow removed, whole-sprite scale so the head is as wide as the category reference's head (manual factor `sk` for big-bearded heads), feet on row 60, body below the neck resampled to 52 rows (cavalry 50, horse ≤ 60 px wide), plain area downscale, stray pixels removed, magenta cloth → tier color by luminance (skilled green, elite blue; tier 0 = the approved grey references), irises darkened. Generals keep their colors.
- Output: `art/sprites/soldiers/<cat>_<tier>.png`, `art/sprites/generals/<id>.png` (ids as in docs/generals.md; `GENERAL_ID` in `src/game/scene.ts`). Sheets: `docs/soldiers_sheet.png`, `docs/generals_sheet.png`; in game: `docs/units_ingame.png`, `docs/units_ingame_zoom.png`.
- In game: one scale for every unit (figure ≈ 85% of the cell); a sprite whose drawing would leave the cell at the attack-pulse peak is scaled down to fit (wide horses, long weapons), centered on its drawing. Attack pulse on every `shot`: 1.0 → 1.10 in 60 ms, back in 120 ms (ease-out), bottom-center anchor, restarts instead of stacking.
- Roster (config/balance.ts) now matches docs/generals.md (29 generals). Distinct rare looks: 하후돈 eyepatch + blue, 허저 bulky bare arms + green, 위연 dark red, 전위 twin halberds + brown, 감녕 red headband + bells + feathers. 함진영 has a round iron helmet; spear_0 was redrawn without the scarf (chin visible).
- Tier glow (elite+) is stepped and soft: `GLOW_STRENGTH` in scene.ts (elite 0.2, rare/legend 0.35, ancient 0.55); normal / skilled have only the ground ring. Generals show their name at the bottom of the cell in the tier color (toggle "장수 이름 표시", saved in localStorage) and a hover tooltip with tier, category and the skill line (`src/game/generalInfo.ts`, generated from docs/generals.md).

## VFX v1 (skills and attacks)
- Effect sprites (`art/vfx/`): `gen_vfx.py` (SDXL base + Pixel Art XL LoRA, black background, prompts in `fx.json`) → `picks.json` → `build_vfx.py`: background keyed by its difference from the border color (black, white or grey backgrounds), the color kept for additive blending, line effects rotated to point right, plain area downscale → `art/vfx/atlas.webp` (41 frames, ~300 KB). No outside textures (Kenney not used). Sheet: `docs/vfx_sheet.png`.
- Code: `src/game/vfx.ts` (pooled additive sprites, max 160, plus up to 700 pixel particles, oldest dropped; `burst` = white core flash → colored glow → thin ring → sparks; `chain` = bursts sweeping along points; projectiles with a short trail), `src/game/skillfx.ts` (sim event → effect: soldier attacks by category and tier, one signature effect per general, ambient fires / petals / wind / book). Enemies flash white for ~1-2 frames on a hit and show their status (ice = stunned/frozen, violet eye = 사마의 mark, orange = burning, white X = armor broken).
- "효과 줄이기" button (localStorage): half particles, no screen shake, no flash. Effects are client-only; no network messages.
- Timing (this PC: 12 threads, RTX 4060 laptop, hidden browser pane, frames stepped by hand): 76 units on both teams, up to 53 enemies and ~590 effects/particles, sim at x3 or more: frame 6.6 ms average, 8 ms p95 (one 85 ms spike at the start).
- Demo: `docs/skills_ancient_legend.gif` (13 ancient + legend skills, made in `?sandbox=1`).

## Bow projectiles (visual only)
- Every bow-category basic attack flies: a 16 x 5 arrow (궁병 and the bow generals) or a 12 x 4 crossbow bolt (연노병, 선등사; faster, flatter). The AI renders of such small projectiles turned to mush when downscaled, so these two are hand-placed pixels (`art/vfx/handpixel.py`), the one allowed exception to the no-code-drawn-art rule. Preview 1x / 8x: `docs/projectiles.png`.
- Flight: slight arc, 0.15-0.25 s, rotated along the path, short glow trail (higher tiers brighter; shorter with 효과 줄이기), pooled, max 90 in the air. The hit flash, damage numbers, kills and procs of that attack wait until it lands (at the target's position when it was shot). Skill arrows only when the skill fires: 주유 fire arrows, 손책 / 황충 crit arrows, 하후연 blue streak (every 3rd shot), 태사자 split arrows.
- Timing (70 units incl. 19 하후연, x3): 6.1 ms average, 8.2 ms p95 per frame (효과 줄이기: 5.5 / 7.3). Clip: `docs/bow_projectiles.gif`.
- VFX fixes: 장료 / 허저 sprites keep only the main glow (background specks removed), flash sprites centered on the glow's weighted center.

## Enemies v1 (visual only)
- 5 factions (황건적, 동탁군, 원소군, 남만, 오환; the wave's faction cycles by round) × 5 categories × 2 kinds (s = normal / rare soldier, a = armored elite / legend) + 6 bosses (one enemy general per boss round: 10 장각, 20 화웅, 30 동탁, 40 원소, 50 맹획 on an elephant, 60 추악 (final boss, dark warlord) on a war chariot).
- Made like the units: FLUX.2 klein with the approved category reference as style image (`art/enemies/gen_enemies.py`, prompts there; `gen_all.sh` restarts ComfyUI when klein aborts), BiRefNet cutout, height fit (48 px canvas, figure 40 / mounted 38; bosses 96 px), picks in `picks.json`, `build_enemies.py` → `art/enemies_atlas.webp` (56 frames, ~100 KB). Sheet: `docs/enemies_sheet.png`; in game: `docs/enemies_ingame.png`.
- In game (`drawEnemy` in scene.ts): a bit smaller than our units (scale by tier: normal 0.78 … legend 0.94; bosses ~1.9x a normal enemy), red enemy base ring (rare orange, elite purple, legend gold + pulsing ring, boss crimson), 2-frame walk bob, facing the direction of travel, white hit flash, ice / fire tints, HP bar with a category color tick; boss: wide HP bar with its name above.
- Bosses: 2 per boss round (one from each spawn gate), speed 1.3 tiles/s vs 2.0 for normal enemies (already slower; no balance note needed).
- 2026-10-27: 남만 (red/teal feathers, hides, bone and bead ornaments, dark skin) and 오환 (grey-white furs, round fur hats) redrawn to differ at 1x; 원소 (40R) is a grand gold-and-crimson general with a big banner; 맹획 (50R) rides a clear war elephant; the 60R final boss is 추악, a dark horned warlord with glowing red eyes in a black spiked war chariot (drawn 1.2x, 맹획 1.12x).
- Dense waves (feel): enemies spread a little across the road width (visual only, stable per enemy), small grey death poof per kill, coin pops merged per team every 0.5 s (0-coin kills show none), and a 70 ms hit-stop with a faint white flash when 5+ enemies die in one tick (off with 효과 줄이기). Enemy sprites are pooled. Timing: both boards full (70 units) with x5 waves at x3: 5.4 ms average, 7.0 p95, 8.5 p99; 140 enemies on screen: 0.7 ms average.
