"""The 증강 개인 card panel's fonts (src/game/aug-cards.ts, the .augcards block of src/style.css), subset to the glyphs the
card texts and the panel use.
    PYTHONIOENCODING=utf-8 py -3.13 art/fonts/subset_aug.py
Sources (SIL OFL 1.1, not committed: art/fonts/src/): Pretendard (PretendardVariable.ttf, github.com/orioncactus/pretendard)
for Korean / English (renamed Samguk Sans in the subset: Reserved Font Name), Noto Sans SC / Noto Sans JP (NotoSansSC.ttf / NotoSansJP.ttf, github.com/google/fonts) for 简体中文 / 日本語.
Each is pinned to weight 400 (text) and 500 (the card name) -> src/assets/fonts/aug-<ko|zh|ja>-<400|500>.woff2.
ko covers ko + en (src/data/aug-text/ko.json + en.json); zh / ja their own text file. Plus the panel's UI strings (PANEL, and
their catalog translations), ASCII and the number signs. Re-run after the card texts change."""
import json, os, re, string
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "src", "assets", "fonts")
SRC = {"ko": "PretendardVariable.ttf", "zh": "NotoSansSC.ttf", "ja": "NotoSansJP.ttf"}
TEXTS = {"ko": ["ko", "en"], "zh": ["zh"], "ja": ["ja"]}
CATALOG = {"ko": ["en"], "zh": ["zh"], "ja": ["ja"]}
# the Korean UI strings of the card panel (aug-cards.ts / aug-text.ts): their translations come from src/i18n/lang/*.json
PANEL = ["퀘스트", "보상", "리롤", "건너뛰기", "삼고초려: 이번 선택을 건너뜁니다", "원하는 카드: 가질 카드를 하나 고르세요", "카드 이름으로 찾기",
         "불꽃", "서리", "독", "번개", "남은 리롤", "이 카드 다시 뽑기", "실버", "골드", "프리즘", "증강 선택"]
NAME = "Samguk Sans"
# the tag and combo names (the "조합 발견!" banner, the 도감) and the synergy UI's own strings
_CFG = open(os.path.join(ROOT, "config", "augment.ts"), encoding="utf-8").read()
SYN_NAMES = re.findall(r"ko: '([^']+)'", _CFG) + re.findall(r"C\('\w+', '([^']+)'", _CFG) + ["조합 발견!", "조합 도감", "찾은 조합 {0}/{1}"]
EXTRA = string.printable + "·•–—…“”‘’「」『』（）【】《》、。，．：；！？～〜×÷±−→←↑↓▲▼◀▶★☆%"


def chars(key):
    s = set(EXTRA)
    for lang in TEXTS[key]:
        d = json.load(open(os.path.join(ROOT, "src", "data", "aug-text", lang + ".json"), encoding="utf-8"))
        for v in d.values():
            for f in ("name", "quest", "reward"):
                s.update(v.get(f, ""))
    if key == "ko":  # (the built texts of cards not in the file yet: the block names and lines of aug-text.ts)
        s.update("".join(PANEL))
        for f in ("src/game/aug-text.ts", "src/game/aug-nums.ts", "config/augment.ts"):  # (+ the tag / combo names and lines)
            s.update(c for c in open(os.path.join(ROOT, f), encoding="utf-8").read() if "가" <= c <= "힣")
    for lang in CATALOG[key]:
        cat = json.load(open(os.path.join(ROOT, "src", "i18n", "lang", lang + ".json"), encoding="utf-8"))
        for k in PANEL + SYN_NAMES:
            s.update(cat.get(k, ""))
    return "".join(sorted(c for c in s if not c.isspace() or c == " "))


def main():
    os.makedirs(OUT, exist_ok=True)
    for key, f in SRC.items():
        text = chars(key)
        for w in (400, 500):
            font = TTFont(os.path.join(HERE, "src", f))
            font = instancer.instantiateVariableFont(font, {"wght": w})
            tmp = os.path.join(HERE, "src", f"_aug_{key}_{w}.ttf")  # (saved and reloaded: the subsetter needs it in memory)
            font.save(tmp)
            font = TTFont(tmp)
            opts = subset.Options()
            opts.flavor = "woff2"
            opts.layout_features = ["kern", "liga", "locl", "palt"]
            opts.name_IDs = ["*"]
            opts.notdef_outline = True
            sub = subset.Subsetter(opts)
            sub.populate(text=text)
            sub.subset(font)
            path = os.path.join(OUT, f"aug-{key}-{w}.woff2")
            if key == "ko":  # Pretendard's Reserved Font Name: the subset carries its own name (as subset_ui.py: Samguk Sans)
                for rec in font["name"].names:
                    if rec.nameID in (1, 3, 4, 6, 16, 17, 21, 22):
                        rec.string = rec.toUnicode().replace("Pretendard Variable", NAME).replace("PretendardVariable", NAME.replace(" ", "")).replace("Pretendard", NAME)
            subset.save_font(font, path, opts)
            os.remove(tmp)
            cmap = font.getBestCmap()
            miss = "".join(c for c in text if ord(c) not in cmap and not c.isspace())
            print(key, w, len(text), "chars,", os.path.getsize(path), "bytes; missing:", miss[:40])


main()
