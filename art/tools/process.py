"""Clean the chosen FLUX dev renders into game sprites and build the contact sheet.

    python art/tools/process.py
Input:  art/raw/soldiers/final_<id>_00001_.png
Output: art/sprites/soldiers/<id>.png (48 px tall, 24 colors) and art/sprites/soldiers/_sheet.png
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
