# 신화 art: the content references for Codex (codex_batch.py sheet, 4x2 upgrade sheets): the current portraits (top row)
# and field sprites (bottom row) of 4 ancients per sheet, on the key green.  py -3.13 art/mythic/build_refs.py
from pathlib import Path
from PIL import Image
ROOT = Path(__file__).resolve().parents[2]
SHEETS = {'mythic_a': ['caocao', 'guanyu', 'lubu', 'xiangyu'], 'mythic_b': ['zhouyu', 'zhugeliang', 'yisunsin', 'nobunaga'],
          'mythic_c': ['kenshin', 'dengai', 'lukang', 'gwanggaeto']}
W, H = 1536, 1024
cw, ch = W // 4, H // 2
for sid, ids in SHEETS.items():
    sheet = Image.new('RGBA', (W, H), (0, 255, 0, 255))
    for c, i in enumerate(ids):
        p = Image.open(ROOT / 'src/assets/portraits' / f'{i}.webp').convert('RGBA').resize((336, 336), Image.LANCZOS)
        sheet.alpha_composite(p, (c * cw + (cw - 336) // 2, (ch - 336) // 2))
        s = Image.open(ROOT / 'art/sprites/generals' / f'{i}.png').convert('RGBA')
        s = s.crop(s.getbbox())
        k = min((cw - 40) / s.width, (ch * 0.86) / s.height)
        s = s.resize((round(s.width * k), round(s.height * k)), Image.LANCZOS)
        sheet.alpha_composite(s, (c * cw + (cw - s.width) // 2, H - round(ch * 0.06) - s.height))
    sheet.convert('RGB').save(Path(__file__).parent / f'ref_{sid}.png')
print('ok')
