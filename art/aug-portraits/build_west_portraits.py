"""증강 개인 Western archers: portraits cut from their pixel characters (west/src/<id>.png) exactly as the existing ones
(art/portraits/build_portraits.py: the anime face detector's box, the same face size FACE_H and eye line EYE_Y, 144 px
WebP, transparent; the frame is CSS) -> west/portraits/<id>.webp, and west/portraits_check.png: the pick screen's
grid (the existing 20 + the 10 new, names under each). Nothing in the game.
    D:/ai-game/_tools/anime-face/venv/Scripts/python.exe build_west_portraits.py
"""
import os, sys
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, 'art', 'portraits'))
import build_portraits as bp  # noqa: E402
from detect_faces import TOOL, detect  # noqa: E402

WEST = ['robinhood', 'tell', 'odysseus', 'teucer', 'paris', 'philoctetes', 'atalanta', 'penthesilea', 'arash', 'egil']
KO_WEST = ['로빈 후드', '빌헬름 텔', '오디세우스', '테우크로스', '파리스', '필록테테스', '아탈란테', '펜테실레이아', '아라시', '에길']
OLD = [('황충', 'huangzhong'), ('하후연', 'xiahouyuan'), ('태사자', 'taishici'), ('엄안', 'yanyan'), ('손상향', 'sunshangxiang'),
       ('장임', 'zhangren'), ('황조', 'huangzu'), ('김시민', 'gimsimin'), ('이억기', 'yieokgi'), ('변이중', 'byeonijung'),
       ('사이카 마고이치', 'magoichi'), ('황월영', 'huangyueying'), ('아케치 미쓰히데', 'mitsuhide'), ('손책', 'sunce'), ('손권', 'sunquan'),
       ('이성계', 'yiseonggye'), ('주유', 'zhouyu'), ('이순신', 'yisunsin'), ('오다 노부나가', 'nobunaga'), ('육항', 'lukang')]


def main():
    sess = ort.InferenceSession(os.path.join(TOOL, 'model.onnx'), providers=['CPUExecutionProvider'])
    out = os.path.join(HERE, 'west', 'portraits')
    os.makedirs(out, exist_ok=True)
    for gid in WEST:
        src = os.path.join(HERE, 'west', 'src', gid + '.png')
        boxes = detect(sess, src)
        strong = [b for b in boxes if b[4] >= boxes[0][4] * 0.5]
        bp.MANUAL[os.path.basename(src)] = min(strong, key=lambda b: b[1])[:4]  # the highest strong face (as detect_faces.py)
        bp.portrait(src, gid).save(os.path.join(out, gid + '.webp'), 'WEBP', quality=88, method=6)
        print(gid, 'face', [round(v) for v in bp.MANUAL[os.path.basename(src)]])
    # the pick grid: tiles as the 증강 개인 pick screen (dark face, gold line, name under the portrait), 10 a row
    tiles = [(n, os.path.join(ROOT, 'src', 'assets', 'portraits', g + '.webp'), False) for n, g in OLD]
    tiles += [(n, os.path.join(out, g + '.webp'), True) for n, g in zip(KO_WEST, WEST)]
    TW, TH, G = 132, 164, 8
    sheet = Image.new('RGB', (10 * (TW + G) + G, 3 * (TH + G) + G + 30), (14, 10, 6))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype('C:/Windows/Fonts/malgunbd.ttf', 15)
    d.text((G, 6), '중국 · 해동 · 일본 (기존 20)  /  서양 (새 10, 셋째 줄)', font=font, fill=(255, 233, 176))
    for k, (name, path, new) in enumerate(tiles):
        x, y = G + (k % 10) * (TW + G), 30 + G + (k // 10) * (TH + G)
        d.rounded_rectangle((x, y, x + TW, y + TH), 5, fill=(43, 33, 24), outline=(233, 192, 106) if new else (150, 120, 70))
        p = Image.open(path).convert('RGBA').resize((TW - 8, TW - 8), Image.LANCZOS)
        bg = Image.new('RGBA', p.size, (30, 22, 16, 255))
        bg.alpha_composite(p)
        sheet.paste(bg.convert('RGB'), (x + 4, y + 4))
        tw = d.textlength(name, font=font)
        d.text((x + (TW - tw) / 2, y + TW + 4), name, font=font, fill=(255, 255, 255))
    sheet.save(os.path.join(HERE, 'west', 'portraits_check.png'))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
