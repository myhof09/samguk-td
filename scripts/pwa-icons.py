"""Global edition PWA / Microsoft Store icons from the game icon (public-global/icon-512.png) -> public-global/icons/.
  any: 48 72 96 128 144 192 256 384 512; maskable: 192 512 (the icon at 80 % on a blurred copy of itself: the logo stays
  inside the mask's safe circle); Microsoft Store tiles: Square44x44, StoreLogo 50x50, SmallTile 71x71, Square150x150,
  LargeTile 310x310, Wide310x150, SplashScreen 620x300 (the icon centred on its blurred self).
    py -3.13 scripts/pwa-icons.py
"""
import os
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = Image.open(os.path.join(ROOT, 'public-global', 'icon-512.png')).convert('RGB')
OUT = os.path.join(ROOT, 'public-global', 'icons')
os.makedirs(OUT, exist_ok=True)


def blurred(w, h):
    s = max(w, h) * 1.15
    bg = SRC.resize((round(s), round(s)), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(max(w, h) / 18))
    bg = bg.crop((round((s - w) / 2), round((s - h) / 2), round((s - w) / 2) + w, round((s - h) / 2) + h))
    return Image.blend(bg, Image.new('RGB', (w, h), (20, 16, 12)), 0.35)


def centred(w, h, k):
    im = blurred(w, h)
    n = round(min(w, h) * k)
    im.paste(SRC.resize((n, n), Image.Resampling.LANCZOS), ((w - n) // 2, (h - n) // 2))
    return im


def save(im, name):
    im.save(os.path.join(OUT, name), optimize=True)


for n in (48, 72, 96, 128, 144, 192, 256, 384, 512):
    save(SRC.resize((n, n), Image.Resampling.LANCZOS), f'icon-{n}.png')
for n in (192, 512):
    save(centred(n, n, 0.8), f'maskable-{n}.png')
for name, (w, h) in {'Square44x44Logo': (44, 44), 'StoreLogo': (50, 50), 'SmallTile': (71, 71), 'Square150x150Logo': (150, 150), 'LargeTile': (310, 310)}.items():
    save(SRC.resize((w, h), Image.Resampling.LANCZOS), f'{name}.png')
save(centred(310, 150, 0.92), 'Wide310x150Logo.png')
save(centred(620, 300, 0.92), 'SplashScreen.png')
print('icons ->', OUT, len(os.listdir(OUT)))
