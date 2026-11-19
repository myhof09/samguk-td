# 신화 art -> the game: the Codex cells (art/mythic/out/cells/<id>_portrait|sprite.png, on the key green) keyed with a
# soft alpha and the green unmixed from the glows (관우's jade-green aura kept: alpha only), then
#   field sprite: 192x192 like art/sprites/generals/<id>.png, its figure (aura included) MYTH_H x the general's own
#                 figure height, the feet on the same line and centred on it -> art/sprites/mythic/<id>.png
#   portrait:     the top square of the figure, 144x144 like src/assets/portraits -> src/assets/portraits/mythic/<id>.webp
#   py -3.13 art/mythic/build_mythic.py
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
CELLS = ROOT / 'art/mythic/out/cells'
IDS = ['caocao', 'guanyu', 'lubu', 'xiangyu', 'zhouyu', 'zhugeliang', 'yisunsin', 'nobunaga', 'kenshin', 'dengai', 'lukang', 'gwanggaeto']
KEEP_GREEN = {'guanyu'}  # (green on purpose)
MYTH_H = 1.3  # the mythic figure with its aura vs the general's own figure


def key(img: Image.Image, keep_green: bool) -> Image.Image:
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    edge = np.concatenate([a[:4].reshape(-1, 3), a[-4:].reshape(-1, 3), a[:, :4].reshape(-1, 3), a[:, -4:].reshape(-1, 3)])
    bg = np.median(edge, axis=0)
    if keep_green:
        d = np.sqrt(((a - bg) ** 2).sum(-1))
        al = np.clip((d - 40) / 90, 0, 1)
        rgb = a
    else:
        dom = a[..., 1] - np.maximum(a[..., 0], a[..., 2])  # green over the other two
        full = bg[1] - max(bg[0], bg[2])
        al = 1 - np.clip(dom / full, 0, 1)
        al = np.clip((al - 0.06) / 0.94, 0, 1)
        safe = np.maximum(al, 1e-3)[..., None]
        rgb = np.clip((a - (1 - al[..., None]) * bg) / safe, 0, 255)
        # what green is left in the glows: down to the larger of red / blue (despill)
        g = rgb[..., 1]
        cap = np.maximum(rgb[..., 0], rgb[..., 2])
        rgb[..., 1] = np.where(g > cap, cap + (g - cap) * 0.25, g)
    # the figure and what touches it (stray specks out)
    m = al > 0.08
    lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=3))
    if n > 1:
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * 0.02])
        al = al * keep
    out = np.dstack([rgb, al * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def sprite(id_: str):
    own = Image.open(ROOT / 'art/sprites/generals' / f'{id_}.png').convert('RGBA')
    ox0, oy0, ox1, oy1 = own.getbbox()
    im = key(Image.open(CELLS / f'{id_}_sprite.png'), id_ in KEEP_GREEN)
    im = im.crop(im.getbbox())
    h = (oy1 - oy0) * MYTH_H
    k = min(h / im.height, 188 / im.width, (oy1 - 2) / im.height)
    im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    c = Image.new('RGBA', (192, 192), (0, 0, 0, 0))
    cx = (ox0 + ox1) / 2
    x = int(round(min(192 - im.width, max(0, cx - im.width / 2))))
    c.alpha_composite(im, (x, oy1 - im.height))
    out = ROOT / 'art/sprites/mythic'
    out.mkdir(parents=True, exist_ok=True)
    c.save(out / f'{id_}.png', optimize=True)


def portrait(id_: str):
    im = key(Image.open(CELLS / f'{id_}_portrait.png'), id_ in KEEP_GREEN)
    x0, y0, x1, y1 = im.getbbox()
    side = max(x1 - x0, 1)
    top = y0
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.alpha_composite(im.crop((x0, top, x1, min(im.height, top + side))), (0, 0))
    sq = sq.resize((144, 144), Image.LANCZOS)
    out = ROOT / 'src/assets/portraits/mythic'
    out.mkdir(parents=True, exist_ok=True)
    sq.save(out / f'{id_}.webp', quality=90, method=6)


for i in IDS:
    sprite(i)
    portrait(i)
print('ok', len(IDS))
