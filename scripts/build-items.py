"""일기토 item icons: the 50 (40 horses + 10 horse gear; Codex image generation through _tools/codex-image/codex_batch.py
sheet, D:/ai-game/_art_tests/codex-image/duel_items/final, one shared canvas, centred) scaled to 96 px tall and packed
into one atlas (art/items/items.webp + .json: frame -> x / y / w / h). src/game/items-ui.ts shows them as CSS sprites.
    py -3.13 scripts/build-items.py [source_dir]
"""
import json, os, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else "D:/ai-game/_art_tests/codex-image/duel_items"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "art", "items")
H = 96
man = json.load(open(os.path.join(SRC, "manifest.json"), encoding="utf-8"))
ids = sorted(man)
first = Image.open(os.path.join(SRC, man[ids[0]]))
W = round(first.width * H / first.height)
cols = 10
rows = (len(ids) + cols - 1) // cols
sheet = Image.new("RGBA", (cols * W, rows * H), (0, 0, 0, 0))
frames = {}
for i, k in enumerate(ids):
    im = Image.open(os.path.join(SRC, man[k])).convert("RGBA").resize((W, H), Image.LANCZOS)
    x, y = (i % cols) * W, (i // cols) * H
    sheet.paste(im, (x, y))
    frames[k] = {"x": x, "y": y, "w": W, "h": H}
os.makedirs(OUT, exist_ok=True)
sheet.save(os.path.join(OUT, "items.webp"), quality=90, method=6)
json.dump({"size": {"w": sheet.width, "h": sheet.height}, "frames": frames}, open(os.path.join(OUT, "items.json"), "w"), indent=0)
print(len(frames), "icons", sheet.size, os.path.getsize(os.path.join(OUT, "items.webp")) // 1024, "KB")
