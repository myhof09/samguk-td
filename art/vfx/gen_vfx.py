"""Effect sprites for the game VFX on the shared ComfyUI: SDXL base + Pixel Art XL LoRA, black background.
    python gen_vfx.py <id> ...   (all ids when none) -> raw/<id>_NNNNN_.png, batch 2. Env SEED (default 9101).
"""
import json, os, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
URL = "http://127.0.0.1:8188"
OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
FX = json.load(open(os.path.join(HERE, "fx.json"), encoding="utf-8"))
SEED = int(os.environ.get("SEED", "9101"))
POS = ("pixel art, 2D game skill effect sprite, {p}, glowing, vivid, centered, isolated, pure black background, "
       "no character, no text")
NEG = ("person, character, face, text, watermark, letters, frame, border, white background, gray background, realistic, photo, 3d, blurry, "
       "sword, hilt, handle, weapon, bricks, wall, ground texture, pattern background, frame, rounded rectangle, card, starfield")


def post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def wf(uid, p):
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "sd_xl_base_1.0.safetensors"}},
        "2": {"class_type": "LoraLoader", "inputs": {"model": ["1", 0], "clip": ["1", 1], "lora_name": "pixel-art-xl.safetensors",
                                                     "strength_model": 1.0, "strength_clip": 1.0}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": POS.format(p=p)}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": NEG}},
        "8": {"class_type": "EmptyLatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 2}},
        "9": {"class_type": "KSampler", "inputs": {"model": ["2", 0], "positive": ["3", 0], "negative": ["4", 0], "latent_image": ["8", 0],
                                                   "seed": SEED, "steps": 25, "cfg": 6.0, "sampler_name": "dpmpp_2m", "scheduler": "karras", "denoise": 1.0}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["1", 2]}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": f"vfx/{uid}"}},
    }


def main():
    ids = sys.argv[1:] or [k for k in FX if not k.startswith("_")]
    os.makedirs(RAW, exist_ok=True)
    for uid in ids:
        t0 = time.time()
        pid = post("/prompt", {"prompt": wf(uid, FX[uid]["p"])})["prompt_id"]
        while True:
            time.sleep(1)
            h = json.load(urllib.request.urlopen(f"{URL}/history/{pid}"))
            if pid in h:
                break
        files = []
        for o in h[pid]["outputs"].values():
            for i in o.get("images", []):
                with open(os.path.join(OUT, i["subfolder"], i["filename"]), "rb") as f, open(os.path.join(RAW, i["filename"]), "wb") as w:
                    w.write(f.read())
                files.append(i["filename"])
        print(uid, h[pid].get("status", {}).get("status_str"), f"{time.time() - t0:.0f}s", files, flush=True)


if __name__ == "__main__":
    main()
