# The user's GPT title / menu art (art/ref/gpt-ui/: title_bg.png, logo.png, icon_*.png) -> light WebP copies for the
# game (src/assets/ui/gpt/): the background 1920 px wide, the logo 1200 px, the icons 160 px. Kept as drawn (scaled only).
# The game uses these copies, or the raw PNGs when a copy is missing (src/game/title.ts, src/game/ui.ts).
#   python art/ui/build_gpt_ui.py
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'art' / 'ref' / 'gpt-ui'
OUT = ROOT / 'src' / 'assets' / 'ui' / 'gpt'
OUT.mkdir(parents=True, exist_ok=True)

SIZES = {'title_bg': 1920, 'logo': 1200}
for p in sorted(SRC.glob('*.png')):
    im = Image.open(p)
    w = SIZES.get(p.stem, 160 if p.stem.startswith('icon_') else None)
    if w is None:
        continue
    if im.width > w:
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    out = OUT / f'{p.stem}.webp'
    im.save(out, 'WEBP', quality=88 if p.stem == 'title_bg' else 92, method=6)
    print(f'{out.name}: {im.size}, {out.stat().st_size // 1024} KB')
