"""HUD textures from the picked drafts: area downscale + seamless offset blend (map v6 build_atlas.tile)
-> wood.webp, hanji.webp (CSS backgrounds in src/style.css); props (BiRefNet cutout, area downscale, map v6
build_atlas.prop; ComfyUI must run): lantern.webp (lobby seats; unlit = the same sprite dimmed in CSS)."""
import os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "map6"))
import build_atlas as B  # noqa: E402

B.RAW = os.path.join(HERE, "raw")
PICKS = {"wood": ("wood_draft_00001_.png", 96, 1.0), "hanji": ("hanji_draft_00004_.png", 128, 1.0)}
for name, (file, size, _) in PICKS.items():
    a = B.tile(file, size)[..., :3].astype(np.float32)
    if name == "hanji":  # a little warmer and lighter (paper, not stone)
        a = a * np.array([1.06, 1.02, 0.92]) + 8
    Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(os.path.join(HERE, f"{name}.webp"), lossless=True)
    print(name, size)

PROP_PICKS = {"lantern": ("lantern_draft_00006_.png", 72)}
for name, (file, h) in PROP_PICKS.items():
    B.A[name] = {"target_h": h}
    a = B.prop(name, file, {"erode": 2})
    Image.fromarray(a, "RGBA").save(os.path.join(HERE, f"{name}.webp"), lossless=True)
    print(name, a.shape)
