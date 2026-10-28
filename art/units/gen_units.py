"""Unit sprites in the approved soldier style, on the shared ComfyUI.
    python gen_units.py klein <id> ...        FLUX.2 klein 4B multi-reference: image 1 = the approved category reference
                                               (art/ref/approved/src), image 2 = the user's concept (generals), batch 4
    python gen_units.py edit <id> <render> "<change>"   klein edit of one render (only the named change), batch 4
    python gen_units.py repix <id>:<n> ...    SDXL base + Pixel Art XL LoRA img2img of klein render n (DENOISE, default 0.4)
Outputs: raw/<id>_k_NNNNN_.png, raw/<id>_px_NNNNN_.png. Env SEED (default 5101).
Soldiers get their cloth drawn in solid magenta: build_units.py recolors exactly those pixels to the tier color.
"""
import json, os, sys, time, urllib.request, uuid
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
RAW = os.path.join(HERE, "raw")
URL = "http://127.0.0.1:8188"
OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
U = json.load(open(os.path.join(HERE, "units.json"), encoding="utf-8"))
REFS = {"sword": "px_sword_0_00001_.png", "spear": "px_spear_0_00003_.png", "cavalry": "px_cavalry_0_00003_.png",
        "bow": "px_bow_0_00004_.png", "strategist": "px_strategist_0_00002_.png"}
SEED = int(os.environ.get("SEED", "5101"))

STYLE = ("same chibi proportions (about 2 heads tall, big round head, small body, short legs), same head size, same body "
         "size, same calm idle standing pose, facing right in 3/4 view, same framing and position in the image, same pixel "
         "size, dark outline and soft shading lit from the top-left, dark brown eyes")
RIDE = " The character rides a horse standing still, exactly like the rider and horse in image 1 (same horse size and pose)."
SOLDIER = ("Image 1 shows a chibi pixel-art soldier. Draw a new soldier in exactly the same pixel art style: {style}. "
           "The new soldier is {look}. All cloth parts (tunic, trousers, sleeves, scarf, cape, sash, headband, hat cloth, "
           "plume) are solid magenta cloth; metal is steel grey, wood and leather are brown, skin is natural. "
           "Weapon small enough to stay fully inside the image. Plain pure white background, single character, full body.")
GENERAL = ("Image 1 is the style reference: a chibi pixel-art soldier. Image 2 is the character design. Draw the character "
           "of image 2 in exactly the pixel art style of image 1: {style}. Take from image 2 only the identity: {look}. "
           "Do not copy image 2's drawing style, proportions or attack pose. Weapon small enough to stay fully inside "
           "the image. Plain pure white background, single character, full body.")
# a general with no concept image (이순신): image 2 is one of OUR OWN finished general renders ("styleref"), used for the
# style only; the character comes from the words alone (no outside image)
GENERAL_WORDS = ("Image 1 is the style reference: a chibi pixel-art soldier. Image 2 is another general from the same game, a "
                 "second style reference for outline, shading, pixel size and face style only: do not copy his identity, "
                 "armor, colors or weapon. Draw a new character in exactly this pixel art style: {style}. The character: "
                 "{look}. Head and everything fully inside the image, nothing cropped. Plain pure white background, single "
                 "scene, full body.")
PX_POS = ("pixel art, chibi game sprite, {look}, clean dark outline, soft shading lit from the top-left, dark brown eyes, "
          "plain white background")
PX_NEG = "realistic, photo, 3d render, blurry, text, watermark, multiple characters, cropped, gradient background"


def post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def upload(path):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{os.path.basename(path)}\"\r\nContent-Type: image/png\r\n\r\n").encode() \
        + open(path, "rb").read() + f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={b}"})))["name"]


def concept_square(name):
    """The concept on white, padded to a square (the file itself stays unchanged)."""
    src = Image.open(os.path.join(ROOT, "art", "generals_src", name)).convert("RGBA")
    s = max(src.size)
    sq = Image.new("RGBA", (s, s), (255, 255, 255, 255))
    sq.alpha_composite(src, ((s - src.width) // 2, (s - src.height) // 2))
    os.makedirs(RAW, exist_ok=True)
    path = os.path.join(RAW, "_concept_" + os.path.splitext(name)[0].encode("ascii", "backslashreplace").decode().replace("\\", "") + ".png")
    sq.convert("RGB").resize((1024, 1024), Image.LANCZOS).save(path)
    return path


def klein(uid, edit=None):
    u = U[uid]
    if edit:  # (render file, change): keep everything else of that render
        refs = [os.path.join(RAW, edit[0])]
        text = (f"Edit image 1: {edit[1]}. Keep everything else exactly the same: the character, face, pose, proportions, "
                "size, framing, pixel art style and the plain white background.")
    else:
        text = (GENERAL if "concept" in u else GENERAL_WORDS if "styleref" in u else SOLDIER).format(style=STYLE, look=u["look"])
        if u["cat"] == "cavalry":
            text += RIDE
        refs = [os.path.join(ROOT, "art", "ref", "approved", "src", "_old", REFS[u["cat"]])]
        if "concept" in u:
            refs.append(concept_square(u["concept"]))
        if "styleref" in u:
            refs.append(os.path.join(RAW, u["styleref"]))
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
        "15": {"class_type": "SaveImage", "inputs": {"images": ["14", 0], "filename_prefix": f"units/{uid}_k"}},
    }
    pos, neg = ["4", 0], ["5", 0]
    for i, r in enumerate(refs):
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


def repix(uid, n):
    src = os.path.join(RAW, f"{uid}_k_{int(n):05d}_.png")
    look = U[uid].get("pxlook", U[uid]["look"]) + (", solid magenta cloth" if "concept" not in U[uid] and "styleref" not in U[uid] else "")
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "sd_xl_base_1.0.safetensors"}},
        "2": {"class_type": "LoraLoader", "inputs": {"model": ["1", 0], "clip": ["1", 1], "lora_name": "pixel-art-xl.safetensors",
                                                     "strength_model": 1.0, "strength_clip": 1.0}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": PX_POS.format(look=look)}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 1], "text": PX_NEG}},
        "20": {"class_type": "LoadImage", "inputs": {"image": upload(src)}},
        "21": {"class_type": "VAEEncode", "inputs": {"pixels": ["20", 0], "vae": ["1", 2]}},
        "22": {"class_type": "RepeatLatentBatch", "inputs": {"samples": ["21", 0], "amount": 2}},
        "9": {"class_type": "KSampler", "inputs": {"model": ["2", 0], "positive": ["3", 0], "negative": ["4", 0], "latent_image": ["22", 0],
                                                   "seed": SEED, "steps": 30, "cfg": 6.0, "sampler_name": "dpmpp_2m", "scheduler": "karras",
                                                   "denoise": float(os.environ.get("DENOISE", "0.4"))}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["1", 2]}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": f"units/{uid}_px"}},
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
    if cmd == "edit":
        run(klein(sys.argv[2], (sys.argv[3], sys.argv[4])), sys.argv[2] + " edit")
        return
    for arg in sys.argv[2:]:
        if cmd == "klein":
            run(klein(arg), arg)
        elif cmd == "repix":
            uid, n = arg.split(":")
            run(repix(uid, n), arg)


if __name__ == "__main__":
    main()
