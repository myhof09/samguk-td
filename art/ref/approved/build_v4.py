"""Reference sprites v4 = v1 pipeline (Animagine -> SDXL pixel LoRA img2img) with NO code-drawn art:
BiRefNet cutout -> the whole sprite scaled so the head width matches and the feet sit on the baseline -> plain area
downscale (keeps the AI shading, eyes and faces; no palette reduction, no smoothing) -> only stray edge pixels removed
-> tier color on the clothing / gear pixels (luminance kept). python build_v4.py [raw]   (ComfyUI running for new masks)
"""
import colorsys, json, os, sys, time, urllib.request, uuid
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
REF = os.path.dirname(HERE)
URL = "http://127.0.0.1:8188"
COMFY_OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
N, FEET, HEAD_W, CX = 64, 60, 20, 32
EYE_PX = 6.76  # distance between the eye centers in sprite px (the spearman's), the same for every unit
ORDER = ["sword_0", "spear_0", "cavalry_0", "bow_0", "strategist_0"]
NAMES = {"sword_0": "도부수", "spear_0": "창병", "cavalry_0": "경기병", "bow_0": "궁병", "strategist_0": "서생"}
TIER_TINT = {0: None, 1: (120, 0.45), 2: (215, 0.5)}  # normal achromatic, skilled green, elite blue


def _post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def _upload(path):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{os.path.basename(path)}\"\r\nContent-Type: image/png\r\n\r\n").encode() \
        + open(path, "rb").read() + f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={b}"})))["name"]


def mask_of(path):
    cache = os.path.splitext(path)[0] + "_mask.png"
    if not os.path.exists(cache):
        g = {"1": {"class_type": "LoadImage", "inputs": {"image": _upload(path)}},
             "2": {"class_type": "LoadBackgroundRemovalModel", "inputs": {"bg_removal_name": "birefnet.safetensors"}},
             "3": {"class_type": "RemoveBackground", "inputs": {"bg_removal_model": ["2", 0], "image": ["1", 0]}},
             "4": {"class_type": "MaskToImage", "inputs": {"mask": ["3", 0]}},
             "5": {"class_type": "SaveImage", "inputs": {"images": ["4", 0], "filename_prefix": "ref/mask"}}}
        pid = _post("/prompt", {"prompt": g})["prompt_id"]
        while True:
            time.sleep(0.5)
            h = json.load(urllib.request.urlopen(f"{URL}/history/{pid}"))
            if pid in h:
                break
        i = [i for o in h[pid]["outputs"].values() for i in o.get("images", [])][0]
        Image.open(os.path.join(COMFY_OUT, i["subfolder"], i["filename"])).convert("L").save(cache)
    return np.asarray(Image.open(cache).convert("L")) > 127


def head_width(m, eye_y, x_hint):
    ws, cs = [], []
    for y in range(eye_y - 24, eye_y + 25, 3):
        xs = np.where(m[y])[0]
        if not len(xs):
            continue
        runs = np.split(xs, np.where(np.diff(xs) > 1)[0] + 1)
        r = min(runs, key=lambda r: 0 if r[0] <= x_hint <= r[-1] else min(abs(r[0] - x_hint), abs(r[-1] - x_hint)))
        ws.append(r[-1] - r[0] + 1)
        cs.append((r[0] + r[-1]) / 2)
    return float(np.median(ws)), float(np.median(cs))


def downscale(c):
    """Whole-sprite scale (head width -> HEAD_W, feet -> FEET) and a plain area average (no quantizing)."""
    path = os.path.join(HERE, c["file"])
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    m = mask_of(path)
    if c.get("erode"):
        m = ndimage.binary_erosion(m, iterations=c["erode"])
    lab, n = ndimage.label(m)
    if n > 1:
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        m = np.isin(lab, np.nonzero(sizes >= sizes.max() * 0.03)[0] + 1)
    if c.get("no_grass"):  # green ground under the hooves / feet (lowest quarter of the image)
        g = (rgb[..., 1] > rgb[..., 0] + 8) & (rgb[..., 1] > rgb[..., 2] - 30) & (rgb[..., 1] > 90)
        g[: int(m.shape[0] * 0.75)] = False
        m &= ~ndimage.binary_dilation(g, iterations=2)
    for x0, y0, x1, y1 in c.get("cut", []):  # ground patches etc. (source pixels)
        m[y0:y1, x0:x1] = False
    w, hc = head_width(m, c["eye_y"], c["x_hint"])
    if "s" in c:  # image px per sprite px, set so the face matches the spearman's (measured on the zooms)
        s = c["s"]
    elif "eye_dist" in c:  # face size match: eye distance (image px) -> EYE_PX sprite px
        s = c["eye_dist"] / EYE_PX
    else:
        s = w / HEAD_W * c.get("scale", 1.0)
    if os.environ.get("SHOW_S"):
        print(c["file"], "s =", round(s, 3))
    feet = np.where(m.any(axis=1))[0].max()
    top = feet + 1 - (FEET + 1) * s
    if c.get("center") == "bbox":  # cavalry: the whole horse + rider centered
        xs = np.where(m.any(axis=0))[0]
        hc = (xs.min() + xs.max()) / 2
    left = hc - (CX + 0.5) * s
    out = np.zeros((N, N, 4), np.uint8)
    H, W = m.shape
    for r in range(N):
        y0, y1 = int(round(top + r * s)), int(round(top + (r + 1) * s))
        for cc in range(N):
            x0, x1 = int(round(left + cc * s)), int(round(left + (cc + 1) * s))
            ya, yb, xa, xb = max(0, y0), min(H, y1), max(0, x0), min(W, x1)
            if yb <= ya or xb <= xa:
                continue
            a = m[ya:yb, xa:xb]
            if a.sum() <= 0.5 * (y1 - y0) * (x1 - x0):
                continue
            out[r, cc, :3] = rgb[ya:yb, xa:xb][a].mean(axis=0)
            out[r, cc, 3] = 255
    chin = int(round((c["chin_hi"] - top) / s)) if "chin_hi" in c else None
    return out, chin


def head_top(a):
    """First row that is at least 9 px wide (thin spear tips, plumes and topknots don't count)."""
    return int(np.argmax((a[..., 3] > 0).sum(axis=1) >= 9))


def fit_height(a, chin, target, top=None):
    """Same height for everyone without touching the face: the head (rows down to the chin) keeps its size, only the
    body below the chin is resampled so head top -> feet = target rows (feet stay on the baseline)."""
    top = head_top(a) if top is None else top
    head = chin - top + 1
    body_old = FEET - chin
    body_new = target - head
    out = np.zeros_like(a)
    shift = (FEET - target + 1) - top  # new head top row - old head top row
    for y in range(0, chin + 1):
        if 0 <= y + shift < N:
            out[y + shift] = a[y]
    for i in range(body_new):
        src = chin + 1 + min(body_old - 1, int(i * body_old / body_new))
        out[FEET - body_new + 1 + i] = a[src]
    return out


def stray(a):
    """Remove stray edge pixels only: opaque pixels with at most one opaque 8-neighbour."""
    op = a[..., 3] > 0
    nb = ndimage.convolve(op.astype(int), np.ones((3, 3), int), mode="constant") - op
    a = a.copy()
    a[op & (nb <= 1)] = 0
    return a


def skin_mask(a):
    r, g, b = (a[..., i].astype(int) for i in range(3))
    warm = (r >= 150) & (g >= 100) & (b >= 70) & (r > g) & (g >= b) & (r - b >= 25)
    pale = (r >= 200) & (g >= 175) & (b >= 155) & (r >= g) & (g >= b) & (r - b >= 8)
    return (a[..., 3] > 0) & (warm | pale)


def tint(rgb, tier, lift):
    r, g, b = (float(v) for v in rgb)
    L = 0.299 * r + 0.587 * g + 0.114 * b
    L = min(245.0, lift + L * (255 - lift) / 255)  # dark clothes one step lighter (stay apart from the outline)
    t = TIER_TINT[tier]
    if t is None:
        return (int(L), int(L), int(L))
    rr, gg, bb = colorsys.hls_to_rgb(t[0] / 360, min(0.92, L / 255), t[1])
    return (int(rr * 255), int(gg * 255), int(bb * 255))


def recolor(a, c, tier):
    """Clothing / gear pixels -> tier color. Protected: skin, the keep boxes (face with eyes, weapons, hands, horse coat),
    dark hair in the hair boxes and the outline-dark pixels."""
    a = a.copy()
    sk = skin_mask(a)
    inside = lambda x, y, boxes: any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in boxes)
    for y in range(N):
        for x in range(N):
            if not a[y, x, 3] or inside(x, y, c.get("keep", [])):
                continue
            px = a[y, x, :3]
            _, l, s = colorsys.rgb_to_hls(*(int(v) / 255 for v in px))
            if inside(x, y, c.get("force", [])):
                a[y, x, :3] = tint(px, tier, c.get("lift", 40))
                continue
            if sk[y, x] or l < 0.16:  # skin, outline-dark
                continue
            h = colorsys.rgb_to_hls(*(int(v) / 255 for v in px))[0] * 360
            if 8 <= h <= 45 and s > 0.28 and inside(x, y, c.get("wood", [])):
                continue  # wood, leather, horse coat stay natural
            if l < 0.32 and s < 0.5 and inside(x, y, c.get("hair", [])):  # dark, dull = hair (dark dyed cloth is saturated)
                continue
            a[y, x, :3] = tint(px, tier, c.get("lift", 40))
    return a


def dark_eyes(a, c):
    """Irises dark brown / near-black like sword_0: blue / teal / green iris pixels in the face box get a dark brown of
    proportional lightness; highlights (very light) stay. Also the optional "scarf" box: near-white cloth -> mid grey."""
    a = a.copy()
    face = c.get("keep", [[0, 0, -1, -1]])[0]
    for y in range(N):
        for x in range(N):
            if not a[y, x, 3]:
                continue
            h, l, s = colorsys.rgb_to_hls(*(int(v) / 255 for v in a[y, x, :3]))
            x0, y0, x1, y1 = face
            if x0 <= x <= x1 and y0 <= y <= y1 and 140 <= h * 360 <= 270 and s > 0.2 and l < 0.8:
                rr, gg, bb = colorsys.hls_to_rgb(22 / 360, 0.1 + l * 0.3, 0.45)
                a[y, x, :3] = (int(rr * 255), int(gg * 255), int(bb * 255))
            for sx0, sy0, sx1, sy1 in c.get("scarf", []):
                px = a[y, x, :3].astype(int)
                if sx0 <= x <= sx1 and sy0 <= y <= sy1 and px.min() > 180 and px.max() - px.min() < 30:  # near-white cloth
                    g = int(l * 255 * 0.72)
                    a[y, x, :3] = (g, g, int(g * 1.02))
    return a


def sheet(rows, path, scales=(1, 4)):
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 13)
    blocks = []
    for k in scales:
        cw = N * k
        gap = 40 if k == 1 else 16
        label_w = 120
        im = Image.new("RGB", (label_w + len(ORDER) * (cw + gap), len(rows) * (cw + 26) + 6), (58, 82, 62))
        d = ImageDraw.Draw(im)
        for r, (title, sprites) in enumerate(rows):
            y = 4 + r * (cw + 26)
            d.text((6, y + cw // 2), title, fill=(255, 255, 255), font=font, anchor="lm")
            for i, u in enumerate(ORDER):
                x = label_w + i * (cw + gap)
                for row, col in ((10, (255, 210, 80)), (FEET + 1, (255, 110, 110))):
                    if sprites[u].shape[0] == N:
                        d.line((x - 4, y + row * k, x + cw + 4, y + row * k), fill=col)
                spr = Image.fromarray(sprites[u], "RGBA")
                spr = spr.resize((spr.width * k, spr.height * k), Image.NEAREST)
                im.paste(spr, (x + (cw - spr.width) // 2, y + cw - spr.height), spr)
                d.text((x + cw / 2, y + cw + 4), NAMES[u], fill=(230, 230, 230), font=font, anchor="ma")
        blocks.append(im)
    W = max(b.width for b in blocks)
    out = Image.new("RGB", (W, sum(b.height for b in blocks) + 30), (58, 82, 62))
    ImageDraw.Draw(out).text((8, 7), "레퍼런스 5종: v1 원본 (48px) vs 수정본 v5 (64px, AI 음영·눈 유지, 일반 등급 무채색) · 노랑 = 머리 위 기준, 빨강 = 발 기준선 · 위 1x, 아래 4x", fill=(255, 255, 255), font=font)
    y = 28
    for b in blocks:
        out.paste(b, (0, y))
        y += b.height
    out.save(path)


def main():
    cfg = json.load(open(os.path.join(HERE, "v4.json"), encoding="utf-8"))
    raw_only = "raw" in sys.argv
    sprites = {}
    for u in ORDER:
        a, chin = downscale(cfg[u])
        a = stray(a)
        if cfg[u].get("height") and chin is not None and not os.environ.get("NOFIT"):
            a = fit_height(a, chin, cfg[u]["height"], cfg[u].get("top"))
        Image.fromarray(a, "RGBA").save(os.path.join(HERE, f"raw_{u}.png"))
        if not raw_only:
            a = recolor(a, cfg[u], 0)
            a = dark_eyes(a, cfg[u])
            Image.fromarray(a, "RGBA").save(os.path.join(HERE, f"ref_{u}.png"))
        sprites[u] = a
    if raw_only:
        return
    v1 = {u: np.asarray(Image.open(os.path.join(REF, "v1", f"ref_{u}.png")).convert("RGBA")) for u in ORDER}
    sheet([("v1 원본", v1), ("수정본 (회색)", sprites)], os.path.join(HERE, "v1_vs_v4.png"))
    for u, a in sprites.items():
        ys, xs = np.where(a[..., 3] > 0)
        print(u, "rows", ys.min(), ys.max(), "colors", len(np.unique(a[a[..., 3] > 0][:, :3], axis=0)))


if __name__ == "__main__":
    main()
