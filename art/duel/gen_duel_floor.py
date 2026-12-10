# 일기토 arena floor: 3 candidates through codex_batch's own Codex call (the user's ChatGPT login; GPT image,
# user-directed). Style reference: OUR map art only (art/map/gptvs.webp crop). Log: log.json.
import datetime, json, os, sys
sys.path.insert(0, r"D:\ai-game\_tools\codex-image")
import codex_batch as cb
from PIL import Image
out = os.path.dirname(os.path.abspath(__file__))
ref = os.path.join(out, "style_ref.png")
BASE = """A top-down game background (seen straight from above, like the attached map), landscape 1536x1024 px, for a
1-on-1 duel arena in a Three Kingdoms tower-defense game. The whole picture is the arena ground: packed, trampled dirt
of an army camp's duel field, warm brown, with faint footprints and a few small pebbles. In the middle a large ROUND
duel circle (about 70% of the picture's height across) marked by {BORDER}. The CENTER of the circle must stay PLAIN and
LOW-CONTRAST packed dirt (small game characters, health bars and names will be drawn on top and must stay readable):
no strong lines, no symbols, no bright spots inside the circle. Decorations ONLY near the picture's edges and corners
(never inside the circle): tall war banners of two opposing sides (left side crimson red, right side deep blue; plain
cloth, no letters), rows of spear soldiers as dark silhouettes standing along the top and bottom edges, two large war
drums on stands, and three or four torches on poles with small warm flames. Soft even daylight with gentle shadows,
the same lighting and painted, slightly pixel-crisp rendering as the attached map. No text, no letters, no logo, no UI,
no frame. The attached image is a STYLE reference only (OUR game's map): match its rendering, palette and top-down
view; do not copy its layout."""
VARS = {
    "A": "a thick braided rope border laid on low wooden pegs",
    "B": "a low ring of rough grey stones set in the dirt",
    "C": "a low ring of flat stones with a thin rope above it on short posts, the circle's dirt a little lighter than outside",
}
log = os.path.join(out, "log.json")
recs = json.load(open(log, encoding="utf-8")) if os.path.exists(log) else {}
for k, border in VARS.items():
    if recs.get(k, {}).get("status") == "done":
        continue
    prompt = BASE.format(BORDER=border)
    r = cb.run_codex(prompt, [ref], out, None, 900)
    rec = {"date": datetime.datetime.now().isoformat(timespec="seconds"), "codex": cb.codex_version(), "prompt": prompt, "ref": ref,
           "ref_sha256": cb.sha256(ref), "image_model": r.get("image_model") or "Codex built-in image_generation (model not reported)",
           "error": r.get("error"), "limit": r.get("limit"), "source": r.get("saved_path")}
    if r.get("saved_path") and os.path.exists(r["saved_path"]):
        Image.open(r["saved_path"]).convert("RGB").save(os.path.join(out, f"cand_{k}.png"))
        rec["status"] = "done"
    recs[k] = rec
    json.dump(recs, open(log, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(k, rec.get("status"), rec.get("error"), flush=True)
