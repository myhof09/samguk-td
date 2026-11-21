"""The Play app's icon from the Codex emblem sheet (2026-11-22; docs/credits.md): no text, one emblem.
    py -3.13 art/appicon/build_appicon.py            -> art/appicon/out/candidates.png (the 4 to pick from)
    py -3.13 art/appicon/build_appicon.py apply d1   -> the chosen one into android/app/src/main/res (adaptive foreground +
                                                         background layers, legacy / round PNGs) and store/play/icon_512.png
The emblems come keyed out of the sheet (D:/ai-game/_art_tests/codex-image/appicon/out/final/<id>.png, codex_batch.py
sheet). The background layer is drawn here: a dark crimson radial gradient with a soft gold glow behind the emblem.
Adaptive icons: 108 dp layers, the launcher shows the middle 72 dp through its mask, so the emblem stays inside the
66 dp safe circle (61% of the layer)."""
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = "D:/ai-game/_art_tests/codex-image/appicon/out/final"
OUT = os.path.join(HERE, "out")
PICKS = ["d1", "d2", "d3", "b4"]
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")
DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}


def background(n):
    """Dark crimson, lighter in the middle, a soft gold glow behind the emblem."""
    img = Image.new("RGB", (n, n))
    px = img.load()
    c = (n - 1) / 2
    for y in range(n):
        for x in range(n):
            d = min(1.0, (((x - c) ** 2 + (y - c) ** 2) ** 0.5) / (n * 0.62))
            t = d * d
            px[x, y] = (round(118 * (1 - t) + 30 * t), round(22 * (1 - t) + 6 * t), round(18 * (1 - t) + 5 * t))
    glow = Image.new("L", (n, n), 0)
    ImageDraw.Draw(glow).ellipse((n * 0.22, n * 0.22, n * 0.78, n * 0.78), fill=150)
    glow = glow.filter(ImageFilter.GaussianBlur(n * 0.09))
    gold = Image.new("RGB", (n, n), (214, 160, 70))
    return Image.composite(gold, img, glow.point(lambda v: v * 0.45))


def foreground(eid, n, share=0.6):
    """The emblem centred on a transparent n x n layer, its larger side `share` of the layer."""
    e = Image.open(os.path.join(SRC, f"{eid}.png")).convert("RGBA")
    e = e.crop(e.getbbox())
    k = n * share / max(e.size)
    e = e.resize((max(1, round(e.width * k)), max(1, round(e.height * k))), Image.LANCZOS)
    layer = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    layer.alpha_composite(e, ((n - e.width) // 2, (n - e.height) // 2))
    return layer


def full(eid, n, share=0.6):
    """Both layers flattened: the 512 store icon, the legacy launcher PNG."""
    img = background(n).convert("RGBA")
    img.alpha_composite(foreground(eid, n, share))
    return img


def mask(img, kind):
    n = img.width
    m = Image.new("L", (n, n), 0)
    d = ImageDraw.Draw(m)
    if kind == "circle":
        d.ellipse((0, 0, n - 1, n - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, n - 1, n - 1), radius=n * 0.3, fill=255)
    out = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    out.paste(img, (0, 0), ImageChops.multiply(m, img.getchannel("A")))
    return out


def launcher(eid, n):
    """What a launcher shows: the middle 72 of 108 dp of both layers."""
    big = full(eid, round(n * 108 / 72), 0.6)
    o = (big.width - n) // 2
    return big.crop((o, o, o + n, o + n))


def candidates():
    os.makedirs(OUT, exist_ok=True)
    cw, ch = 360, 520
    sheet = Image.new("RGB", (cw * len(PICKS) + 20, ch), (34, 30, 28))
    d = ImageDraw.Draw(sheet)
    for i, eid in enumerate(PICKS):
        x = 10 + i * cw
        store = full(eid, 512, 0.68).resize((300, 300), Image.LANCZOS)
        sheet.paste(mask(store, "squircle"), (x + 30, 20), mask(store, "squircle"))
        lx = x + 40
        for kind in ("circle", "squircle"):
            for size in (96, 48):
                ic = mask(launcher(eid, size), kind)
                sheet.paste(ic, (lx, 340 + (96 - size) // 2), ic)
                lx += size + 14
        d.text((x + 30, 460), f"{i + 1}. {eid}   (512 store / 96 + 48 launcher)", fill=(235, 215, 170))
    p = os.path.join(OUT, "candidates.png")
    sheet.save(p)
    print(p)


def apply(eid):
    for k, f in DENS.items():
        d = os.path.join(RES, f"mipmap-{k}")
        os.makedirs(d, exist_ok=True)
        L = round(108 * f)
        foreground(eid, L).save(os.path.join(d, "ic_launcher_foreground.png"))
        background(L).save(os.path.join(d, "ic_launcher_background.png"))
        # themed icons (Android 13+): the emblem's silhouette, one colour (the launcher tints it)
        fg = foreground(eid, L)
        mono = Image.new("RGBA", fg.size, (255, 255, 255, 0))
        mono.putalpha(fg.getchannel("A").point(lambda v: 255 if v > 110 else 0))
        mono.save(os.path.join(d, "ic_launcher_monochrome.png"))
        n = round(48 * f)
        launcher(eid, n).save(os.path.join(d, "ic_launcher.png"))
        mask(launcher(eid, n), "circle").save(os.path.join(d, "ic_launcher_round.png"))
    xml = chr(10).join([
        '<?xml version="1.0" encoding="utf-8"?>',
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
        '    <background android:drawable="@mipmap/ic_launcher_background" />',
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground" />',
        '    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />',
        "</adaptive-icon>",
        "",
    ])
    for name in ("ic_launcher", "ic_launcher_round"):
        open(os.path.join(RES, "mipmap-anydpi-v26", f"{name}.xml"), "w", encoding="utf-8").write(xml)
    store = os.path.join(ROOT, "store", "play")
    os.makedirs(store, exist_ok=True)
    full(eid, 512, 0.68).convert("RGB").save(os.path.join(store, "icon_512.png"))
    print("applied", eid)


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "apply":
        apply(sys.argv[2])
    else:
        candidates()
