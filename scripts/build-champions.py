"""일기토 champions: the 100 sprites (50 x base / strike, Codex image generation through _tools/codex-image sheet,
D:/ai-game/_art_tests/codex-image/duel_champions/final, one shared canvas, feet bottom-centre) scaled to the bosses'
192 px frame height and packed into one atlas (art/champions/champions.webp + .json, Phaser JSON hash; frames
<id>_base / <id>_strike). Loaded only when a duel opens (src/game/scene.ts).
    py -3.13 scripts/build-champions.py [source_dir]
"""
import json, os, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else "D:/ai-game/_art_tests/codex-image/duel_champions"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "art", "champions")
H = 192
man = json.load(open(os.path.join(SRC, "manifest.json"), encoding="utf-8"))
keys = [(cid, kind) for cid in sorted(man) for kind in ("base", "strike") if kind in man[cid]]
first = Image.open(os.path.join(SRC, man[keys[0][0]][keys[0][1]]))
W = round(first.width * H / first.height)
cols = 10
rows = (len(keys) + cols - 1) // cols
sheet = Image.new("RGBA", (cols * W, rows * H), (0, 0, 0, 0))
frames = {}
for i, (cid, kind) in enumerate(keys):
    im = Image.open(os.path.join(SRC, man[cid][kind])).convert("RGBA").resize((W, H), Image.LANCZOS)
    x, y = (i % cols) * W, (i // cols) * H
    sheet.paste(im, (x, y))
    frames[f"{cid}_{kind}"] = {"frame": {"x": x, "y": y, "w": W, "h": H}, "rotated": False, "trimmed": False, "spriteSourceSize": {"x": 0, "y": 0, "w": W, "h": H}, "sourceSize": {"w": W, "h": H}}
os.makedirs(OUT, exist_ok=True)
sheet.save(os.path.join(OUT, "champions.webp"), quality=88, method=6)
json.dump({"frames": frames, "meta": {"image": "champions.webp", "size": {"w": sheet.width, "h": sheet.height}, "scale": "1"}}, open(os.path.join(OUT, "champions.json"), "w"), indent=0)
print(len(frames), "frames", sheet.size, os.path.getsize(os.path.join(OUT, "champions.webp")) // 1024, "KB")
