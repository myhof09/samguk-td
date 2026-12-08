"""증강 개인 Western archers: pixel characters from the GPT sheets (sheets/west_pix*.png: five aiming chibi archers on flat
#00FF00, Codex image tool; style input = our own pixel characters art/generals_src, costume input = our own west
illustrations) -> west/src/<id>.png (the transparent source, as art/generals_src) and west/sprites/<id>.png with the in-field sprite rules of art/units/build_gpt_sprites.py (character height CH, canvas BASE,
feet FEET rows from the bottom, body centered; Lanczos, crisp alpha) -> west/sprites_check.png. Nothing in the game.
    py -3.13 build_west_sprites.py
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'art', 'units'))
from build_gpt_sprites import sprite  # noqa: E402

SHEETS = {'west_pix1': ['robinhood', 'tell', 'odysseus', 'teucer', 'paris'],
          'west_pix2': ['philoctetes', 'atalanta', 'penthesilea', 'arash', 'egil']}

KO = {'huangzhong': '황충', 'sunshangxiang': '손상향', 'nobunaga': '오다 노부나가', 'robinhood': '로빈 후드', 'tell': '빌헬름 텔',
      'odysseus': '오디세우스', 'teucer': '테우크로스', 'paris': '파리스', 'philoctetes': '필록테테스', 'atalanta': '아탈란테',
      'penthesilea': '펜테실레이아', 'arash': '아라시', 'egil': '에길'}


def key_green(im):
    """#00FF00 out: a pixel is background when green clearly dominates; edge pixels lose their green spill."""
    a = np.asarray(im.convert('RGB')).astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    dom = g - np.maximum(r, b)
    alpha = np.clip(255 - (dom - 40) * 255 // 80, 0, 255).astype(np.uint8)  # dom <= 40: opaque, >= 120: clear
    g2 = np.where(dom > 0, np.maximum(r, b), g)  # despill
    rgb = np.stack([r, g2, b], -1).clip(0, 255).astype(np.uint8)
    return np.dstack([rgb, alpha])


def main():
    out = os.path.join(HERE, 'west', 'sprites')
    os.makedirs(out, exist_ok=True)
    for sheet, ids in SHEETS.items():
        rgba = key_green(Image.open(os.path.join(HERE, 'sheets', sheet + '.png')))
        m = rgba[..., 3] > 127
        lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=3))  # (bow tips / plumes join their character)
        objs = [(k + 1, sl) for k, sl in enumerate(ndimage.find_objects(lab)) if sl[0].stop - sl[0].start > 150]  # characters only
        objs.sort(key=lambda o: o[1][1].start)
        assert len(objs) == len(ids), (sheet, len(objs))
        for gid, (k, sl) in zip(ids, objs):
            cut = rgba[sl].copy()
            cut[..., 3] = np.where(lab[sl] == k, cut[..., 3], 0)  # this character's own part only (not a neighbour's arrow tip)
            ys, xs = np.where(cut[..., 3] > 0)
            src = Image.fromarray(cut[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
            pad = Image.new('RGBA', (src.width + 8, src.height + 8), (0, 0, 0, 0))
            pad.alpha_composite(src, (4, 4))  # (4 px margin, as art/generals_src)
            os.makedirs(os.path.join(HERE, 'west', 'src'), exist_ok=True)
            pad.save(os.path.join(HERE, 'west', 'src', gid + '.png'))
            sp = sprite(os.path.join(HERE, 'west', 'src', gid + '.png'))
            sp.save(os.path.join(out, gid + '.png'))
            print(gid, sp.size)
    # the check sheet: three existing sprites and the 10 new ones on the field's grass, 2x nearest, Korean names
    names = list(SHEETS['west_pix1']) + list(SHEETS['west_pix2'])
    old = ['huangzhong', 'sunshangxiang', 'nobunaga']
    ims = [Image.open(os.path.join(ROOT, 'art', 'sprites', 'generals', n + '.png')).convert('RGBA') for n in old]
    ims += [Image.open(os.path.join(out, n + '.png')).convert('RGBA') for n in names]
    cw, ch, cols = 300, 330, 7
    sheet = Image.new('RGBA', (cw * cols, ch * 2), (62, 96, 52, 255))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 24)
    for i, (im, n) in enumerate(zip(ims, old + names)):
        x, y = (i % cols) * cw, (i // cols) * ch
        big = im.resize((im.width * 2, im.height * 2), Image.NEAREST)
        sheet.alpha_composite(big.crop(((big.width - cw) // 2, big.height - 290, (big.width + cw) // 2, big.height)), (x, y))
        label = ('기존 ' if n in old else '') + KO[n]
        tw = d.textlength(label, font=font)
        d.text((x + (cw - tw) / 2, y + 294), label, font=font, fill=(255, 236, 180, 255) if n in old else (255, 255, 255, 255))
    sheet.save(os.path.join(HERE, 'west', 'sprites_check.png'))

if __name__ == '__main__':
    main()
