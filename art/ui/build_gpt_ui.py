# The user's GPT UI art -> light WebP copies for the game, kept as drawn (scaled only):
#   art/ref/gpt-ui/  (title_bg, logo, icon_*)  -> src/assets/ui/gpt/   background 1920 px wide, logo 1200 px, icons 160 px
#   art/ref/gpt-ui2/ (the HUD kit: frames, buttons, icon_*) -> src/assets/ui/gpt2/   frames / buttons at full size
#                    (9-slice: no resampling of the corners), icons 96 px
# The game uses these copies, or the raw PNGs when a copy is missing (src/game/uiart.ts, src/game/hudkit.ts).
#   python art/ui/build_gpt_ui.py
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SETS = [
    (ROOT / 'art' / 'ref' / 'gpt-ui', ROOT / 'src' / 'assets' / 'ui' / 'gpt', {'title_bg': 1920, 'logo': 1200}, 160),
    (ROOT / 'art' / 'ref' / 'gpt-ui2', ROOT / 'src' / 'assets' / 'ui' / 'gpt2', {}, 96),
]
jobs = []
for src, out, sizes, icon in SETS:
    if not src.exists():
        continue
    out.mkdir(parents=True, exist_ok=True)
    for p in sorted(src.glob('*.png')):
        w = sizes.get(p.stem, icon if p.stem.startswith('icon_') else (100000 if src.name == 'gpt-ui2' else None))
        if w is not None:
            jobs.append((p, out, w))
for p, OUT, w in jobs:
    im = Image.open(p)
    if im.width > w:
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    out = OUT / f'{p.stem}.webp'
    lossless = OUT.name == 'gpt2' and not p.stem.startswith('icon_')  # (frame edges stay exact for the 9-slice)
    im.save(out, 'WEBP', quality=88 if p.stem == 'title_bg' else 92, method=6, lossless=lossless)
    print(f'{out.name}: {im.size}, {out.stat().st_size // 1024} KB')
