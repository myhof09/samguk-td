"""Title fonts (and the ancient generals' reveal lines), subset to the glyphs the title screen uses (small downloads), written as WOFF to src/assets/fonts/.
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

# every Korean string drawn in the title font: the title screen, window / panel titles, the result head (labels
# change here and in src/game/*.ts together; a missing glyph falls back to the UI font)
KOREAN = (
    "삼국지() "
    # title screen buttons
    "롤캐 계정으로 시작 로그인 / 회원가입 손님으로 출진 랭킹 게임 방법 설정 크레딧"
    # window titles (title.ts, records-ui.ts, credits.ts, manual.ts, result.ts, storage-ui.ts, ui.ts)
    "계정 기록지 명예의 전당 내 기록 도움말 완전 정복 클리어 패배 공동 창고 기록"
    # start screen, 대기실, notices, the rotate hint
    "출진할 방을 고르세요 방 · 인 대전 협동 서버 패치 중 새 버전이 나왔어요 화면을 가로로 돌려 주세요"
    # event cards (src/game/guardfx.ts)
    "악래와 호치! 강동의 호랑이 오호대장군"
    # 진영 통일 banners (src/game/realmfx.ts)
    "진영 통일 천하통일의 패업 한실 부흥 적벽대화 군웅할거 위 촉 오"
)  # digits stay in the UI font (the brush 2 reads like 오)
HANJA = "三國志五虎大將軍"  # the title, the 오호대장군 card
# the kingdoms' flags (src/game/kingdoms.ts): traditional characters, by code point (吳 is U+5433, not 吴 U+5434 nor
# the Japanese 呉 U+5449). Yuji Boku has no U+5433, KCC안중근체 none of them: Noto Sans KR (OFL) at its Black weight.
KINGDOM_HANJA = "魏蜀吳群雄위촉오군조일朝日"  # 魏 蜀 吳 群雄 (2026-11-01: 조 일 朝 日 for 조선 / 일본), and since 2026-10-30 the flags' Korean letters 위 촉 오 군 (the tiles, cards, 도감)


def korean_source():
    kcc = [f for f in glob.glob(os.path.join(SRC, "*")) if f.lower().endswith((".ttf", ".otf")) and ("kcc" in os.path.basename(f).lower() or "안중근" in os.path.basename(f))]
    kcc.sort(key=lambda f: not f.lower().endswith(".ttf"))  # the TTF before the OTF
    if kcc:
        return kcc[0], "KCC안중근체"
    return os.path.join(SRC, "nanumbrushscript_NanumBrushScript-Regular.ttf"), "Nanum Brush Script (임시)"


def ancient_quotes():
    """Korean (names + lines) and 漢文 text of the ancient generals' quotes in config/generalQuotes.ts."""
    import re
    root = os.path.dirname(os.path.dirname(HERE))
    q = open(os.path.join(root, "config", "generalQuotes.ts"), encoding="utf-8").read()
    block = q[q.index("// ancient"):q.index("// legend")]
    ko = "".join(re.findall(r"ko: '([^']*)'", block)) + "조조관우여포주유제갈량"
    han = "".join(re.findall(r"han: '([^']*)'", block))
    return ko, han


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


def duel_fonts():
    """일기토 (src/game/duelview.ts, the 도감's 적장 cards): the banner's 一騎討 and every champion's name in characters
    (config/duel.ts han) in Yuji Boku, the banner's Korean in KCC안중근체. Loaded only when a duel / that tab shows them."""
    import re
    root = os.path.dirname(os.path.dirname(HERE))
    han = "".join(re.findall(r"C\('[a-z]+', '[^']*', '([^']*)'", open(os.path.join(root, "config", "duel.ts"), encoding="utf-8").read()))
    text = "一騎討" + han
    yuji = os.path.join(SRC, "yujiboku_YujiBoku-Regular.ttf")
    missing = [c for c in set(text) if ord(c) not in TTFont(yuji).getBestCmap()]
    print("duel-hanja:", len(set(text)), "glyphs, missing:", "".join(missing) or "none")
    print("duel-hanja.woff", make(yuji, text, "duel-hanja.woff"), "bytes")
    ko, _ = korean_source()
    print("duel-ko.woff", make(ko, "일기토! 대 승리 패배 격파", "duel-ko.woff"), "bytes")


def main():
    if "duel" in os.sys.argv[1:]:
        return duel_fonts()
    ko, ko_name = korean_source()
    print("korean:", ko_name, os.path.basename(ko))
    print("title-ko.woff", make(ko, KOREAN, "title-ko.woff"), "bytes")
    hanja_src = ko if has_all(ko, HANJA) else os.path.join(SRC, "yujiboku_YujiBoku-Regular.ttf")
    print("hanja:", os.path.basename(hanja_src))
    print("title-hanja.woff", make(hanja_src, HANJA, "title-hanja.woff"), "bytes")
    # the ancient generals' reveal lines (src/game/announce.ts): names + Korean line in KCC안중근체, 漢文 in the
    # hanja font (KCC안중근체 if it has every character, else Yuji Boku)
    ko_q, han_q = ancient_quotes()
    print("quote-ko.woff", make(ko, ko_q, "quote-ko.woff"), "bytes")
    han_src = ko if has_all(ko, han_q) else os.path.join(SRC, "yujiboku_YujiBoku-Regular.ttf")
    missing = [c for c in set(han_q) if not c.isspace() and ord(c) not in TTFont(han_src).getBestCmap()]
    print("quote-hanja:", os.path.basename(han_src), "missing:", "".join(missing) or "none")
    print("quote-hanja.woff", make(han_src, han_q, "quote-hanja.woff"), "bytes")
    # the kingdom flags: Noto Sans KR (variable) pinned to Black, then subset
    from fontTools.varLib import instancer
    noto = os.path.join(SRC, "NotoSansKR-VF.ttf")
    assert has_all(noto, KINGDOM_HANJA), "Noto Sans KR lacks a kingdom character"
    black = os.path.join(SRC, "_NotoSansKR-Black.ttf")
    instancer.instantiateVariableFont(TTFont(noto), {"wght": 900}).save(black)
    print("kingdom-hanja.woff", make(black, KINGDOM_HANJA, "kingdom-hanja.woff"), "bytes")  # (the instance stays in src/)


if __name__ == "__main__":
    main()
