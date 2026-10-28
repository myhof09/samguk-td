"""In-field sprites from the user's GPT cutouts at 2x resolution (replaces build_big.py for the GPT art):
art/generals_src/<이름>-공격.png and art/soldiers_src/<이름>-공격.png (transparent, art/units/cut_gpt_sheets.py) ->
art/sprites/{generals,soldiers}/<id>.png + art/sprites/metrics.json.
- one scale per sprite, the same in x and y (Lanczos on premultiplied RGBA, alpha edges cleaned)
- every character the same height: head top -> feet = CH rows (riders: rider + horse), whatever the weapon, cape or
  tail does (those may stick out; the canvas grows instead of the figure shrinking)
- feet on row FEET from the canvas bottom, the body's middle column on the canvas center
The game sizes each unit by metrics.h (the character height): src/game/scene.ts UNIT_FILL of the cell.
    python build_gpt_sprites.py [id ...]
"""
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from cut_gpt_sheets import SOLDIER, UID  # noqa: E402

CH = 104  # character height in sprite px (2x the old 52)
BASE = 192  # minimum canvas (2x the old 96)
FEET = 8  # rows under the feet


def char_box(m):
    """Head top and feet rows, and the body's middle column: the head top is the first row with a run at least a
    tenth of the figure's height (thin spear shafts, plumes and banner poles above it do not count)."""
    rows = np.where(m.any(axis=1))[0]
    top, feet = rows[0], rows[-1]
    need = max(3, int((feet - top) * 0.1))
    head = top
    for y in range(top, feet):
        r = m[y].astype(np.int8)
        if not r.any():
            continue
        d = np.diff(np.concatenate([[0], r, [0]]))
        if (np.where(d == -1)[0] - np.where(d == 1)[0]).max() >= need:
            head = y
            break
    cols = np.where(m[head:feet + 1].any(axis=0))[0]
    cx = float(np.median(np.where(m[head:feet + 1])[1])) if len(cols) else m.shape[1] / 2
    return head, feet, cx


def sprite(path, ch=CH, base=BASE, feet_rows=FEET):
    im = Image.open(path).convert("RGBA")
    a = np.asarray(im)
    m = a[..., 3] > 127
    head, feet, cx = char_box(m)
    f = ch / (feet - head + 1)
    w, h = max(1, round(im.width * f)), max(1, round(im.height * f))
    small = im.convert("RGBa").resize((w, h), Image.Resampling.LANCZOS).convert("RGBA")
    s = np.asarray(small).copy()
    al = s[..., 3].astype(np.float32)
    s[..., 3] = np.clip((al - 40) * 255 / 170, 0, 255).astype(np.uint8)  # crisp edge: no faint halo, no holes
    fy, fx = (feet + 0.5) * f, cx * f  # feet row and body column in the small image
    ys, xs = np.where(s[..., 3] > 0)
    half = max(base // 2, int(np.ceil(max(fx - xs.min(), xs.max() + 1 - fx))) + 1)
    above = int(np.ceil(fy - ys.min())) + 1
    H = max(base, above + feet_rows)
    W = 2 * half
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out.alpha_composite(Image.fromarray(s, "RGBA"), (round(half - fx), round(H - feet_rows - fy)))
    return out


def main():
    only = set(sys.argv[1:])
    mp = os.path.join(ROOT, "art", "sprites", "metrics.json")
    metrics = json.load(open(mp, encoding="utf-8")) if os.path.exists(mp) else {}
    jobs = []
    for d, kind in (("generals_src", "generals"), ("soldiers_src", "soldiers")):
        for f in sorted(os.listdir(os.path.join(ROOT, "art", d))):
            if not f.endswith("-공격.png"):
                continue
            name = f.split("-")[0]
            uid = SOLDIER.get(name) or UID[name]
            if not only or uid in only:
                jobs.append((os.path.join(ROOT, "art", d, f), kind, uid))
    for path, kind, uid in jobs:
        sp = sprite(path)
        sp.save(os.path.join(ROOT, "art", "sprites", kind, f"{uid}.png"))
        metrics[f"{kind}/{uid}"] = {"cx": 0, "h": CH, "w": sp.width}
        print(f"{kind}/{uid}: {sp.width}x{sp.height}")
    json.dump(metrics, open(mp, "w", encoding="utf-8"), indent=1)


if __name__ == "__main__":
    main()
