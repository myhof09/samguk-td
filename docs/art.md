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
