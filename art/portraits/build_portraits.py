"""General portraits for the unit info card and the boss-reward roll, from the user's GPT cutouts
(art/generals_src/<이름>-공격.png, transparent; art/units/cut_gpt_sheets.py) -> square head-and-shoulders crop around the
face (the anime face detector's box, detect_faces.py; the same face size and eye line for everyone) -> Lanczos ->
src/assets/portraits/<id>.webp (transparent). The frame (tier color) is drawn by CSS.
    python build_portraits.py [id ...]   (only these ids when given)
The portraits before the GPT art: art/portraits/_old/.
"""
import glob, json, os, sys

import numpy as np
from PIL import Image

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
       "이순신": "yisunsin",
       # 2026-11-01: 조선 and 일본
       "오다 노부나가": "nobunaga",
       "우에스기 겐신": "kenshin",
       "이성계": "yiseonggye",
       "권율": "gwonyul",
       "곽재우": "gwakjaeu",
       "다케다 신겐": "shingen",
       "혼다 다다카쓰": "tadakatsu",
       "사나다 유키무라": "yukimura",
       "모리 모토나리": "motonari",
       "도쿠가와 이에야스": "ieyasu",
       "김시민": "gimsimin",
       "이억기": "yieokgi",
       "변이중": "byeonijung",
       "김덕령": "gimdeokryeong",
       "정운": "jeongun",
       "사명대사": "samyeong",
       "정기룡": "jeonggiryong",
       "류성룡": "ryuseongnyong",
       "이장손": "ijangson",
       "핫토리 한조": "hanzo",
       "야마가타 마사카게": "masakage",
       "이이 나오마사": "naomasa",
       "사이카 마고이치": "magoichi",
       "시바타 가쓰이에": "katsuie",
       "야마모토 간스케": "kansuke"}


def source(name):
    files = [f for f in glob.glob(os.path.join(SRC, f"{name}-공격*.png")) if not f.endswith("_mask.png")]
    return max(files, key=os.path.getmtime) if files else None


FACE_H = 0.40  # face height / portrait side
EYE_Y = 0.42  # the eye line / portrait side, from the top (the eyes sit at the middle of a detected face box)
# the anime face detector's boxes (detect_faces.py -> faces.json: x0, y0, x1, y1, score in source px)
FACES = json.load(open(os.path.join(HERE, "faces.json"), encoding="utf-8")) if os.path.exists(os.path.join(HERE, "faces.json")) else {}
MANUAL = {}  # file name -> (x0, y0, x1, y1): a face box set by hand where the detector is wrong (after a check)


def portrait(path, gid):
    """Head and shoulders, the same framing for everyone: the face box (anime face detector, or set by hand) is FACE_H
    of the side high, its middle (the eye line) at EYE_Y from the top, centered (riders: the rider's face)."""
    rgba = np.asarray(Image.open(path).convert("RGBA")).copy()
    m = rgba[..., 3] > 127
    box = MANUAL.get(os.path.basename(path)) or FACES.get(os.path.basename(path))
    if not box:
        FAILED.append(gid)
        return None
    fx, ey, fh = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, box[3] - box[1]
    side = int(round(fh / FACE_H))
    x0 = int(round(fx - side / 2))
    y0 = int(round(ey - side * EYE_Y))
    rgba[..., 3] = np.where(m, 255, 0)
    canvas = np.zeros((side, side, 4), np.uint8)
    sx0, sy0 = max(0, x0), max(0, y0)
    sx1, sy1 = min(m.shape[1], x0 + side), min(m.shape[0], y0 + side)
    canvas[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = rgba[sy0:sy1, sx0:sx1]
    im = Image.fromarray(canvas, "RGBA")
    return im.convert("RGBa").resize((SIZE, SIZE), Image.Resampling.LANCZOS).convert("RGBA")


FAILED = []


def main():
    os.makedirs(OUT, exist_ok=True)
    total = 0
    only = set(sys.argv[1:])
    soldiers = os.path.join(ROOT, "art", "soldiers_src")
    sys.path.insert(0, os.path.join(ROOT, "art", "units"))
    from cut_gpt_sheets import SOLDIER  # noqa: E402  (soldier name -> <category>_<tier>)
    jobs = [(name, gid, source(name)) for name, gid in IDS.items()]
    jobs += [(name, sid, os.path.join(soldiers, f"{name}-공격.png")) for name, sid in SOLDIER.items()]
    for name, gid, src in jobs:
        if only and gid not in only:
            continue
        if not src or not os.path.exists(src):
            print("missing", gid)
            continue
        p = portrait(src, gid)
        if p is None:
            continue
        dst = os.path.join(OUT, gid + ".webp")
        p.save(dst, "WEBP", quality=88, method=6)
        total += os.path.getsize(dst)
    print("total", total // 1024, "KB")
    if FAILED:
        print("no face box:", " ".join(FAILED))


if __name__ == "__main__":
    main()
