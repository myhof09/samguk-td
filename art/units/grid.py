"""Contact sheet of raw renders: python grid.py <pattern> ... -> grid.png (each 256 px, labelled)."""
import glob, os, sys
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
files = [f for p in sys.argv[1:] for f in sorted(glob.glob(os.path.join(HERE, "raw", p))) if not f.endswith("_mask.png")]
S, cols = 256, 4
rows = (len(files) + cols - 1) // cols
g = Image.new("RGB", (cols * S, rows * (S + 14)), (40, 40, 40))
d = ImageDraw.Draw(g)
for i, f in enumerate(files):
    x, y = i % cols * S, i // cols * (S + 14)
    g.paste(Image.open(f).convert("RGB").resize((S, S), Image.LANCZOS), (x, y + 14))
    d.text((x + 2, y + 1), os.path.basename(f)[:-5], fill=(255, 255, 0))
g.save(os.path.join(HERE, "grid.png"))
print(len(files))
