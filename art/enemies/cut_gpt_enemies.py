"""Cut the user's GPT enemy / boss sheets (art/ref/gpt-sheets/12..16, made by the user, OK to use) into one picture per
enemy id: the same cutter as the generals (art/units/cut_gpt_sheets.py: BiRefNet, small parts joined to the nearest
character, reading order). Each faction row is sword -> spear -> cavalry -> bow -> strategist; one picture serves both
armor kinds (<id>_s and <id>_a: the game tells the tiers apart by tints and outlines). 진시황 (boss_80) is not on a sheet.
    python cut_gpt_enemies.py      (ComfyUI running)
Writes raw/<id>_cut.png (transparent, the sheet's resolution: build_enemies.py builds from it), raw/<id>_gpt.png
(cutout on white, square) + their mask caches, and picks.json.
"""
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "units"))
from cut_gpt_sheets import characters, sheet_mask  # noqa: E402

SHEETS = os.path.join(ROOT, "art", "ref", "gpt-sheets")
RAW = os.path.join(HERE, "raw")
CATS = ["sword", "spear", "cavalry", "bow", "strategist"]
row = lambda fac: [f"{fac}_{c}" for c in CATS]
PLAN = {
    "12_황건적5_동탁군5.png": row("yellow") + row("dong"),
    "13_원소군5_남만5.png": row("yuan") + row("nanman"),
    "14_오환5_몽고군5.png": row("wuhuan") + row("mongol"),
    "15_병마용5_장각_화웅_동탁_원소.png": row("terracotta") + ["boss_10", "boss_20", "boss_30", "boss_40"],
    "16_맹획_추악_징기스칸.png": ["boss_50", "boss_60", "boss_70"],
}


def main():
    pp = os.path.join(HERE, "picks.json")
    picks = json.load(open(pp, encoding="utf-8"))
    for sheet, ids in PLAN.items():
        path = os.path.join(SHEETS, sheet)
        rgb = np.asarray(Image.open(path).convert("RGB"))
        for uid, (y0, y1, x0, x1, cm) in zip(ids, characters(sheet_mask(path), len(ids))):
            cut = np.dstack([rgb, cm.astype(np.uint8) * 255])[y0:y1 + 1, x0:x1 + 1]
            Image.fromarray(cut, "RGBA").save(os.path.join(RAW, f"{uid}_cut.png"))  # transparent, sheet resolution
            s = int(max(cut.shape[:2]) * 1.15)
            sq = Image.new("RGB", (s, s), (255, 255, 255))
            mk = Image.new("L", (s, s), 0)
            ox, oy = (s - cut.shape[1]) // 2, (s - cut.shape[0]) // 2
            ci = Image.fromarray(cut, "RGBA")
            sq.paste(ci, (ox, oy), ci)
            mk.paste(Image.fromarray(cut[..., 3]), (ox, oy))
            size = 1024 if uid.startswith("boss_") else 768
            sq.resize((size, size), Image.NEAREST).save(os.path.join(RAW, f"{uid}_gpt.png"))
            mk.resize((size, size), Image.NEAREST).save(os.path.join(RAW, f"{uid}_gpt_mask.png"))
            pick = {"file": f"{uid}_gpt.png", "gpt": True, "erode": 1, "keep_pale": True}
            for k in ([uid] if uid.startswith("boss_") else [f"{uid}_s", f"{uid}_a"]):
                picks[k] = pick
        print(sheet, len(ids), "ok")
    json.dump(picks, open(pp, "w", encoding="utf-8"), indent=1, ensure_ascii=False)


if __name__ == "__main__":
    main()
