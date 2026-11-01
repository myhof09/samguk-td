# ONE store feature graphic (1024x578 JPG) from the user's GPT title art
# (art/ref/gpt-ui: title_bg + logo; see docs/credits.md), scaled, cropped and
# shaded only, nothing redrawn.
#   <python with Pillow> store/onestore/build_feature.py   (e.g. the ComfyUI python_embeded)
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / 'feature_1024x578.jpg'
W, H = 1024, 578

# Background: the sunset battlefield, cropped to the feature graphic's aspect.
bg = Image.open(ROOT / 'art' / 'ref' / 'gpt-ui' / 'title_bg.png').convert('RGB')
ar = W / H
if bg.width / bg.height > ar:
    nw = int(bg.height * ar)
    left = (bg.width - nw) // 2
    bg = bg.crop((left, 0, left + nw, bg.height))
else:
    nh = int(bg.width / ar)
    top = (bg.height - nh) // 2
    bg = bg.crop((0, top, bg.width, top + nh))
bg = bg.resize((W, H), Image.Resampling.LANCZOS)

# Darken toward the bottom and add a vignette so the gold logo reads.
shade = Image.new('L', (W, H))
d = ImageDraw.Draw(shade)
for y in range(H):
    d.line([(0, y), (W, y)], fill=int(70 + 80 * (y / H)))
bg = Image.composite(Image.new('RGB', (W, H), (8, 5, 4)), bg, shade)
vignette = Image.new('L', (W, H), 0)
dv = ImageDraw.Draw(vignette)
dv.ellipse((-W * 0.25, -H * 0.35, W * 1.25, H * 1.35), fill=255)
vignette = vignette.filter(ImageFilter.GaussianBlur(120))
bg = Image.composite(bg, Image.new('RGB', (W, H), (0, 0, 0)), vignette)
canvas = bg.convert('RGBA')

# Logo: crop its transparent margin, keep a small safe margin, add a warm glow.
logo = Image.open(ROOT / 'art' / 'ref' / 'gpt-ui' / 'logo.png').convert('RGBA')
logo = logo.crop(logo.getbbox())
lw = int(W * 0.94)
lh = int(logo.height * lw / logo.width)
logo = logo.resize((lw, lh), Image.Resampling.LANCZOS)
lx, ly = (W - lw) // 2, (H - lh) // 2

alpha = logo.getchannel('A').point(lambda x: int(x * 0.55))
glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
glow.paste((255, 170, 70, 255), (lx, ly), alpha)
glow = glow.filter(ImageFilter.GaussianBlur(18))
canvas = Image.alpha_composite(canvas, glow)
canvas.paste(logo, (lx, ly), logo)

canvas.convert('RGB').save(OUT, quality=92, optimize=True, progressive=True)
print(f'{OUT} {W}x{H} {OUT.stat().st_size / 1024:.0f} KB')
