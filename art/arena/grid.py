"""Contact sheet of raw renders: python grid.py <out.png> <glob> ..."""
import glob, os, sys
from PIL import Image, ImageDraw
files = [f for g in sys.argv[2:] for f in sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "raw", g))) if not f.endswith("_mask.png")]
s = 256
cols = 4
im = Image.new("RGB", (cols * s, ((len(files) + cols - 1) // cols) * (s + 14)), (40, 40, 40))
d = ImageDraw.Draw(im)
for i, f in enumerate(files):
    x, y = (i % cols) * s, (i // cols) * (s + 14)
    im.paste(Image.open(f).convert("RGB").resize((s, s)), (x, y + 14))
    d.text((x + 3, y + 1), os.path.basename(f), fill=(255, 255, 255))
im.save(sys.argv[1])
