# 무기 각성: the user's GPT weapon art, one file per general: art/ref/gpt-weapons/<장수명>.png (e.g. 관우.png; 1024 x 1024,
# transparent, the weapon drawn diagonally; from the user's repo myhof09/lc-madlife results/ or from the user directly)
# -> src/assets/weapons/<id>.png (128 px, transparent, the weapon trimmed to its pixels and centered) and
# src/assets/weapons/large/<id>.webp (512 px, for the big awakening moment; fetched only when it plays). The art is kept
# as it is (no redraw). A general without a file keeps the placeholder drawn in code (src/game/weaponArt.ts), which
# also builds the badge (bold outline, gold frame) from whichever icon it has.
#   python art/weapons/cut_weapons.py
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'art' / 'ref' / 'gpt-weapons'
OUT = ROOT / 'src' / 'assets' / 'weapons'
LARGE = OUT / 'large'
SIZE = 128
PAD = 4

# general name -> id (config/balance.ts GENERALS), every general that has a weapon (config/weapons.ts)
names = dict(re.findall(r"\{ id: '(\w+)', name: '([^']+)'", (ROOT / 'config' / 'balance.ts').read_text(encoding='utf-8')))
ids = re.findall(r"\{ id: '(\w+)'", (ROOT / 'config' / 'weapons.ts').read_text(encoding='utf-8'))


def background_to_alpha(im: Image.Image) -> Image.Image:
    """A file without transparency: the corner color (and near it) becomes transparent."""
    im = im.convert('RGBA')
    if im.getextrema()[3][0] < 250:
        return im  # already transparent
    px = im.load()
    bg = px[2, 2]
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if abs(r - bg[0]) + abs(g - bg[1]) + abs(b - bg[2]) < 40:
                px[x, y] = (r, g, b, 0)
    return im


OUT.mkdir(parents=True, exist_ok=True)
done, missing = [], []
for gid in ids:
    name = names[gid]
    path = SRC / f'{name}.png'
    if not path.exists():
        missing.append(name)
        continue
    art = background_to_alpha(Image.open(path))
    box = art.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        print(f'{path.name}: empty')
        continue
    art = art.crop(box)
    big = art.copy()
    big.thumbnail((512, 512), Image.LANCZOS)
    LARGE.mkdir(parents=True, exist_ok=True)
    big.save(LARGE / f'{gid}.webp', 'WEBP', quality=88, method=6)
    k = (SIZE - 2 * PAD) / max(art.size)
    art = art.resize((max(1, round(art.width * k)), max(1, round(art.height * k))), Image.LANCZOS)
    out = Image.new('RGBA', (SIZE, SIZE))
    out.paste(art, ((SIZE - art.width) // 2, (SIZE - art.height) // 2), art)
    out.save(OUT / f'{gid}.png')
    done.append(name)
print(f'{len(done)} weapon icons -> {OUT}')
if missing:
    print(f'{len(missing)} without a file (placeholder stays): {", ".join(missing)}')
