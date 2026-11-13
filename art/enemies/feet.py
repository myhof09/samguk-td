"""Each enemy frame's empty rows under the feet (the sprite's visible bottom), so the game stands every enemy with its
feet exactly on its road point (src/game/scene.ts drawEnemy). Both atlases (art/enemies_atlas, art/enemies_yokai).
    python art/enemies/feet.py   -> art/enemies_feet.json {frame: rows} (frame pixels; only frames with any)
Run again after an atlas changes.
"""
import json, os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out = {}
for name in ("enemies_atlas", "enemies_yokai"):
    js = json.load(open(os.path.join(ROOT, "art", f"{name}.json")))["frames"]
    a = np.asarray(Image.open(os.path.join(ROOT, "art", f"{name}.webp")).convert("RGBA"))[:, :, 3]
    for k, v in js.items():
        f = v["frame"]
        rows = np.where((a[f["y"]:f["y"] + f["h"], f["x"]:f["x"] + f["w"]] > 40).any(axis=1))[0]
        pad = int(f["h"] - 1 - rows[-1]) if len(rows) else 0
        if pad:
            out[k] = pad
json.dump(out, open(os.path.join(ROOT, "art", "enemies_feet.json"), "w"), indent=0, sort_keys=True)
print(len(out), "frames with empty rows under the feet; max", max(out.values()))
