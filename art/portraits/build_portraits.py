"""General portraits for the unit info card and the boss-reward roll, from the user's GPT cutouts
(art/generals_src/<이름>-공격.png, transparent; art/units/cut_gpt_sheets.py) -> square head-and-shoulders crop around the
face (the same framing for everyone) -> plain area downscale ->
src/assets/portraits/<id>.webp (transparent). The frame (tier color) is drawn by CSS.
    python build_portraits.py [id ...]   (only these ids when given)
The portraits before the GPT art: art/portraits/_old/.
"""
import glob, os, sys

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))

SRC = os.path.join(ROOT, "art", "generals_src")
OUT = os.path.join(ROOT, "src", "assets", "portraits")
SIZE = 144  # shown at ~88 css px; the stage scales up to ~1.6x at 1920x1080

IDS = {"조조": "caocao", "관우": "guanyu", "여포": "lubu", "항우": "xiangyu", "주유": "zhouyu", "제갈량": "zhugeliang",
       "유비": "liubei", "장료": "zhangliao", "장비": "zhangfei", "손책": "sunce", "조운": "zhaoyun", "마초": "machao",
       "사마의": "simayi", "육손": "luxun",
       "하후돈": "xiahoudun", "허저": "xuchu", "위연": "weiyan", "감녕": "ganning", "전위": "dianwei", "장합": "zhanghe",
       "서황": "xuhuang", "하후연": "xiahouyuan", "황충": "huangzhong", "태사자": "taishici", "안량": "yanliang",
       "공손찬": "gongsunzan", "손견": "sunjian", "여몽": "lumeng", "노숙": "lusu", "곽가": "guojia",
       # 2026-10-27
       "방덕": "pangde",
       "조인": "caoren",
       "순욱": "xunyu",
       "강유": "jiangwei",
       "방통": "pangtong",
       "마대": "madai",
       "엄안": "yanyan",
       "법정": "fazheng",
       "손권": "sunquan",
       "주태": "zhoutai",
       "황개": "huanggai",
       "능통": "lingtong",
       "손상향": "sunshangxiang",
       "가후": "jiaxu",
       "화웅": "huaxiong",
       "고순": "gaoshun",
       "장수": "zhangxiu",
       "문추": "wenchou",
       "마등": "mateng",
       "장임": "zhangren",
       "황조": "huangzu",
       "진궁": "chengong",
       "이순신": "yisunsin"}


def source(name):
    files = [f for f in glob.glob(os.path.join(SRC, f"{name}-공격*.png")) if not f.endswith("_mask.png")]
    return max(files, key=os.path.getmtime) if files else None


def face_box(rgba, m, head_top, cx, h):
    """The face: the biggest skin-colored patch near the head (the head band under the head top, around its center
    column). 관우's red face counts as skin too. None when nothing is found."""
    r, g, b = (rgba[..., i].astype(int) for i in range(3))
    skin = m & (r >= 120) & (r > g) & (g >= b - 10) & (r - b >= 20) & ((g >= 70) | (r - g >= 80))
    band = np.zeros_like(m)
    y1 = head_top + int(h * 0.45)
    band[head_top:y1, max(0, cx - int(h * 0.3)):cx + int(h * 0.3)] = True
    lab, n = ndimage.label(ndimage.binary_opening(skin & band, iterations=2))
    if not n:
        return None
    sizes = ndimage.sum(skin, lab, range(1, n + 1))
    ys, xs = np.where(lab == np.argmax(sizes) + 1)
    return ys.min(), ys.max(), xs.min(), xs.max()


def portrait(path, gid):
    """Head and shoulders, the same framing for everyone: the face found on the cutout (art/generals_src, transparent)
    is centered horizontally at 47% of the height, the face 34% of the side (riders: the rider's face, no horse)."""
    rgba = np.asarray(Image.open(path).convert("RGBA")).copy()
    m = rgba[..., 3] > 127
    ys, xs = np.where(m)
    top, bot = ys.min(), ys.max()
    widths = m.sum(axis=1)
    need = (bot - top) * 0.12
    head_top = next(y for y in range(top, bot) if widths[y] >= need)  # thin weapons, plumes above the head skipped
    h = bot - head_top + 1
    band = m[head_top:head_top + max(1, h // 6)]
    cum = np.cumsum(band.sum(axis=0))
    cx = int(np.searchsorted(cum, cum[-1] / 2))
    f = face_box(rgba, m, head_top, cx, h)
    if f is None:
        print("  no face found:", gid, "(head band used)")
        fy, fx, fs = head_top + h * 0.12, cx, h * 0.12
    else:
        fy, fx, fs = (f[0] + f[1]) / 2, (f[2] + f[3]) / 2, max(f[1] - f[0], (f[3] - f[2]) * 0.9) + 1
    side = int(round(fs / 0.34))
    x0 = int(round(fx - side / 2))
    y0 = int(round(fy - side * 0.47))
    rgba[..., 3] = np.where(m, 255, 0)
    canvas = np.zeros((side, side, 4), np.uint8)
    sx0, sy0 = max(0, x0), max(0, y0)
    sx1, sy1 = min(m.shape[1], x0 + side), min(m.shape[0], y0 + side)
    canvas[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = rgba[sy0:sy1, sx0:sx1]
    # premultiplied area downscale: no fringe from the removed background
    im = Image.fromarray(canvas, "RGBA")
    return im.convert("RGBa").resize((SIZE, SIZE), Image.Resampling.BOX).convert("RGBA")


def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    only = set(sys.argv[1:])
    for name, gid in IDS.items():
        if only and gid not in only:
            continue
        src = source(name)
        if not src:
            print("missing", gid)
            continue
        p = portrait(src, gid)
        dst = os.path.join(OUT, gid + ".webp")
        p.save(dst, "WEBP", quality=88, method=6)
        total += os.path.getsize(dst)
        print(gid, os.path.basename(src).encode("ascii", "replace").decode(), os.path.getsize(dst))
    print("total", total // 1024, "KB")


if __name__ == "__main__":
    main()
