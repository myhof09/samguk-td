"""제천대성 (rounds 81-90) art from the user's GPT sheets (art/ref/gpt-sheets, the user's own: kept as is, cut and
scaled only). The sheets came with generated names:
    f3f2bec9-....png  enemies, left to right: 화과산 원숭이병, 소머리 요괴병, 둔갑 요괴, 작은 요괴, 우마왕
    f23432d5-....png  left: 손오공 full body (on his cloud); right square: his info-card portrait
    6fa69de7-....png  여의봉 poses: wind-up, impact, recover
    60d3b679-....png  the ground-impact effect, frames 1 -> 3
The sheets are transparent already (a soft glow around each figure): the figures are their alpha > 127 (no BiRefNet).
Sizes follow build_enemies.build_gpt: enemies 80 px head -> feet at 2x on a 96 px base, bosses 168 px on 192; the
three poses share ONE scale (the recover pose, standing, sets it) and one anchor (feet on the baseline, body column
centered), so switching poses does not move him. The portrait: build_portraits.py's rule (the same face size and eye
line as the generals).
    python art/enemies/cut_wukong.py      -> frames added to art/enemies_atlas.webp/.json (others kept pixel for
                                             pixel), src/assets/portraits/boss_90.webp, docs/wukong_sheet.png
"""
import json, os, sys

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SHEETS = os.path.join(ROOT, "art", "ref", "gpt-sheets")
RAW = os.path.join(HERE, "raw")
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "art", "units"))
sys.path.insert(0, os.path.join(ROOT, "art", "portraits"))
import build_enemies as BE  # noqa: E402
import build_gpt_sprites as G  # noqa: E402

ENEMIES = "f3f2bec9-e654-4c5e-afd4-9504d7f9c9dc.png"
BOSS = "f23432d5-3f91-463e-8b59-7a36db25e57f.png"
POSES = "6fa69de7-7e74-4d38-8e9a-b5f2800a61e0.png"
IMPACT = "60d3b679-77f7-473c-92c6-df423ac81309.png"
KINDS = ["monkey", "ox", "trick", "imp", "bull"]


def figures(path, n, thr=127, region=None):
    """The n biggest figures of a transparent sheet (small detached parts joined to the nearest), left to right:
    (cutout RGBA, box)."""
    a = np.asarray(Image.open(path).convert("RGBA"))
    m = a[..., 3] > thr
    if region is not None:
        r = np.zeros_like(m)
        r[region[1]:region[3], region[0]:region[2]] = True
        m &= r
    m = ndimage.binary_opening(m, iterations=1)
    lab, k = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, k + 1))
    order = np.argsort(sizes)[::-1]
    big = [i + 1 for i in order[:n]]
    masks = {b: lab == b for b in big}
    dist = {b: ndimage.distance_transform_edt(~masks[b]) for b in big}
    for i in order[n:]:
        part = lab == i + 1
        if sizes[i] < 20:
            continue
        near = min(big, key=lambda b: dist[b][part].min())
        if dist[near][part].min() < 60:  # dust, sparks, smoke wisps beside a figure
            masks[near] |= part
    out = []
    for b in big:
        ys, xs = np.where(masks[b])
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        cut = a[y0:y1, x0:x1].copy()
        keep = ndimage.binary_dilation(masks[b][y0:y1, x0:x1], iterations=2)
        cut[..., 3] = np.where(keep, cut[..., 3], 0)
        out.append((Image.fromarray(cut, "RGBA"), (x0, y0, x1, y1)))
    return sorted(out, key=lambda c: c[1][0])


def fixed_scale_sprite(im, f, base, feet_rows):
    """build_gpt_sprites.sprite with a given scale f (the poses share one)."""
    a = np.asarray(im)
    head, feet, cx = G.char_box(a[..., 3] > 127)
    w, h = max(1, round(im.width * f)), max(1, round(im.height * f))
    small = im.convert("RGBa").resize((w, h), Image.Resampling.LANCZOS).convert("RGBA")
    s = np.asarray(small).copy()
    al = s[..., 3].astype(np.float32)
    s[..., 3] = np.clip((al - 40) * 255 / 170, 0, 255).astype(np.uint8)
    fy, fx = (feet + 0.5) * f, cx * f
    ys, xs = np.where(s[..., 3] > 0)
    half = max(base // 2, int(np.ceil(max(fx - xs.min(), xs.max() + 1 - fx))) + 1)
    above = int(np.ceil(fy - ys.min())) + 1
    H = max(base, above + feet_rows)
    out = Image.new("RGBA", (2 * half, H), (0, 0, 0, 0))
    out.alpha_composite(Image.fromarray(s, "RGBA"), (round(half - fx), round(H - feet_rows - fy)))
    return out


def main():
    os.makedirs(RAW, exist_ok=True)
    new = {}
    # enemies: one frame per kind (any category), 2x like the others
    for kind, (im, _) in zip(KINDS, figures(os.path.join(SHEETS, ENEMIES), 5)):
        p = os.path.join(RAW, f"wukong_{kind}_cut.png")
        im.save(p)
        new[f"wukong_{kind}"] = np.asarray(G.sprite(p, ch=80, base=2 * BE.N, feet_rows=6)).copy()
    # 손오공: the full body (left half of the sheet) = boss_90; the portrait square (right) -> the info card
    bs = Image.open(os.path.join(SHEETS, BOSS))
    body, _ = figures(os.path.join(SHEETS, BOSS), 1, region=(0, 0, bs.width // 2 - 20, bs.height))[0]
    p = os.path.join(RAW, "boss_90_cut.png")
    body.save(p)
    walk = body  # (sized after the poses: the same face size, below)
    square = figures(os.path.join(SHEETS, BOSS), 1, region=(bs.width // 2 - 20, 0, bs.width, bs.height))[0][0]
    square.save(os.path.join(RAW, "boss_90_portrait_src.png"))
    # the three 여의봉 poses: one scale (the standing recover pose's head -> feet = 168 px), one anchor
    poses = figures(os.path.join(SHEETS, POSES), 3)
    rec = np.asarray(poses[2][0])[..., 3] > 127
    head, feet, _ = G.char_box(rec)
    f = 168 / (feet - head + 1)
    for name, (im, _) in zip(["windup", "impact", "recover"], poses):
        im.save(os.path.join(RAW, f"boss_90_{name}_cut.png"))
        new[f"boss_90_{name}"] = np.asarray(fixed_scale_sprite(im, f, 2 * BE.BN, 8)).copy()
    # walking 손오공 (on his cloud: his height means nothing here): the same face width as the poses, from the anime
    # face detector's boxes (raw/wukong_faces.json: D:/ai-game/_tools/anime-face, run on the cutouts)
    faces = json.load(open(os.path.join(RAW, "wukong_faces.json")))
    fw = lambda n: faces[n][2] - faces[n][0]
    new["boss_90"] = np.asarray(fixed_scale_sprite(walk, f * fw("boss_90_recover_cut.png") / fw("boss_90_cut.png"), 2 * BE.BN, 8)).copy()
    # the info-card portrait: the user's square (its painted sky kept), framed like the generals' portraits
    # (build_portraits.portrait: the face box FACE_H of the side, the eye line at EYE_Y), 144 px
    import build_portraits as BP
    BP.FACES["boss_90_portrait_src.png"] = faces["boss_90_portrait_src.png"]
    src = Image.open(os.path.join(RAW, "boss_90_portrait_src.png")).convert("RGBA")
    a2 = np.asarray(src).copy()
    a2[..., 3] = 255  # (the square is opaque art: keep all of it)
    Image.fromarray(a2).save(os.path.join(RAW, "boss_90_portrait_src.png"))
    pt = BP.portrait(os.path.join(RAW, "boss_90_portrait_src.png"), "boss_90")
    pt.save(os.path.join(ROOT, "src", "assets", "portraits", "boss_90.webp"), "WEBP", quality=92)
    # the impact effect frames: their own alpha, centered, 2x a 120 px circle at the largest frame
    fx = figures(os.path.join(SHEETS, IMPACT), 3, thr=20)
    widest = max(im.width for im, _ in fx)
    k = 240 / widest
    side = int(240 * 1.1)
    for i, (im, _) in enumerate(fx):
        sm = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.Resampling.LANCZOS)
        can = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        can.alpha_composite(sm, ((side - sm.width) // 2, (side - sm.height) // 2))
        new[f"fx_slam_{i}"] = np.asarray(can).copy()
    # the atlas: every existing frame exactly as it is, the new ones added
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
    json.dump(js, open(os.path.join(ROOT, "art", "enemies_atlas.json"), "w"), indent=1)
    print("atlas", sh.size, os.path.getsize(out) // 1024, "KB,", len(frames), "frames;", ", ".join(f"{k} {v.shape[1]}x{v.shape[0]}" for k, v in new.items()))
    # a review sheet on green
    W = sum(v.shape[1] for v in new.values()) + 10 * len(new)
    Hh = max(v.shape[0] for v in new.values())
    rv = Image.new("RGBA", (W, Hh), (40, 90, 40, 255))
    x = 0
    for v in new.values():
        rv.alpha_composite(Image.fromarray(v, "RGBA"), (x, Hh - v.shape[0]))
        x += v.shape[1] + 10
    rv.save(os.path.join(ROOT, "docs", "wukong_sheet.png"))


if __name__ == "__main__":
    main()
