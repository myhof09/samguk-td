# 무기 각성: cut the user's GPT weapon sheets (art/ref/gpt-weapons/w1.png .. w6.png, 1536 x 1024, a 5 x 2 grid, slots
# in the order of docs/weapon-prompts.md = the order of config/weapons.ts) into src/assets/weapons/<id>.png (128 px,
# transparent, the weapon trimmed to its pixels and centered). The art is kept as it is (no redraw). Sheets that do not
# exist yet are skipped: the game draws a placeholder for those weapons (src/game/weaponArt.ts).
#   python art/weapons/cut_weapons.py
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SHEETS = ROOT / 'art' / 'ref' / 'gpt-weapons'
OUT = ROOT / 'src' / 'assets' / 'weapons'
SIZE = 128
PAD = 6

ids = re.findall(r"\{ id: '(\w+)'", (ROOT / 'config' / 'weapons.ts').read_text(encoding='utf-8'))


def background_to_alpha(im: Image.Image) -> Image.Image:
    """A sheet without transparency: the corner color (and near it) becomes transparent."""
    im = im.convert('RGBA')
    if im.getextrema()[3][0] < 250:
        return im  # already has transparency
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
done = 0
for n in range(1, (len(ids) + 9) // 10 + 1):
    path = SHEETS / f'w{n}.png'
    if not path.exists():
        print(f'{path.name}: not there yet (placeholders stay)')
        continue
    sheet = background_to_alpha(Image.open(path))
    W, H = sheet.size
    cw, ch = W / 5, H / 2
    for slot in range(10):
        i = (n - 1) * 10 + slot
        if i >= len(ids):
            break
        cell = sheet.crop((round(slot % 5 * cw), round(slot // 5 * ch), round((slot % 5 + 1) * cw), round((slot // 5 + 1) * ch)))
        box = cell.getchannel('A').point(lambda a: 255 if a > 24 else 0).getbbox()
        if not box:
            print(f'{path.name} slot {slot + 1} ({ids[i]}): empty')
            continue
        art = cell.crop(box)
        k = (SIZE - 2 * PAD) / max(art.size)
        art = art.resize((max(1, round(art.width * k)), max(1, round(art.height * k))), Image.LANCZOS)
        out = Image.new('RGBA', (SIZE, SIZE))
        out.paste(art, ((SIZE - art.width) // 2, (SIZE - art.height) // 2), art)
        out.save(OUT / f'{ids[i]}.png')
        done += 1
print(f'{done} weapon icons in {OUT}')
