"""HUD textures (wood frame, hanji paper) with the map v6 tile pipeline: SDXL base + pixel LoRA, batch 4.
    python gen_ui.py <id> ...     -> raw/<id>_draft_NNNNN_.png      (build: build_ui.py)
"""
import os, sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "map6"))
import gen_map as G  # noqa: E402

G.RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw")
UI = {
    "wood": ("dark brown wooden planks, horizontal boards, visible wood grain, old lacquered wood", "nails, metal, grass, stone"),
    "hanji": ("korean hanji mulberry paper, warm cream paper with soft visible fibers, subtle texture, very low contrast", "text, writing, folds, stains, wood"),
}
PROPS = {  # sprites: SDXL + pixel LoRA txt2img (map v6 "sdraft"), cut out in build_ui.py
    "lantern": "chinese red paper lantern, round, glowing warm orange light inside, gold top cap and gold tassel, hanging from a short cord, single object",
}
for uid in sys.argv[1:]:
    if uid in PROPS:
        G.run(G.wf("sd_xl_base_1.0.safetensors", G.PX_POS.format(tags=PROPS[uid]) + ", isolated, whole object in frame", G.PX_NEG + ", cropped, person",
                   f"ui/{uid}_draft", 4, "dpmpp_2m", "karras", 6.0, 30), uid)
        continue
    p, n = UI[uid]
    G.run(G.wf("sd_xl_base_1.0.safetensors", G.TILE_POS.replace("game ground tile", "game texture").format(prompt=p), G.TILE_NEG + ", " + n,
               f"ui/{uid}_draft", 4, "dpmpp_2m", "karras", 6.0, 25), uid)
