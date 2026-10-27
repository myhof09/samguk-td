"""VFX atlas: picked renders -> luminance key (black = transparent; the brightest channel is the alpha, the color is
kept for additive blending) -> crop to the glow -> plain area downscale to the frame size -> one atlas.
    python build_vfx.py        (picks in picks.json: {id: file}, default = the first render of each id)
Outputs: ../vfx/atlas.webp + atlas.json (Phaser JSON hash), ../../docs/vfx_sheet.png (all effects with names).
"""
import glob, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
FX = json.load(open(os.path.join(HERE, "fx.json"), encoding="utf-8"))
ROOT = os.path.dirname(os.path.dirname(HERE))
NAMES = {
    "caocao": "조조", "guanyu": "관우", "lubu": "여포", "lubu_charge": "여포 돌진", "zhouyu": "주유", "fire": "불길(주유)",
    "zhugeliang": "제갈량", "liubei": "유비", "zhangliao": "장료", "zhangfei": "장비", "sunce": "손책", "zhaoyun": "조운",
    "machao": "마초", "simayi": "사마의", "luxun": "육손", "xiahoudun": "하후돈", "xuchu": "허저", "weiyan": "위연", "ganning": "감녕",
    "dianwei": "전위", "zhanghe": "장합", "xuhuang": "서황", "xiahouyuan": "하후연", "huangzhong": "황충", "taishici": "태사자",
    "yanliang": "안량", "gongsunzan": "공손찬", "sunjian": "손견", "lumeng": "여몽", "lusu": "노숙", "coin": "코인", "guojia": "곽가",
    "flash": "섬광", "ring": "충격파", "spark": "불꽃", "slash": "검 (주황)", "thrust": "창 (초록)", "streak": "기병 (빨강)",
    "arrow": "화살 빛 (파랑)", "proj_arrow": "화살 (손 배치)", "proj_bolt": "노 볼트 (손 배치)", "proj_cannon": "포탄 (손 배치)", "burst": "책략 (보라)", "smoke": "연기",
}
TINT = {"slash": (255, 154, 46), "thrust": (74, 223, 90), "streak": (255, 64, 64), "arrow": (74, 144, 255), "burst": (176, 96, 255),
        "ring": (255, 255, 255)}


def key(path, size, rot=0, thr=24, blobs=0):
    """Alpha = difference from the background color (median of the border), so black, white or grey backgrounds all
    key out; the color is kept (additive in game). rot: degrees (counter-clockwise) so line effects point right."""
    a = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    border = np.concatenate([a[:16].reshape(-1, 3), a[-16:].reshape(-1, 3), a[:, :16].reshape(-1, 3), a[:, -16:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    diff = np.abs(a - bg).max(axis=2)
    alpha = np.clip((diff - thr) / 140, 0, 1)
    if bg.mean() > 90:  # light background: the effect's own dark outline would read as light; keep its hue, lift it
        a = np.clip(a * 1.15, 0, 255)
    rgba = np.dstack([a, alpha * 255]).clip(0, 255).astype(np.uint8)
    im = Image.fromarray(rgba, "RGBA")
    if rot:
        im = im.rotate(rot, resample=Image.NEAREST, expand=True)
    al = np.asarray(im)[..., 3].astype(np.float32)
    if blobs:  # keep only the biggest connected glow (drops leftover background specks)
        lab, n = ndimage.label(al > 40)
        if n > 1:
            sizes = ndimage.sum(np.ones_like(al), lab, range(1, n + 1))
            keep = np.isin(lab, np.nonzero(sizes >= sizes.max() * blobs)[0] + 1)
            keep = ndimage.binary_dilation(keep, iterations=6)
            arr = np.asarray(im).copy()
            arr[..., 3] = np.where(keep, arr[..., 3], 0)
            im = Image.fromarray(arr, "RGBA")
            al = arr[..., 3].astype(np.float32)
    ys, xs = np.where(al > 15)
    if len(xs) == 0:
        return np.zeros((size, size, 4), np.uint8)
    # centered on the glow's weighted center (not the bounding box), square big enough for 99% of it
    w = al * al
    cy, cx = int(round((w.sum(axis=1) * np.arange(al.shape[0])).sum() / w.sum())), int(round((w.sum(axis=0) * np.arange(al.shape[1])).sum() / w.sum()))
    r = np.sqrt((ys - cy) ** 2 + (xs - cx) ** 2)
    s = int(np.percentile(np.maximum(np.abs(ys - cy), np.abs(xs - cx)), 99.5) * 2 + 16)
    sq = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sq.paste(im.crop((cx - s // 2, cy - s // 2, cx - s // 2 + s, cy - s // 2 + s)), (0, 0))
    return np.asarray(sq.resize((size, size), Image.BOX))


def pack(frames, width=1024):
    items = sorted(frames.items(), key=lambda kv: -kv[1].shape[0])
    x = y = shelf = 0
    pos = {}
    for name, a in items:
        h, w = a.shape[:2]
        if x + w > width:
            x, y, shelf = 0, y + shelf + 1, 0
        pos[name] = (x, y, w, h)
        x += w + 1
        shelf = max(shelf, h)
    sheet = Image.new("RGBA", (width, y + shelf), (0, 0, 0, 0))
    for name, a in items:
        sheet.paste(Image.fromarray(a, "RGBA"), pos[name][:2])
    return sheet, pos


def main():
    picks_path = os.path.join(HERE, "picks.json")
    picks = json.load(open(picks_path, encoding="utf-8")) if os.path.exists(picks_path) else {}
    frames = {}
    for uid, cfg in FX.items():
        if uid.startswith("_"):
            continue
        if uid.startswith("proj_") and os.path.exists(os.path.join(HERE, "hand", uid + ".png")):
            frames[uid] = np.asarray(Image.open(os.path.join(HERE, "hand", uid + ".png")).convert("RGBA"))  # hand-placed (see handpixel.py)
            continue
        pk = picks.get(uid) or {"file": os.path.basename((sorted(glob.glob(os.path.join(RAW, f"{uid}_0*.png"))) or [""])[0])}
        if not pk["file"]:
            print("missing", uid)
            continue
        frames[uid] = key(os.path.join(RAW, pk["file"]), cfg["size"], pk.get("rot", 0), pk.get("thr", 24), pk.get("blobs", 0))
    sheet, pos = pack(frames)
    out = os.path.join(HERE, "atlas.webp")
    sheet.save(out, "WEBP", lossless=True, method=6)
    js = {"frames": {n: {"frame": {"x": x, "y": y, "w": w, "h": h}, "rotated": False, "trimmed": False,
                         "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h}, "sourceSize": {"w": w, "h": h}}
                     for n, (x, y, w, h) in pos.items()},
          "meta": {"image": "atlas.webp", "size": {"w": sheet.width, "h": sheet.height}, "scale": "1"}}
    json.dump(js, open(os.path.join(HERE, "atlas.json"), "w"), indent=1)
    print("atlas", sheet.size, os.path.getsize(out) // 1024, "KB,", len(frames), "frames")
    # sheet: every effect on black (as seen additively), tinted like in game, names under each
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 13)
    order = [k for k in FX if not k.startswith("_") and k in frames]
    cell, cols = 128, 8
    rows = (len(order) + cols - 1) // cols
    im = Image.new("RGB", (cols * cell, rows * (cell + 20) + 28), (12, 12, 16))
    d = ImageDraw.Draw(im)
    d.text((8, 6), "VFX 시트: 장수 29명 효과 + 공용/병사 효과 (검은 배경 = 가산 합성 결과, 게임 속 색조 적용)", fill=(255, 255, 255), font=font)
    for i, k in enumerate(order):
        a = frames[k].astype(np.float32)
        t = np.array(TINT.get(k, (255, 255, 255)), np.float32) / 255
        rgb = a[..., :3] * t * (a[..., 3:4] / 255)
        tile = Image.fromarray(rgb.clip(0, 255).astype(np.uint8), "RGB")
        sz = min(cell - 8, frames[k].shape[0] * 2)
        tile = tile.resize((sz, sz), Image.NEAREST)
        x = (i % cols) * cell
        y = 28 + (i // cols) * (cell + 20)
        im.paste(tile, (x + (cell - sz) // 2, y + (cell - sz) // 2))
        d.text((x + cell / 2, y + cell + 2), NAMES.get(k, k), fill=(230, 230, 230), font=font, anchor="ma")
    im.save(os.path.join(ROOT, "docs", "vfx_sheet.png"))


if __name__ == "__main__":
    main()
