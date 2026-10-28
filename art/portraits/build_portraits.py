"""General portraits for the unit info card, from the user's concept art (art/generals_src/<이름>-공격*.png):
BiRefNet cutout (ComfyUI running) -> square crop around the head and upper body -> plain area downscale ->
src/assets/portraits/<id>.webp (transparent). The frame (tier color) is drawn by CSS.
    python build_portraits.py [id ...]   (only these ids when given)
Masks are cached in art/portraits/raw/ (gitignored). When a general has several source files, the newest wins.
"""
import glob, os, shutil, sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "ref", "approved"))
from build_v4 import mask_of  # noqa: E402

SRC = os.path.join(ROOT, "art", "generals_src")
RAW = os.path.join(HERE, "raw")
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
       "진궁": "chengong"}


def source(name):
    files = [f for f in glob.glob(os.path.join(SRC, f"{name}-공격*.png")) if not f.endswith("_mask.png")]
    return max(files, key=os.path.getmtime) if files else None


def portrait(path, gid):
    os.makedirs(RAW, exist_ok=True)
    raw = os.path.join(RAW, gid + ".png")
    if not os.path.exists(raw) or os.path.getmtime(raw) < os.path.getmtime(path):
        shutil.copyfile(path, raw)
        cache = os.path.splitext(raw)[0] + "_mask.png"
        if os.path.exists(cache):
            os.remove(cache)
    rgba = np.asarray(Image.open(raw).convert("RGBA")).copy()
    m = mask_of(raw)
    ys, xs = np.where(m)
    top, bot = ys.min(), ys.max()
    # the head top: the first row with a long run (raised swords, spear tips and plumes are thin)
    def longest(row):
        best = cur = 0
        for v in row:
            cur = cur + 1 if v else 0
            best = max(best, cur)
        return best
    need = (bot - top) * 0.16
    head_top = next(y for y in range(top, bot) if longest(m[y]) >= need)
    h = bot - head_top + 1
    # its center: the body's columns in the head band (weapons stick out sideways)
    head = m[head_top:head_top + max(1, h // 4)]
    cols = head.sum(axis=0)
    cum = np.cumsum(cols)
    cx = int(np.searchsorted(cum, cum[-1] / 2))
    top = head_top
    side = int(h * 0.8)
    x0 = max(0, min(m.shape[1] - side, cx - side // 2)) if side <= m.shape[1] else (m.shape[1] - side) // 2
    y0 = max(0, top - int(h * 0.08))  # hats, buns and plumes above the head top
    rgba[..., 3] = np.where(m, 255, 0)
    canvas = np.zeros((side, side, 4), np.uint8)
    sx0, sy0 = max(0, x0), y0
    sx1, sy1 = min(m.shape[1], x0 + side), min(m.shape[0], y0 + side)
    canvas[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = rgba[sy0:sy1, sx0:sx1]
    # premultiplied area downscale: no fringe from the removed background
    im = Image.fromarray(canvas, "RGBA")
    pm = im.convert("RGBa").resize((SIZE, SIZE), Image.Resampling.BOX).convert("RGBA")
    return pm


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
