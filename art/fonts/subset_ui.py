"""The UI font of the lobby and its windows: Pretendard (Kil Hyung-jin, SIL OFL 1.1, github.com/orioncactus/pretendard;
the variable TTF from the npm package goes in art/fonts/src/, not committed), subset and - Pretendard is a Reserved Font
Name - renamed "Samguk Sans". Two files, picked by the browser per character (unicode-range in src/style.css):
  ui-latin.woff2   Latin, digits, punctuation, symbols (preloaded: every first screen has them)
  ui-hangul.woff2  the Hangul of every Korean text in src/ and the 2,350 common syllables (KS X 1001: nicknames)
The weight axis stays, 400 - 800 (one file, every weight the UI uses). zh / ja: no CJK ideographs here - those come from the CJK font after it.
    PYTHONIOENCODING=utf-8 py -3.13 art/fonts/subset_ui.py"""
import glob, json, os, string
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = os.path.join(HERE, "src", "PretendardVariable.ttf")
OUT = os.path.join(ROOT, "src", "assets", "fonts")
NAME = "Samguk Sans"


def is_hangul(c):
    o = ord(c)
    return 0xAC00 <= o <= 0xD7A3 or 0x1100 <= o <= 0x11FF or 0x3130 <= o <= 0x318F


def used_chars():
    s = set(string.printable)
    s.update(chr(c) for c in range(0xA0, 0x100))  # Latin-1
    s.update("·•–—…“”‘’′″‹›«»€₩™©®°±×÷→←↑↓↔▲▼◀▶△▽★☆●○◆◇■□✓✔✕✗♪↻⏮⏭")
    for p in glob.glob(os.path.join(ROOT, "src", "**", "*.ts"), recursive=True):
        s.update(open(p, encoding="utf-8").read())
    for p in glob.glob(os.path.join(ROOT, "src", "i18n", "lang", "*.json")) + glob.glob(os.path.join(ROOT, "src", "data", "*.json")):
        d = json.load(open(p, encoding="utf-8"))
        s.update(json.dumps(d, ensure_ascii=False))
    for o in range(0xAC00, 0xD7A4):  # the 2,350 common syllables
        c = chr(o)
        try:
            if len(c.encode("euc-kr")) == 2:  # (Python spells the others as 8-byte jamo sequences)
                s.add(c)
        except UnicodeEncodeError:
            pass
    return s


def build(chars, out):
    f = TTFont(SRC)
    have = set(f.getBestCmap())
    keep = sorted(ord(c) for c in chars if ord(c) in have)
    opt = subset.Options()
    opt.flavor = "woff2"
    opt.layout_features = ["*"]
    opt.name_IDs = ["*"]
    opt.notdef_outline = True
    sub = subset.Subsetter(opt)
    sub.populate(unicodes=keep)
    sub.subset(f)
    f = instancer.instantiateVariableFont(f, {"wght": (400, 800)})  # (the UI's weights: regular .. extra bold)
    # Reserved Font Name: the subset carries its own name
    for rec in f["name"].names:
        if rec.nameID in (1, 3, 4, 6, 16, 21):
            v = rec.toUnicode().replace("Pretendard Variable", NAME).replace("PretendardVariable", NAME.replace(" ", "")).replace("Pretendard", NAME)
            rec.string = v
    f.flavor = "woff2"
    f.save(out)
    print(os.path.basename(out), len(keep), "chars", os.path.getsize(out) // 1024, "KB")
    return keep


def main():
    chars = used_chars()
    hangul = {c for c in chars if is_hangul(c)}
    other = {c for c in chars if not is_hangul(c) and ord(c) < 0x3000}
    build(other, os.path.join(OUT, "ui-latin.woff2"))
    build(hangul, os.path.join(OUT, "ui-hangul.woff2"))


if __name__ == "__main__":
    main()
