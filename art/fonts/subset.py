"""Title fonts, subset to the glyphs the title screen uses (small downloads), written as WOFF to src/assets/fonts/.
    python subset.py
"삼국지" and the parentheses of the title, and the title buttons: KCC안중근체 (OFL, 한국저작권위원회) when
art/fonts/src/ holds its file (a *.ttf / *.otf whose name contains "KCC" or "안중근"; the TTF first), else Nanum Brush
Script (OFL) as a stand-in. 三國志: KCC안중근체 if it has all three, else Yuji Boku (OFL, has the traditional 國).
"랜덤타워디펜스" is in the normal UI font.
Sources (not committed, art/fonts/src/): see docs/credits.md.
"""
import glob, os
from fontTools import subset
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "src")
OUT = os.path.join(os.path.dirname(os.path.dirname(HERE)), "src", "assets", "fonts")

# every Korean string the title screen draws in the title font (labels change here and in src/game/title.ts together)
KOREAN = "삼국지() 출진회원가입/로그인기록지게임방법크레딧설정"
HANJA = "三國志"


def korean_source():
    kcc = [f for f in glob.glob(os.path.join(SRC, "*")) if f.lower().endswith((".ttf", ".otf")) and ("kcc" in os.path.basename(f).lower() or "안중근" in os.path.basename(f))]
    kcc.sort(key=lambda f: not f.lower().endswith(".ttf"))  # the TTF before the OTF
    if kcc:
        return kcc[0], "KCC안중근체"
    return os.path.join(SRC, "nanumbrushscript_NanumBrushScript-Regular.ttf"), "Nanum Brush Script (임시)"


def has_all(path, text):
    cmap = TTFont(path).getBestCmap()
    return all(ord(c) in cmap for c in text if not c.isspace())


def make(src, text, name):
    opts = subset.Options()
    opts.flavor = "woff"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]  # keep the copyright / license names (OFL)
    opts.notdef_outline = True
    font = subset.load_font(src, opts)
    sub = subset.Subsetter(opts)
    sub.populate(text="".join(sorted(set(text))))
    sub.subset(font)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name)
    subset.save_font(font, path, opts)
    return os.path.getsize(path)


def main():
    ko, ko_name = korean_source()
    print("korean:", ko_name, os.path.basename(ko))
    print("title-ko.woff", make(ko, KOREAN, "title-ko.woff"), "bytes")
    hanja_src = ko if has_all(ko, HANJA) else os.path.join(SRC, "yujiboku_YujiBoku-Regular.ttf")
    print("hanja:", os.path.basename(hanja_src))
    print("title-hanja.woff", make(hanja_src, HANJA, "title-hanja.woff"), "bytes")


if __name__ == "__main__":
    main()
