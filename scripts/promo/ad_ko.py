# Korean 1-minute ad (1920x1080, 30 fps): composites the rec_ko.cjs captures frame by frame (crops / pushes, brush
# captions in KCC안중근체 with Yuji Boku hanja behind, flashes on the music's hits, the logo end card) and pipes them
# to ffmpeg; music: Rise of Spirit (Alexandr Zhelanov, CC-BY 3.0, credited on the end card) from 13 s, so its hits
# land on the cuts (9.5 swell, 14.5 full, 29.75 hit = the 4인 climax, 54.25 last hit = the logo).
# py -3.13 scripts/promo/ad_ko.py [--preview]  -> store/videos/ad_ko/ad_ko_60s.mp4
import bisect, json, math, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FF = r"C:\Users\myhof\AppData\Local\Programs\Python\Python313\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
ROOT = "D:/ai-game/samguk-td/"
RAW = ROOT + "store/videos/ad_ko/raw/"
OUT = ROOT + "store/videos/ad_ko/"
BRUSH = ROOT + "art/fonts/src/KCCAhnjunggeun(Windows용).ttf"
HANJA = ROOT + "art/fonts/src/yujiboku_YujiBoku-Regular.ttf"
SANS = ROOT + "art/fonts/src/NotoSansKR-VF.ttf"
MUSIC = ROOT + "src/assets/music/b6_rise_of_spirit.mp3"
W, H, FPS, DUR = 1920, 1080, 30, 60.0
MUSIC_AT = 13.0
PREVIEW = "--preview" in sys.argv

# ---------------------------------------------------------------- sources
_frames = {}


def frame(scene, t):
    if scene not in _frames:
        fr = json.load(open(RAW + scene + "/frames.json"))
        _frames[scene] = ([x[1] for x in fr], [x[0] for x in fr], {})
    ts, names, cache = _frames[scene]
    i = max(0, bisect.bisect_right(ts, t) - 1)
    if i not in cache:
        if len(cache) > 40:
            cache.clear()
        cache[i] = Image.open(RAW + scene + "/" + names[i]).convert("RGB")
    return cache[i]


def crop(img, cx, cy, z):
    w, h = W / z, H / z
    x0 = min(max(cx - w / 2, 0), W - w)
    y0 = min(max(cy - h / 2, 0), H - h)
    return img.resize((W, H), Image.LANCZOS, box=(x0, y0, x0 + w, y0 + h))


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


FIELD = (585, 395, 1.75)  # the left (my) field and its loop in the sandbox frames
CARD = (960, 520, 1.22)  # a combo / awakening card in the middle
MID4 = (935, 445)  # the 9 middle cells of the 4-player capture

# clips: (start, end, scene, src_start, speed, crop_from, crop_to)
CLIPS = [
    (4.5, 9.5, "summon", 10.55, 1.0, (960, 540, 1.0), (760, 520, 1.25)),
    (9.5, 12.0, "battle", 1.0, 1.0, CARD, (900, 500, 1.3)),
    (12.0, 14.5, "battle", 4.7, 1.0, (960, 520, 1.15), CARD),
    (14.5, 18.0, "awaken", 2.85, 1.0, (700, 520, 1.3), (760, 540, 1.45)),
    (18.0, 21.5, "battle2", 4.0, 1.0, (585, 395, 1.6), (560, 400, 1.9)),
    (21.5, 24.75, "chibi", 12.7, 1.0, (960, 540, 1.0), (900, 540, 1.12)),
    (24.75, 27.25, "boss50", 6.0, 1.3, FIELD, (585, 395, 1.95)),
    (27.25, 29.75, "chiyou", 8.0, 1.3, FIELD, (585, 395, 1.95)),
    (29.75, 35.0, "coop4", 7.6, 1.0, (960, 540, 1.0), (960, 520, 1.08)),
    (35.0, 40.5, "coop4", 12.85, 1.0, (MID4[0], MID4[1], 1.25), (MID4[0], MID4[1], 1.75)),
    (40.5, 45.0, "coop4", 18.35, 1.0, (960, 520, 1.12), (960, 540, 1.0)),
]
# the 천하를 지켜라 montage: quick flashes of the best moments
MONT = [("summon", 11.2, (760, 520, 1.3)), ("battle", 5.3, CARD), ("awaken", 3.6, (700, 520, 1.4)), ("chibi", 2.0, CARD),
        ("coop4", 20.0, (MID4[0], MID4[1], 1.6)), ("battle", 2.0, CARD), ("chiyou", 11.5, (585, 395, 1.9)), ("chibi", 14.0, (960, 540, 1.05)),
        ("coop4", 15.5, (MID4[0], MID4[1], 1.9)), ("battle2", 7.0, (585, 395, 1.8)), ("coop4", 21.0, (960, 520, 1.15))]
MONT_AT, MONT_STEP = 45.0, 0.5

# ---------------------------------------------------------------- captions
_fonts = {}


def font(path, size):
    k = (path, size)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype(path, size)
    return _fonts[k]


def ink_band(w, h, seed):
    """A rough dry-brush ink smear (RGBA) behind a caption."""
    rng = np.random.default_rng(seed)
    im = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(im)
    for i in range(70):
        x = rng.uniform(0.02, 0.98) * w
        y = h / 2 + rng.normal(0, h * 0.12)
        rx = rng.uniform(0.08, 0.22) * w
        ry = rng.uniform(0.18, 0.34) * h
        d.ellipse((x - rx, y - ry, x + rx, y + ry), fill=int(rng.uniform(150, 235)))
    # bristle streaks
    for i in range(160):
        y = h / 2 + rng.normal(0, h * 0.22)
        x0 = rng.uniform(0, 0.2) * w
        x1 = rng.uniform(0.75, 1.0) * w
        d.line((x0, y, x1, y + rng.normal(0, 3)), fill=int(rng.uniform(60, 200)), width=int(rng.uniform(1, 4)))
    im = im.filter(ImageFilter.GaussianBlur(3))
    a = np.asarray(im).astype(np.float32)
    xs = np.linspace(0, 1, w)
    taper = np.clip(np.minimum(xs / 0.12, (1 - xs) / 0.18), 0, 1) ** 0.7
    a = a * taper[None, :]
    rgba = np.zeros((h, w, 4), np.uint8)
    rgba[..., 0:3] = (14, 8, 6)
    rgba[..., 3] = np.clip(a * 0.92, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def gold_text(text, size, path=BRUSH, stroke=None, colors=((255, 244, 200), (226, 160, 60))):
    f = font(path, size)
    stroke = stroke if stroke is not None else max(3, size // 14)
    l, t, r, b = f.getbbox(text, stroke_width=stroke)
    pad = stroke + 24
    w, h = r - l + pad * 2, b - t + pad * 2
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).text((pad - l, pad - t), text, font=f, fill=255)
    smask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(smask).text((pad - l, pad - t), text, font=f, fill=255, stroke_width=stroke, stroke_fill=255)
    grad = np.zeros((h, w, 3), np.float32)
    k = np.linspace(0, 1, h)[:, None]
    c0, c1 = np.array(colors[0], np.float32), np.array(colors[1], np.float32)
    grad[:] = (c0 * (1 - k) + c1 * k)[:, None, :].reshape(h, 1, 3)
    out = np.zeros((h, w, 4), np.float32)
    shadow = np.asarray(smask.filter(ImageFilter.GaussianBlur(10)), np.float32) / 255
    sm = np.asarray(smask, np.float32) / 255
    m = np.asarray(mask, np.float32) / 255
    a_sh = np.roll(np.roll(shadow, 6, 0), 4, 1) * 0.85
    # shadow, then the dark stroke, then the gold fill
    out[..., 3] = np.maximum(a_sh, sm) * 255
    col = np.zeros((h, w, 3), np.float32) + (20, 10, 6)
    col = col * (1 - m[..., None]) + grad * m[..., None]
    out[..., :3] = col
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def hanja_text(text, size, alpha=0.18, color=(255, 230, 170)):
    f = font(HANJA, size)
    l, t, r, b = f.getbbox(text)
    w, h = r - l + 40, b - t + 40
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).text((20 - l, 20 - t), text, font=f, fill=int(255 * alpha))
    im = Image.new("RGBA", (w, h), color + (0,))
    im.putalpha(m)
    return im


class Caption:
    """A brush caption: an ink band, gold brush letters wiped in left to right, a faint hanja behind."""

    def __init__(self, t0, t1, text, size=110, y=0.80, sub=None, hanja=None, band=True, seed=1, x=0.5):
        self.t0, self.t1, self.y, self.x = t0, t1, y, x
        self.txt = gold_text(text, size)
        self.sub = gold_text(sub, int(size * 0.5), path=SANS, stroke=5, colors=((255, 255, 255), (230, 225, 210))) if sub else None
        self.han = hanja_text(hanja, int(size * 2.6)) if hanja else None
        tw = self.txt.width
        self.band = ink_band(int(tw * 1.45), int(self.txt.height * 1.25), seed) if band else None

    def draw(self, base, t):
        if not (self.t0 <= t < self.t1):
            return
        u = t - self.t0
        out_a = 1.0 if t < self.t1 - 0.3 else max(0.0, (self.t1 - t) / 0.3)
        cx, cy = int(W * self.x), int(H * self.y)
        if self.han:
            ha = ease(u / 0.8) * out_a
            s = 1.0 + 0.04 * u
            im = self.han.resize((int(self.han.width * s), int(self.han.height * s)), Image.BILINEAR)
            paste_alpha(base, im, cx - im.width // 2, cy - im.height // 2 - 20, ha)
        if self.band:
            bw = ease(u / 0.35)
            if bw > 0:
                b = self.band.crop((0, 0, max(1, int(self.band.width * bw)), self.band.height))
                paste_alpha(base, b, cx - self.band.width // 2, cy - self.band.height // 2, out_a)
        # the wipe: a soft edge moving left to right, the letters slightly settling in size
        p = ease((u - 0.08) / 0.55)
        if p <= 0:
            return
        txt = self.txt
        s = 1.0 + 0.06 * (1 - ease(u / 0.6))
        if s != 1.0:
            txt = txt.resize((int(txt.width * s), int(txt.height * s)), Image.BICUBIC)
        a = np.asarray(txt).copy()
        xs = np.arange(a.shape[1])
        edge = p * (a.shape[1] + 80) - 40
        ramp = np.clip((edge - xs) / 40.0, 0, 1)
        a[..., 3] = (a[..., 3] * ramp[None, :]).astype(np.uint8)
        txt = Image.fromarray(a, "RGBA")
        paste_alpha(base, txt, cx - txt.width // 2, cy - txt.height // 2, out_a)
        if self.sub:
            sa = ease((u - 0.45) / 0.35) * out_a
            paste_alpha(base, self.sub, cx - self.sub.width // 2, cy + txt.height // 2 - 6, sa)


def paste_alpha(base, im, x, y, alpha):
    if alpha <= 0:
        return
    if alpha < 1:
        a = np.asarray(im).copy()
        a[..., 3] = (a[..., 3] * alpha).astype(np.uint8)
        im = Image.fromarray(a, "RGBA")
    base.alpha_composite(im, (int(x), int(y)))


CAPS = [
    Caption(0.7, 4.4, "난세가 다시 시작된다", size=124, y=0.52, hanja="亂世", seed=2),
    Caption(5.0, 9.4, "운명의 장수를 불러라", size=100, y=0.84, seed=3),
    Caption(9.6, 14.4, "영웅이 모이면 전설이 깨어난다", size=92, y=0.88, seed=4),
    Caption(14.6, 17.9, "잠든 무기를 깨워라", size=104, y=0.86, hanja="覺醒", seed=5),
    Caption(18.1, 21.4, "위 · 촉 · 오 · 조선 · 일본", size=96, y=0.84, sub="100명이 넘는 영웅", seed=6),
    Caption(21.6, 24.6, "진영을 하나로", size=104, y=0.86, hanja="赤壁", seed=7),
    Caption(24.9, 29.6, "100라운드의 전장", size=108, y=0.82, sub="그리고 최후의 보스", hanja="決戰", seed=8),
    Caption(30.0, 34.8, "넷이 함께 지키는 천하", size=104, y=0.84, hanja="協力", seed=9),
    Caption(38.0, 44.8, "몰려오는 대군을 단숨에", size=104, y=0.84, seed=10),
    Caption(45.1, 50.4, "천하를 지켜라", size=150, y=0.5, hanja="天下", seed=11),
    Caption(51.0, 54.1, "삼국의 영웅들이 기다린다", size=96, y=0.5, band=False, seed=12),
]
FLASH = [9.5, 14.5, 21.5, 29.75, 45.0, 54.25]  # white flashes on the music's hits

# ---------------------------------------------------------------- title / end cards
BG = Image.open(ROOT + "art/ref/gpt-ui/title_bg.png").convert("RGB")
LOGO = Image.open(ROOT + "art/ref/gpt-ui/logo.png").convert("RGBA")
LOGO = LOGO.crop(LOGO.getbbox())


def vignette():
    y, x = np.mgrid[0:H, 0:W]
    d = np.sqrt(((x - W / 2) / (W / 2)) ** 2 + ((y - H / 2) / (H / 2)) ** 2)
    return np.clip(1.15 - 0.55 * d, 0.25, 1.0)[..., None]


VIG = vignette()


def bg_card(t, dark):
    s = 1.0 + 0.02 * t
    img = crop(BG, 960, 540, s)
    a = np.asarray(img, np.float32) * VIG * dark
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


END_MAIN = gold_text("지금 무료로 플레이", 88)
END_SUB = gold_text("웹 · 원스토어", 46, path=SANS, stroke=4, colors=((255, 255, 255), (232, 226, 210)))
CREDIT = Image.new("RGBA", (900, 40), (0, 0, 0, 0))
ImageDraw.Draw(CREDIT).text((900, 20), "Music: Rise of Spirit by Alexandr Zhelanov (CC-BY 3.0)", font=font(SANS, 22), fill=(230, 220, 200, 200), anchor="rm")


def end_card(t):
    u = t - 54.25
    img = bg_card(t - 50.5, 0.55 + 0.25 * ease(u / 0.6)).convert("RGBA")
    s = 1.0 + 0.25 * (1 - ease(u / 0.35)) + 0.015 * u
    lw = int(980 * s)
    lg = LOGO.resize((lw, int(LOGO.height * lw / LOGO.width)), Image.LANCZOS)
    paste_alpha(img, lg, W // 2 - lg.width // 2, 400 - lg.height // 2, ease(u / 0.2))
    paste_alpha(img, END_MAIN, W // 2 - END_MAIN.width // 2, 760, ease((u - 0.9) / 0.5))
    paste_alpha(img, END_SUB, W // 2 - END_SUB.width // 2, 880, ease((u - 1.3) / 0.5))
    paste_alpha(img, CREDIT, W - CREDIT.width - 30, H - 56, ease((u - 1.6) / 0.5))
    return img


# ---------------------------------------------------------------- timeline
def scene_frame(t):
    if t < 4.5:
        return bg_card(t, 0.30 + 0.12 * ease(t / 3)).convert("RGBA")
    for (a, b, sc, s0, sp, c0, c1) in CLIPS:
        if a <= t < b:
            k = ease((t - a) / (b - a))
            c = [c0[i] + (c1[i] - c0[i]) * k for i in range(3)]
            return crop(frame(sc, s0 + (t - a) * sp), *c).convert("RGBA")
    if MONT_AT <= t < MONT_AT + MONT_STEP * len(MONT):
        i = int((t - MONT_AT) / MONT_STEP)
        sc, s0, c = MONT[i]
        u = t - MONT_AT - i * MONT_STEP
        img = crop(frame(sc, s0 + u), c[0], c[1], c[2] * (1 + 0.05 * u))
        a = np.asarray(img, np.float32) * 0.62  # darker: the big caption sits on top
        return Image.fromarray(a.astype(np.uint8)).convert("RGBA")
    if t < 54.25:
        return bg_card(t - 50.5, 0.38).convert("RGBA")
    return end_card(t)


def render(t):
    img = scene_frame(t)
    for c in CAPS:
        c.draw(img, t)
    a = np.asarray(img.convert("RGB"), np.float32)
    for f in FLASH:
        if f <= t < f + 0.25:
            k = 1 - (t - f) / 0.25
            a = a + (255 - a) * (0.85 * k * k)
    # cut fades: in from black at the start, the 4.5 s cut, the end
    if t < 0.6:
        a *= t / 0.6
    if DUR - 0.7 < t:
        a *= max(0.0, (DUR - t) / 0.7)
    return np.clip(a, 0, 255).astype(np.uint8)


def main():
    if PREVIEW:
        for t in [2.5, 7.0, 11.0, 13.2, 16.0, 19.5, 23.0, 26.0, 28.5, 32.0, 37.5, 42.0, 46.2, 52.5, 57.0]:
            Image.fromarray(render(t)).save(OUT + f"tmp/pv_{t:05.2f}.jpg", quality=85)
        return
    vid = OUT + "tmp/video.mp4"
    p = subprocess.Popen([FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                          "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", vid], stdin=subprocess.PIPE)
    n = int(DUR * FPS)
    for i in range(n):
        p.stdin.write(render(i / FPS).tobytes())
        if i % 150 == 0:
            print("frame", i, "/", n, flush=True)
    p.stdin.close()
    p.wait()
    out = OUT + "ad_ko_60s.mp4"
    subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-y", "-i", vid, "-ss", str(MUSIC_AT), "-i", MUSIC,
                    "-filter_complex", f"[1:a]atrim=0:{DUR},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.8,afade=t=out:st={DUR - 1.8}:d=1.8,loudnorm=I=-14:TP=-1.5:LRA=11[a]",
                    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-t", str(DUR), out], check=True)
    print(out)


if __name__ == "__main__":
    main()
