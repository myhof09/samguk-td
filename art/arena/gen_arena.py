"""Arena map asset generation on the shared ComfyUI.
    python gen_arena.py klein <id> ...    FLUX.2 klein 4B multi-reference: images 1-2 = approved unit renders (style only),
                                          batch 4 -> raw/<id>_k_NNNNN_.png
    python gen_arena.py dev <id> ...      FLUX.1 dev (Q4 GGUF), 24 steps, batch 2 -> raw/<id>_d_NNNNN_.png (large textures)
    python gen_arena.py repix <file> <id> SDXL + pixel LoRA img2img (0.35) of a render -> raw/<id>_px_NNNNN_.png
Asset text in assets.json.
"""
import json, os, sys, time, urllib.request, uuid

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
RAW = os.path.join(HERE, "raw")
URL = "http://127.0.0.1:8188"
OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
A = json.load(open(os.path.join(HERE, "assets.json"), encoding="utf-8"))
SEED = int(os.environ.get("SEED", "4101"))
REFS = [os.path.join(ROOT, "art", "ref", "approved", "src", f) for f in ("px_sword_0_00001_.png", "px_spear_0_00003_.png")]

STYLE = ("Pixel art game asset in exactly the pixel art style of images 1 and 2 (the same pixel size, clean dark outline, "
         "soft shading lit from the top-left, the same muted palette). Images 1 and 2 are only a style reference: draw no "
         "people and nothing from them.")
PROP = STYLE + " Draw: {what}. Only this one object, whole object visible and centered, plain white background, no ground, no shadow."
TILE = STYLE + (" Draw a seamless tileable ground texture seen straight from above that fills the whole image edge to edge: "
                "{what}. Flat even lighting, no border, no frame, no objects, no perspective.")
DEV_TILE = ("pixel art, seamless tileable texture, top-down view, {what}, 16-bit game ground tile, flat even lighting, "
            "fills the whole image, no border, no objects")


def post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def upload(path):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{os.path.basename(path)}\"\r\nContent-Type: image/png\r\n\r\n").encode() \
        + open(path, "rb").read() + f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={b}"})))["name"]


def klein(uid):
    a = A[uid]
    text = (TILE if a["kind"] == "tile" else PROP).format(what=a["what"])
    g = {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "flux-2-klein-4b-fp8.safetensors", "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_3_4b.safetensors", "type": "flux2"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae.safetensors"}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": text}},
        "5": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["4", 0]}},
        "8": {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 4}},
        "9": {"class_type": "Flux2Scheduler", "inputs": {"steps": 4, "width": 1024, "height": 1024}},
        "10": {"class_type": "RandomNoise", "inputs": {"noise_seed": SEED}},
        "11": {"class_type": "KSamplerSelect", "inputs": {"sampler_name": "euler"}},
        "14": {"class_type": "VAEDecode", "inputs": {"samples": ["13", 0], "vae": ["3", 0]}},
        "15": {"class_type": "SaveImage", "inputs": {"images": ["14", 0], "filename_prefix": f"arena/{uid}_k"}},
    }
    pos, neg = ["4", 0], ["5", 0]
    for i, r in enumerate(REFS):
        n = 20 + i * 4
        g[str(n)] = {"class_type": "LoadImage", "inputs": {"image": upload(r)}}
        g[str(n + 1)] = {"class_type": "VAEEncode", "inputs": {"pixels": [str(n), 0], "vae": ["3", 0]}}
        g[str(n + 2)] = {"class_type": "ReferenceLatent", "inputs": {"conditioning": pos, "latent": [str(n + 1), 0]}}
        g[str(n + 3)] = {"class_type": "ReferenceLatent", "inputs": {"conditioning": neg, "latent": [str(n + 1), 0]}}
        pos, neg = [str(n + 2), 0], [str(n + 3), 0]
    g["12"] = {"class_type": "CFGGuider", "inputs": {"model": ["1", 0], "positive": pos, "negative": neg, "cfg": 1.0}}
    g["13"] = {"class_type": "SamplerCustomAdvanced", "inputs": {"noise": ["10", 0], "guider": ["12", 0], "sampler": ["11", 0],
                                                                 "sigmas": ["9", 0], "latent_image": ["8", 0]}}
    return g


def dev(uid):
    text = DEV_TILE.format(what=A[uid]["what"])
    return {
        "1": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": "flux1-dev-Q4_K_S.gguf"}},
        "2": {"class_type": "DualCLIPLoader", "inputs": {"clip_name1": "clip_l.safetensors", "clip_name2": "t5xxl_fp8_e4m3fn.safetensors", "type": "flux"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "ae.safetensors"}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": text}},
        "5": {"class_type": "FluxGuidance", "inputs": {"conditioning": ["4", 0], "guidance": 3.5}},
        "6": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["4", 0]}},
        "7": {"class_type": "EmptySD3LatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 2}},
        "8": {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": ["5", 0], "negative": ["6", 0], "latent_image": ["7", 0],
                                                   "seed": SEED, "steps": 24, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0}},
        "9": {"class_type": "VAEDecode", "inputs": {"samples": ["8", 0], "vae": ["3", 0]}},
        "13": {"class_type": "SaveImage", "inputs": {"images": ["9", 0], "filename_prefix": f"arena/{uid}_d"}},
    }


def repix(src, uid, denoise=0.35):
    a = A[uid]
    pos = f"pixel art, game asset, {a['what']}, clean dark outline, flat colors, soft shading lit from the top-left" + (", seamless texture" if a["kind"] == "tile" else ", plain white background")
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "sd_xl_base_1.0.safetensors"}},
        "2": {"class_type": "LoraLoader", "inputs": {"model": ["1", 0], "clip": ["1", 1], "lora_name": "pixel-art-xl.safetensors", "strength_model": 1.0, "strength_clip": 1.0}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": pos}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": "realistic, photo, 3d render, blurry, text, watermark, person"}},
        "20": {"class_type": "LoadImage", "inputs": {"image": upload(os.path.join(RAW, src))}},
        "21": {"class_type": "VAEEncode", "inputs": {"pixels": ["20", 0], "vae": ["1", 2]}},
        "9": {"class_type": "KSampler", "inputs": {"model": ["2", 0], "positive": ["3", 0], "negative": ["4", 0], "latent_image": ["21", 0],
                                                   "seed": SEED, "steps": 30, "cfg": 6.0, "sampler_name": "dpmpp_2m", "scheduler": "karras", "denoise": denoise}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["1", 2]}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": f"arena/{uid}_px"}},
    }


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
    if cmd == "repix":
        run(repix(sys.argv[2], sys.argv[3], float(sys.argv[4]) if len(sys.argv) > 4 else 0.35), sys.argv[3] + " repix")
        return
    for uid in sys.argv[2:]:
        run(klein(uid) if cmd == "klein" else dev(uid), f"{uid} {cmd}")


if __name__ == "__main__":
    main()
