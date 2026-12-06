"""Generate the block icon sheets with FLUX.2 klein 4B (local ComfyUI). Hold the squad GPU lock while it runs.

  py -3.13 art/ui/aug/icons/gen_sheets.py [--sheets 0,1] [--seed 1000] [--out D:/ai-game/_art_tests/aug_icons/sheets]

Same prompt prefix, sampler and settings for every sheet (PREFIX / SETTINGS below; the exact workflow of each sheet is
written next to its PNG as <name>.json and to prompts.json here).
"""
import argparse, json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import comfy
from blocks import BLOCKS, ALT

HERE = Path(__file__).resolve().parent
PREFIX = ("A 4x4 grid of 16 separate game ability icons on a plain pure black background, wide black gaps between them, "
          "each icon centred in its own square cell. Style for every icon: bold flat single-colour pure white silhouette, "
          "simple readable shape, subtle inner detail cut out as thin black lines, no colour, no gradient, no glow, no "
          "border, no frame, no text, no numbers, East Asian Three Kingdoms era motifs. ")
SETTINGS = dict(model="flux-2-klein-4b-fp8.safetensors", clip="qwen_3_4b.safetensors", vae="flux2-vae.safetensors",
                size=1024, steps=4, cfg=1.0, sampler="euler", scheduler="simple")
ORD = ["first", "second", "third", "fourth"]


def sheet_prompt(items):
    rows = []
    for r in range(4):
        cells = items[r * 4:(r + 1) * 4]
        if not cells:
            break
        rows.append(f"Row {r + 1}, left to right: " + "; ".join(d for _, d in cells) +
                    ("; an empty black cell" * (4 - len(cells))) + ".")
    return PREFIX + " ".join(rows)


def workflow(prompt, seed, prefix):
    s = SETTINGS
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": s["model"], "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": s["clip"], "type": "flux2"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": s["vae"]}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["2", 0]}},
        "5": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["4", 0]}},
        "6": {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": s["size"], "height": s["size"], "batch_size": 1}},
        "7": {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": ["4", 0], "negative": ["5", 0],
                                                   "latent_image": ["6", 0], "seed": seed, "steps": s["steps"], "cfg": s["cfg"],
                                                   "sampler_name": s["sampler"], "scheduler": s["scheduler"], "denoise": 1.0}},
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["7", 0], "vae": ["3", 0]}},
        "9": {"class_type": "SaveImage", "inputs": {"images": ["8", 0], "filename_prefix": prefix}},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheets", default="")
    ap.add_argument("--seed", type=int, default=1000)
    ap.add_argument("--out", default="D:/ai-game/_art_tests/aug_icons/sheets")
    ap.add_argument("--ids", default="", help="retry: only these block ids, packed into new sheets")
    ap.add_argument("--tag", default="", help="retry sheet name tag, e.g. r1")
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    blocks = BLOCKS
    if a.ids:
        want = a.ids.split(","); d = {**dict(BLOCKS), **ALT}; blocks = [(b, d[b]) for b in want]
    n = (len(blocks) + 15) // 16
    which = [int(x) for x in a.sheets.split(",")] if a.sheets else range(n)
    log = json.loads((HERE / "prompts.json").read_text(encoding="utf-8")) if (HERE / "prompts.json").exists() else {}
    log["settings"] = SETTINGS; log["prefix"] = PREFIX; log.setdefault("sheets", {})
    for i in which:
        items = blocks[i * 16:(i + 1) * 16]
        p = sheet_prompt(items); seed = a.seed + i
        wf = workflow(p, seed, f"aug_icons_{i}")
        img = comfy.run(wf)[0]
        name = f"sheet{a.tag}{i}_s{seed}"
        (out / f"{name}.png").write_bytes(img)
        (out / f"{name}.json").write_text(json.dumps(wf, indent=1), encoding="utf-8")
        log["sheets"][f"{a.tag}{i}"] = {"ids": [b for b, _ in items], "seed": seed, "prompt": p}
        print("sheet", i, "->", out / f"{name}.png", flush=True)
    (HERE / "prompts.json").write_text(json.dumps(log, indent=1, ensure_ascii=False), encoding="utf-8")
    (HERE / "workflow_api.json").write_text(json.dumps(workflow("<PREFIX + rows>", 1000, "aug_icons"), indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
