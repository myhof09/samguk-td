"""백귀야행 (rounds 101-110) art from Codex (D:/ai-game/art/samguk-td/yokai110, the finished files of its
qc/release.json only: 4 walk frames per kind, the 10 bosses' wind-up / cast / recover frames, 염라대왕's portrait).
Frames come with the feet on the bottom row (bottom-center pivot, no shadow). Sizes like the earlier kinds:
도깨비 / 강시 / 오니 on 96 px as drawn (as 구미호), the mid-bosses 192 -> 140 px (as the 사흉; painted art: smooth
LANCZOS, not nearest), 염라대왕 on 192 as drawn (as 치우천왕).
    python art/enemies/add_yokai.py   -> yokai_<kind>(_0.._3, _windup / _cast / _recover) and boss_110(_0.._3, ...)
                                         added to art/enemies_atlas.webp/.json (every other frame kept pixel for
                                         pixel), src/assets/portraits/boss_110.webp, docs/yokai_sheet.png
"""
import json, os, shutil, sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = os.environ.get("YOKAI_ART", "D:/ai-game/art/samguk-td/yokai110")
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "art", "units"))
import build_enemies as BE  # noqa: E402

GRUNTS = {"dokkaebi", "jiangshi", "oni"}
MID = 140  # the mid-bosses' canvas (the 사흉 are 132-140)


def frame(path, kind):
    im = Image.open(os.path.join(SRC, path)).convert("RGBA")
    if kind not in GRUNTS and kind != "boss_110" and im.width != MID:
        im = im.resize((MID, MID), Image.LANCZOS)  # (bottom-center pivot: the feet stay on the bottom row)
    return np.asarray(im).copy()


def main():
    rel = json.load(open(os.path.join(SRC, "qc", "release.json"), encoding="utf-8"))["ready_files"]
    new = {}
    for p in rel:
        if not p.startswith("frames/") or not p.endswith(".png"):
            continue
        name = os.path.splitext(os.path.basename(p))[0]  # dokkaebi_0, yokai_kappa_windup, boss_110_2, boss_110_cast
        kind = name[6:].rsplit("_", 1)[0] if name.startswith("yokai_") else name.rsplit("_", 1)[0] if not name.startswith("boss_110") else "boss_110"
        key = name if name.startswith(("yokai_", "boss_110")) else f"yokai_{name}"
        new[key] = frame(p, kind)
    # the standing frame of each kind (the game looks for <frame> first, then walks <frame>_0.._3): its first step,
    # the same rectangle in the JSON (no second copy of the pixels)
    alias = {k[:-2]: k for k in new if k.endswith("_0")}
    at = np.asarray(Image.open(os.path.join(ROOT, "art", "enemies_atlas.webp")).convert("RGBA"))
    frames = {}
    for kname, v in json.load(open(os.path.join(ROOT, "art", "enemies_atlas.json")))["frames"].items():
        fr = v["frame"]
        if kname not in new:
            frames[kname] = at[fr["y"]:fr["y"] + fr["h"], fr["x"]:fr["x"] + fr["w"]].copy()
    frames.update(new)
    sh, pos = BE.pack(frames)
    out = os.path.join(ROOT, "art", "enemies_atlas.webp")
    sh.save(out, "WEBP", lossless=True, method=6)
    js = {"frames": {n: {"frame": {"x": x, "y": y, "w": w, "h": h}, "rotated": False, "trimmed": False,
                         "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h}, "sourceSize": {"w": w, "h": h}}
                     for n, (x, y, w, h) in pos.items()},
          "meta": {"image": "enemies_atlas.webp", "size": {"w": sh.width, "h": sh.height}, "scale": "1"}}
    for stand, first in alias.items():
        js["frames"][stand] = js["frames"][first]
    json.dump(js, open(os.path.join(ROOT, "art", "enemies_atlas.json"), "w"), indent=1)
    print("atlas", sh.size, os.path.getsize(out) // 1024, "KB,", len(frames), "frames,", len(new), "new")
    shutil.copyfile(os.path.join(SRC, "portrait", "boss_110_final.webp"), os.path.join(ROOT, "src", "assets", "portraits", "boss_110.webp"))
    # a review sheet on green: the standing frames, with 구미호 / 도철 / 치우천왕 for scale
    show = {k: frames[k] for k in ("shanhai_fox", "shanhai_taotie", "boss_100") if k in frames}
    show.update({stand: new[first] for stand, first in alias.items()})
    W = sum(v.shape[1] for v in show.values()) + 10 * len(show)
    H = max(v.shape[0] for v in show.values())
    rv = Image.new("RGBA", (W, H), (40, 90, 40, 255))
    x = 0
    for v in show.values():
        rv.alpha_composite(Image.fromarray(v), (x, H - v.shape[0]))
        x += v.shape[1] + 10
    rv.save(os.path.join(ROOT, "docs", "yokai_sheet.png"))


if __name__ == "__main__":
    main()
