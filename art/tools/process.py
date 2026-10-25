"""Clean the chosen FLUX dev renders into game sprites and build the contact sheet.

    python art/tools/process.py
Input:  art/raw/soldiers/final_<id>_00001_.png
Output: art/sprites/soldiers/<id>.png (48 px tall, 24 colors) and art/sprites/soldiers/_sheet.png
Per-sprite options in prompts/soldiers.json: "cleanup" (extra pixel_cleanup flags), "lines" (hand-drawn 1-px fixes),
"erase" (pixel rectangles to clear).
Run with ComfyUI's embedded python (has numpy/Pillow/scipy).
"""
import glob, json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ART, "raw", "soldiers")
OUT = os.path.join(ART, "sprites", "soldiers")
CLEANUP = r"D:\ai-game\_tools\pixel\pixel_cleanup.py"
SOLDIERS = json.load(open(os.path.join(ART, "prompts", "soldiers.json"), encoding="utf-8"))
SCALE = 4
COLS = 5


def draw_line(path, x0, y0, x1, y1, color, mode="over"):
    """Hand fix on the final sprite: a 1-px line (Bresenham). mode "under" only fills empty pixels."""
    im = Image.open(path).convert("RGBA")
    px = im.load()
    rgb = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
    dx, dy = abs(x1 - x0), -abs(y1 - y0)
    sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
    err = dx + dy
    while True:
        if 0 <= x0 < im.width and 0 <= y0 < im.height and (mode == "over" or px[x0, y0][3] == 0):
            px[x0, y0] = rgb + (255,)
        if x0 == x1 and y0 == y1:
            break
        e2 = 2 * err
        if e2 >= dy:
            err += dy
            x0 += sx
        if e2 <= dx:
            err += dx
            y0 += sy
    im.save(path)


def erase_rect(path, x0, y0, x1, y1):
    """Hand fix: make a pixel rectangle (inclusive) transparent."""
    im = Image.open(path).convert("RGBA")
    px = im.load()
    for y in range(y0, min(y1, im.height - 1) + 1):
        for x in range(x0, min(x1, im.width - 1) + 1):
            px[x, y] = (0, 0, 0, 0)
    im.save(path)


def main():
    os.makedirs(OUT, exist_ok=True)
    done = []
    for sid in SOLDIERS:
        finals = sorted(glob.glob(os.path.join(RAW, f"final_{sid}_*.png")))
        if not finals:
            print("missing", sid)
            continue
        dst = os.path.join(OUT, f"{sid}.png")
        subprocess.run([sys.executable, CLEANUP, finals[-1], dst, "--height", "48", "--colors", "24", *SOLDIERS[sid].get("cleanup", [])], check=True)
        for line in SOLDIERS[sid].get("lines", []):
            draw_line(dst, *line)
        for rect in SOLDIERS[sid].get("erase", []):
            erase_rect(dst, *rect)
        done.append(sid)

    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 16)
    imgs = {sid: Image.open(os.path.join(OUT, f"{sid}.png")) for sid in done}
    cw = max(i.width for i in imgs.values()) * SCALE + 16
    ch = 48 * SCALE + 30
    rows = (len(done) + COLS - 1) // COLS
    sheet = Image.new("RGBA", (cw * COLS, ch * rows), (58, 82, 62, 255))
    d = ImageDraw.Draw(sheet)
    for i, sid in enumerate(done):
        im = imgs[sid].resize((imgs[sid].width * SCALE, imgs[sid].height * SCALE), Image.NEAREST)
        x, y = (i % COLS) * cw, (i // COLS) * ch
        sheet.alpha_composite(im, (x + (cw - im.width) // 2, y + 24))
        d.text((x + 6, y + 2), f"{sid} {SOLDIERS[sid]['name']}", fill=(255, 255, 255, 255), font=font)
    sheet.save(os.path.join(OUT, "_sheet.png"))
    print("sheet", os.path.join(OUT, "_sheet.png"))


if __name__ == "__main__":
    main()
