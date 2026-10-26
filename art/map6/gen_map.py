"""Map v6 asset generation on the shared ComfyUI (same pipeline as the approved soldiers).
    python gen_map.py draft <id> ...            props: Animagine XL 4.0 Opt + pixel LoRA, batch 4
                                                tiles: SDXL base + pixel LoRA texture, batch 4
    python gen_map.py repixel <id>:<n> ...      props: SDXL base + pixel LoRA img2img (0.55) of draft n, batch 2
    python gen_map.py variant <file> <name> <denoise> <extra tags>   img2img of a picked render (castle damage states)
Outputs: raw/<id>_draft_NNNNN_.png, raw/<id>_px_NNNNN_.png
"""
import json, os, sys, time, urllib.request, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
URL = "http://127.0.0.1:8188"
OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
A = json.load(open(os.path.join(HERE, "assets.json"), encoding="utf-8"))
SEED = int(os.environ.get("SEED", "3001"))

ANI_POS = ("{tags}, pixel art, white background, simple background, isolated object, centered, full object visible, "
           "masterpiece, high score, great score, absurdres")
ANI_NEG = ("1girl, 1boy, person, human, character, text, signature, watermark, cropped, worst quality, low quality, low score, "
           "bad score, average score, blurry, scenery background, multiple objects, floating island, platform, pedestal, ground base, grass base, christmas, star, ornament, snow")
PX_POS = ("pixel art, game asset sprite, {tags}, clean dark outline, flat colors, soft shading lit from the top-left, "
          "plain white background")
PX_NEG = "realistic, photo, 3d render, blurry, text, watermark, person, character, gradient background"
TILE_POS = ("pixel art, seamless tileable texture, top-down view, {prompt}, flat even lighting, no objects, no border, "
            "game ground tile, fills the whole image")
TILE_NEG = "perspective, horizon, sky, frame, border, vignette, text, watermark, person, building, realistic, photo, blurry"


def post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def upload(path):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{os.path.basename(path)}\"\r\nContent-Type: image/png\r\n\r\n").encode() \
        + open(path, "rb").read() + f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={b}"})))["name"]


def wf(ckpt, pos, neg, prefix, batch, sampler, sched, cfg, steps, init=None, denoise=1.0):
    g = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ckpt}},
        "2": {"class_type": "LoraLoader", "inputs": {"model": ["1", 0], "clip": ["1", 1], "lora_name": "pixel-art-xl.safetensors",
                                                     "strength_model": 1.0, "strength_clip": 1.0}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": pos}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": neg}},
        "8": {"class_type": "EmptyLatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": batch}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["1", 2]}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": prefix}},
    }
    latent = ["8", 0]
    if init:
        g["20"] = {"class_type": "LoadImage", "inputs": {"image": init}}
        g["21"] = {"class_type": "VAEEncode", "inputs": {"pixels": ["20", 0], "vae": ["1", 2]}}
        g["22"] = {"class_type": "RepeatLatentBatch", "inputs": {"samples": ["21", 0], "amount": batch}}
        latent = ["22", 0]
        del g["8"]
    g["9"] = {"class_type": "KSampler", "inputs": {"model": ["2", 0], "positive": ["3", 0], "negative": ["4", 0], "latent_image": latent,
                                                   "seed": SEED, "steps": steps, "cfg": cfg, "sampler_name": sampler, "scheduler": sched,
                                                   "denoise": denoise}}
    return g


def run(g, label):
    t0 = time.time()
    pid = post("/prompt", {"prompt": g})["prompt_id"]
    while True:
        time.sleep(1)
        h = json.load(urllib.request.urlopen(f"{URL}/history/{pid}"))
        if pid in h:
            break
    os.makedirs(RAW, exist_ok=True)
    files = []
    for o in h[pid]["outputs"].values():
        for i in o.get("images", []):
            with open(os.path.join(OUT, i["subfolder"], i["filename"]), "rb") as f, open(os.path.join(RAW, i["filename"]), "wb") as w:
                w.write(f.read())
            files.append(i["filename"])
    print(label, h[pid].get("status", {}).get("status_str"), f"{time.time() - t0:.0f}s", files, flush=True)


def main():
    cmd = sys.argv[1]
    for arg in sys.argv[2:]:
        if cmd == "draft":
            a = A[arg]
            if a["kind"] == "prop":
                run(wf("animagine-xl-4.0-opt.safetensors", ANI_POS.format(tags=a["tags"]), ANI_NEG, f"map6/{arg}_draft", 4,
                       "euler_ancestral", "normal", 5.0, 28), arg)
            else:
                run(wf("sd_xl_base_1.0.safetensors", TILE_POS.format(prompt=a["prompt"]), TILE_NEG + (", " + a["neg"] if "neg" in a else ""), f"map6/{arg}_draft", 4,
                       "dpmpp_2m", "karras", 6.0, 25), arg)
        elif cmd == "sdraft":  # props Animagine keeps zooming into: SDXL base + pixel LoRA txt2img
            run(wf("sd_xl_base_1.0.safetensors", PX_POS.format(tags=A[arg]["tags"]) + ", isolated, whole object in frame", PX_NEG + ", cropped",
                   f"map6/{arg}_draft", 4, "dpmpp_2m", "karras", 6.0, 30), arg)
        elif cmd == "repixel":
            uid, n = arg.split(":")
            src = os.path.join(RAW, f"{uid}_draft_{int(n):05d}_.png")
            run(wf("sd_xl_base_1.0.safetensors", PX_POS.format(tags=A[uid]["tags"]), PX_NEG, f"map6/{uid}_px", 2,
                   "dpmpp_2m", "karras", 6.0, 30, upload(src), 0.55), arg)
        elif cmd == "variant":
            src, name, den, extra = sys.argv[2:6]
            uid = name.split("_")[0]
            run(wf("sd_xl_base_1.0.safetensors", PX_POS.format(tags=extra + ", " + A[uid]["tags"]), PX_NEG, f"map6/{name}", 2,
                   "dpmpp_2m", "karras", 6.0, 30, upload(os.path.join(RAW, src)), float(den)), name)
            break


if __name__ == "__main__":
    main()
