"""Cut one picked cell (picks.json) into <id>_128 / _256.webp with cut_icons.py's own steps, added to index.json
(cut_icons.py re-cuts every BLOCKS icon; this is for a block added later).
  py -3.13 art/ui/aug/icons/cut_one.py lubu [--sheets D:/ai-game/_art_tests/aug_icons/sheets]   (ComfyUI on :8188)"""
import argparse, json, sys
from pathlib import Path
import numpy as np
from PIL import Image
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from cut_icons import SIZES, birefnet, cut, place

ap = argparse.ArgumentParser()
ap.add_argument("id")
ap.add_argument("--sheets", default="D:/ai-game/_art_tests/aug_icons/sheets")
a = ap.parse_args()
stem, r, c = json.loads((HERE / "picks.json").read_text(encoding="utf-8"))[a.id]
p = Path(a.sheets) / f"{stem}.png"
al = cut(np.asarray(Image.open(p).convert("RGB")), birefnet(p), stem, r, c)
idx = json.loads((HERE / "index.json").read_text(encoding="utf-8"))
idx[a.id] = {}
for s in SIZES:
    f = HERE / f"{a.id}_{s}.webp"
    place(al, s).save(f, "WEBP", quality=90, alpha_quality=90, method=6)
    idx[a.id][str(s)] = f.name
    print(f.name, f.stat().st_size, "bytes")
(HERE / "index.json").write_text(json.dumps(idx, indent=1), encoding="utf-8")
