"""風林火山 glyphs for 다케다 신겐's signature effect (art/fx-accents/glyph_<n>.png, used by scripts/fx-recipes.ts):
Noto Sans KR Black (OFL, docs/credits.md) at 28 px on a 40 px canvas, hard alpha (pixel art), a 1 px dark outline.
    python scripts/fx-glyphs.py   (ComfyUI's python_embeded: Pillow, numpy)
"""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np

font = ImageFont.truetype('art/fonts/src/_NotoSansKR-Black.ttf', 28)
COLORS = [(150, 230, 220), (130, 210, 110), (255, 140, 60), (220, 190, 140)]  # 風 wind, 林 forest, 火 fire, 山 mountain
for i, ch in enumerate('風林火山'):
    W = 40
    m = Image.new('L', (W, W), 0)
    d = ImageDraw.Draw(m)
    bb = d.textbbox((0, 0), ch, font=font)
    d.text(((W - (bb[2] - bb[0])) / 2 - bb[0], (W - (bb[3] - bb[1])) / 2 - bb[1]), ch, font=font, fill=255)
    a = np.array(m) > 110
    edge = np.array(Image.fromarray((a * 255).astype('uint8')).filter(ImageFilter.MaxFilter(3))) > 0
    out = np.zeros((W, W, 4), np.uint8)
    out[edge & ~a] = (20, 14, 10, 255)
    out[a] = (*COLORS[i], 255)
    Image.fromarray(out).save(f'art/fx-accents/glyph_{i}.png', optimize=True)
print('glyphs ok')
