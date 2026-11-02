"""The global edition's English logo ("THREE KINGDOMS" / "RANDOM DEFENSE"), made from the user's own Korean logo
(art/ref/gpt-ui/logo.png) with Qwen-Image-Edit 2511 (the rulebook's tool for text in images): the same dragon, red ribbons,
gold brush lettering and plaque, only the words changed. On the shared ComfyUI (art/portraits/qwen_test.py's graph).
    python logo_en.py gen [seeds...]     -> test/logo_en_<seed>.png   (~9 min each on 8 GB)
    python logo_en.py cut <pick.png>     -> ../ref/gpt-ui/logo_en.png (BiRefNet cutout, the Korean logo's size)
"""
import os, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "portraits"))
import qwen_test as q  # noqa: E402

SRC = os.path.join(HERE, "..", "ref", "gpt-ui", "logo.png")
OUT = os.path.join(HERE, "test")
PROMPT = ("Edit image 1, a fantasy game title logo. Keep everything except the words exactly as it is: the golden dragon, "
          "the dark smoke, the torn red ribbons, the ornate gold-framed red plaque, the composition, the colors and the "
          "lighting. Replace the large golden Korean brush-calligraphy title with the English words \"THREE KINGDOMS\" in "
          "the same style: big bold golden brush-stroke letters with the same gold-leaf texture and dark outline, on two "
          "lines (\"THREE\" above, \"KINGDOMS\" below), filling the same area. Remove the small Chinese characters in "
          "parentheses. On the red plaque replace the Korean text with \"RANDOM DEFENSE\" in the same golden lettering. "
          "Spell every word exactly; no other text.")


def gen(seeds):
    os.makedirs(OUT, exist_ok=True)
    src = Image.open(SRC).convert("RGBA")
    flat = Image.new("RGB", src.size, (0, 0, 0))
    flat.paste(src, mask=src.split()[3])  # (the edit model works on RGB: the logo on black)
    ref = os.path.join(OUT, "logo_ko_black.png")
    flat.save(ref)
    q.EDIT = PROMPT + " {who}"
    q.WHO = {f"logo_en_{s}": "" for s in seeds}
    for s in seeds:
        g = q.edit_graph(ref, f"logo_en_{s}", int(s))
        g["5"]["inputs"]["prompt"] = PROMPT
        q.run(g, os.path.join(OUT, f"logo_en_{s}.png"))


def cut(pick):
    from rembg import new_session, remove
    img = Image.open(pick).convert("RGB")
    out = remove(img, session=new_session("birefnet-general"))
    w, h = Image.open(SRC).size
    out = out.resize((w, round(out.height * w / out.width)), Image.LANCZOS)
    bbox = out.getbbox()
    out = out.crop(bbox)
    canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    k = min(w / out.width, h / out.height, 1.0)
    out = out.resize((round(out.width * k), round(out.height * k)), Image.LANCZOS)
    canvas.paste(out, ((w - out.width) // 2, (h - out.height) // 2), out)
    dst = os.path.join(HERE, "..", "ref", "gpt-ui", "logo_en.png")
    canvas.save(dst)
    print(dst, canvas.size)


if __name__ == "__main__":
    if sys.argv[1] == "gen":
        gen(sys.argv[2:] or ["1", "2"])
    elif sys.argv[1] == "cut":
        cut(sys.argv[2])
