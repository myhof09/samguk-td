"""Map art (batch 2) on the shared ComfyUI. Run with ComfyUI's embedded python.

    python art/tools/genmap.py draft [ids...]      FLUX schnell, 4 steps, batch 4 per id, all queued at once
    python art/tools/genmap.py final id:N ...      FLUX dev img2img (0.5) from draft N, 14 steps, EasyCache
    python art/tools/genmap.py variant src dst "extra prompt" denoise   dev img2img of a final (castle states)
Prompts: art/prompts/map.json. Results: art/raw/map/.
"""
import json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen  # noqa: E402  (shared ComfyUI helpers)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "raw", "map")
P = json.load(open(os.path.join(ROOT, "prompts", "map.json"), encoding="utf-8"))
DEV = "flux1-dev-Q4_K_S.gguf"


def prompt(mid):
    item = P[mid]
    if item["kind"] == "texture":
        return f"{P['_texture_style']}, {P['_texture']}, {item['prompt']}"
    if item["kind"] == "object":
        return f"{P['_style']}, {P['_object']}, {item['prompt']}"
    return f"{item['prompt']}, no text, no letters, no logo"


def size(mid):
    item = P[mid]
    return item.get("w", 512), item.get("hh", 512)


def main():
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == "draft":
        ids = args or [k for k in P if not k.startswith("_")]
        jobs = []
        for mid in ids:
            w, h = size(mid)
            jobs.append((mid, gen.workflow(prompt(mid), 2000, f"samguk-td/map/draft_{mid}", batch=4, width=w, height=h)))
        gen.run_all(jobs, RAW)
    elif cmd == "final":
        jobs = []
        for a in args:
            mid, idx = a.split(":")
            w, h = size(mid)
            img = gen.upload(os.path.join(RAW, f"draft_{mid}_{int(idx):05d}_.png"))
            jobs.append((mid, gen.workflow(prompt(mid), 2000, f"samguk-td/map/final_{mid}", unet=DEV, steps=14, cache=True,
                                           init_image=img, denoise=0.5, width=w, height=h)))
        gen.run_all(jobs, RAW)
    elif cmd == "variant":
        jobs = []
        for spec in args:
            src, dst, extra, denoise = spec.split("|")
            mid = src.split(":")[0]
            img = gen.upload(os.path.join(RAW, src.split(":")[1]))
            jobs.append((dst, gen.workflow(f"{prompt(mid)}, {extra}", 3000, f"samguk-td/map/final_{dst}", unet=DEV, steps=14,
                                           cache=True, init_image=img, denoise=float(denoise))))
        gen.run_all(jobs, RAW)


if __name__ == "__main__":
    main()
