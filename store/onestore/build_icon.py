# ONE store app icon (512x512 PNG) from the user's GPT title art (art/ref/gpt-ui: title_bg + logo; see docs/credits.md),
# scaled and placed only, nothing redrawn.
#   <python with Pillow> store/onestore/build_icon.py   (e.g. the ComfyUI python_embeded)
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent
S = 512

bg = Image.open(ROOT / 'art' / 'ref' / 'gpt-ui' / 'title_bg.png').convert('RGB')
# the sunset over the far castle (right of center), square
side = bg.height
left = min(bg.width - side, int(bg.width * 0.42))
bg = bg.crop((left, 0, left + side, side)).resize((S, S), Image.LANCZOS)
# darker toward the bottom so the logo reads
shade = Image.new('L', (S, S))
d = ImageDraw.Draw(shade)
for y in range(S):
    d.line([(0, y), (S, y)], fill=int(40 + 150 * (y / S) ** 1.4))
bg = Image.composite(Image.new('RGB', (S, S), (12, 8, 6)), bg, shade)

logo = Image.open(ROOT / 'art' / 'ref' / 'gpt-ui' / 'logo.png').convert('RGBA')
logo = logo.crop(logo.getbbox())
w = int(S * 0.94)
logo = logo.resize((w, int(logo.height * w / logo.width)), Image.LANCZOS)
glow = Image.new('RGBA', (S, S))
pos = ((S - logo.width) // 2, S - logo.height - int(S * 0.08))
glow.paste((0, 0, 0, 200), pos, logo.split()[3])
glow = glow.filter(ImageFilter.GaussianBlur(10))
icon = bg.convert('RGBA')
icon.alpha_composite(glow)
icon.alpha_composite(logo, pos)
icon.convert('RGB').save(OUT / 'icon_512.png')
icon.convert('RGB').resize((192, 192), Image.LANCZOS).save(OUT / 'icon_192.png')
print('icon', OUT / 'icon_512.png')
