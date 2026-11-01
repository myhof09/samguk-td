"""CJK fonts of the global edition, subset to the characters its translations use (loaded only for 简体中文 / 日本語).
    PYTHONIOENCODING=utf-8 python art/fonts/subset_global.py
Noto Sans SC / Noto Sans JP (SIL OFL 1.1, github.com/google/fonts ofl/notosanssc, ofl/notosansjp; the variable TTFs go in
art/fonts/src/, not committed): pinned to weight 500 (bold is synthesised), then the characters of src/i18n/lang/<lang>.json (values), the
patch notes' CJK-free English needs none, plus ASCII and the CJK / full-width punctuation -> src/assets/fonts-global/<lang>.woff2.
Re-run after the translations change (test/i18n.test.ts fails when a character is missing from its subset)."""
import json, os, string
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "src", "assets", "fonts-global")
SRC = {"zh": "NotoSansSC.ttf", "ja": "NotoSansJP.ttf"}
EXTRA = string.printable + "·•–—…“”‘’「」『』（）【】《》、。，．：；！？～〜×÷±→←↑↓▲▼◀▶★☆♛✕✔✦❀⚔🐯♪⏮⏭↻◇○●"  # (emoji fall back to the system)


def chars(lang):
    d = json.load(open(os.path.join(ROOT, "src", "i18n", "lang", lang + ".json"), encoding="utf-8"))
    s = set(EXTRA)
    for v in d.values():
        s.update(v)
    # the names of the languages in the menu, the flags' hanja
    s.update("简体中文日本語한국어English魏蜀吳呉群雄朝鮮鲜")
    return "".join(sorted(c for c in s if not c.isspace() or c == " "))


def main():
    os.makedirs(OUT, exist_ok=True)
    for lang, f in SRC.items():
        font = TTFont(os.path.join(HERE, "src", f))
        font = instancer.instantiateVariableFont(font, {"wght": 500})
        tmp = os.path.join(HERE, "src", "_" + lang + "_500.ttf")  # (saved and reloaded: the subsetter needs the glyph variations in memory)
        font.save(tmp)
        font = TTFont(tmp)
        text = chars(lang)
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.layout_features = ["kern", "liga", "locl", "vert", "vrt2", "palt"]
        opts.name_IDs = ["*"]
        opts.notdef_outline = True
        sub = subset.Subsetter(opts)
        sub.populate(text=text)
        sub.subset(font)
        path = os.path.join(OUT, lang + ".woff2")
        subset.save_font(font, path, opts)
        cmap = font.getBestCmap()
        print(lang, len(text), "chars,", os.path.getsize(path), "bytes; missing:", "".join(c for c in text if ord(c) not in cmap and not c.isspace() and ord(c) < 0x2e80 and ord(c) > 0x7f)[:30])


main()
