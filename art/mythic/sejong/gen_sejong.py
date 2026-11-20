# 세종대왕 (신화, boss reward only): one Codex image, 4x2 like art/mythic's sheets - 4 takes, top row portraits, bottom
# row field sprites - through codex_batch's own Codex call. Style refs: our own sheets (art/mythic/ref_mythic_b.png: the
# generals' current portraits / sprites; art/mythic/out/raw/mythic_b.png: their mythic versions). Log: log.json.
import datetime, json, os, sys
sys.path.insert(0, r"D:\ai-game\_tools\codex-image")
import codex_batch as cb
from PIL import Image
out = os.path.dirname(os.path.abspath(__file__))
refs = [r"D:\ai-game\samguk-td\art\mythic\ref_mythic_b.png", r"D:\ai-game\samguk-td\art\mythic\out\raw\mythic_b.png"]
prompt = """A 4x2 sheet of eight equal cells (4 columns, 2 rows) of ONE character in four takes: King Sejong the Great of
Joseon as a MYTHIC, divine-tier game character. Each column is one take: top row his PORTRAIT (head and shoulders,
centered, the same framing as the attached sheets' top rows), bottom row the same take as a full-body game FIELD
SPRITE (the same framing, scale and chibi proportions as the attached sheets' bottom rows).
Character: a wise Korean king in his thirties with a neat short black beard and moustache, a calm gentle face; the
red royal dragon robe (gonryongpo) with round gold dragon emblems on chest and shoulders, a jade belt, the black
winged royal hat (ikseongwan); he holds an open book of Hunminjeongeum in one hand and a writing brush in the other.
Mythic: richer gold embroidery, a soft golden halo, glowing golden Hangul letters (like ㄱ ㄴ ㅁ ㅅ ㅇ ㅏ ㅗ) floating and
orbiting around him, divine light from above and a subtle prismatic rainbow sheen on the halo's edge (subtle, not
neon). Vary the pose a little between the four takes (book raised, brush raised, letters swirling).
The attached images are STYLE and FRAMING references only (our game's own art): match their pixel-art rendering, line
weight, shading, level of detail, palette mood and body proportions; do not copy their characters.
Canvas: 1536x1024 px. Background: one flat solid pure #00FF00 over the whole canvas: no cell dividers, no gradient, no
floor, no ground shadow, no scenery, no text, no labels, no border, no watermark. In the bottom row the feet on the same
baseline about 6% above the cell's bottom edge, whole body visible; nothing crosses into another cell. Every figure
faces the viewer's right, slightly top-down three-quarter view. Do not use #00FF00 on the figure, the halo or the letters."""
r = cb.run_codex(prompt, refs, out, None, 900)
rec = {"date": datetime.datetime.now().isoformat(timespec="seconds"), "codex": cb.codex_version(), "prompt": prompt,
       "refs": [{"path": p, "sha256": cb.sha256(p)} for p in refs],
       "image_model": r.get("image_model") or "Codex built-in image_generation (model not reported)", "error": r.get("error"), "limit": r.get("limit")}
if r.get("saved_path") and os.path.exists(r["saved_path"]):
    Image.open(r["saved_path"]).convert("RGB").save(os.path.join(out, "sejong_raw.png"))
    rec["status"] = "done"
json.dump(rec, open(os.path.join(out, "log.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(rec.get("status"), rec.get("error"), rec.get("limit"))
