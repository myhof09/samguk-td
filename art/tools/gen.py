"""Soldier sprite generation on the shared ComfyUI (http://127.0.0.1:8188).

Run with ComfyUI's embedded python (std lib only here):
    python art/tools/gen.py bench                 # speed/quality test of variants
    python art/tools/gen.py draft [ids...]        # FLUX schnell, 4 steps, batch 4, all queued at once
    python art/tools/gen.py final id:index ...    # FLUX dev img2img from the chosen draft
Results are copied from ComfyUI's output folder into art/raw/soldiers/.
"""
import json, os, sys, time, urllib.request, uuid

URL = "http://127.0.0.1:8188"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # art/
COMFY_OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
RAW = os.path.join(ROOT, "raw", "soldiers")
STYLE = open(os.path.join(ROOT, "prompts", "style_base.txt"), encoding="utf-8").read().strip()
SOLDIERS = json.load(open(os.path.join(ROOT, "prompts", "soldiers.json"), encoding="utf-8"))

DRAFT_SEED = int(os.environ.get("DRAFT_SEED", "1000"))
SIZE = 512


def post(path, body):
    req = urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))


def get(path):
    return json.load(urllib.request.urlopen(URL + path))


def upload(path):
    boundary = uuid.uuid4().hex
    data = open(path, "rb").read()
    name = os.path.basename(path)
    body = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{name}\"\r\n"
            f"Content-Type: image/png\r\n\r\n").encode() + data + (
        f"\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"subfolder\"\r\n\r\nsamguk-td\r\n"
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{boundary}--\r\n").encode()
    req = urllib.request.Request(URL + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={boundary}"})
    r = json.load(urllib.request.urlopen(req))
    return f"{r['subfolder']}/{r['name']}" if r.get("subfolder") else r["name"]


def prompt_for(sid):
    return f"{STYLE}, {SOLDIERS[sid]['prompt']}"


def workflow(text, seed, prefix, unet="flux1-schnell-Q4_K_S.gguf", steps=4, batch=1, guidance=3.5,
             lora=None, cache=False, init_image=None, denoise=1.0, width=None, height=None):
    g = {
        "1": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": unet}},
        "2": {"class_type": "DualCLIPLoader", "inputs": {"clip_name1": "clip_l.safetensors",
                                                         "clip_name2": "t5xxl_fp8_e4m3fn.safetensors", "type": "flux"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "ae.safetensors"}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": text}},
        "5": {"class_type": "FluxGuidance", "inputs": {"conditioning": ["4", 0], "guidance": guidance}},
        "6": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["4", 0]}},
        "7": {"class_type": "EmptySD3LatentImage", "inputs": {"width": width or SIZE, "height": height or SIZE, "batch_size": batch}},
        "9": {"class_type": "VAEDecode", "inputs": {"samples": ["8", 0], "vae": ["3", 0]}},
        "13": {"class_type": "SaveImage", "inputs": {"images": ["9", 0], "filename_prefix": prefix}},
    }
    model = ["1", 0]
    if lora:
        g["20"] = {"class_type": "LoraLoaderModelOnly", "inputs": {"model": model, "lora_name": lora, "strength_model": 1.0}}
        model = ["20", 0]
    if cache:
        g["21"] = {"class_type": "EasyCache", "inputs": {"model": model, "reuse_threshold": 0.2, "start_percent": 0.15,
                                                         "end_percent": 0.95, "verbose": False}}
        model = ["21", 0]
    latent = ["7", 0]
    if init_image:
        g["30"] = {"class_type": "LoadImage", "inputs": {"image": init_image}}
        g["31"] = {"class_type": "VAEEncode", "inputs": {"pixels": ["30", 0], "vae": ["3", 0]}}
        latent = ["31", 0]
        del g["7"]
    g["8"] = {"class_type": "KSampler", "inputs": {"model": model, "positive": ["5", 0], "negative": ["6", 0],
                                                   "latent_image": latent, "seed": seed, "steps": steps, "cfg": 1.0,
                                                   "sampler_name": "euler", "scheduler": "simple", "denoise": denoise}}
    return g


def run_all(jobs, out_dir=None):
    """jobs: list of (name, workflow). Queue all at once, then wait; returns {name: (files, seconds)}."""
    out_dir = out_dir or RAW
    ids = {}
    t_queue = time.time()
    for name, g in jobs:
        ids[post("/prompt", {"prompt": g})["prompt_id"]] = name
    done, results, last = set(), {}, t_queue
    while len(done) < len(ids):
        time.sleep(1.0)
        for pid, name in ids.items():
            if pid in done:
                continue
            h = get("/history/" + pid)
            if pid not in h:
                continue
            done.add(pid)
            st = h[pid].get("status", {})
            if st.get("status_str") != "success":
                print("FAILED", name, [m for m in st.get("messages", []) if m[0] == "execution_error"])
            files = []
            for o in h[pid]["outputs"].values():
                for i in o.get("images", []):
                    src = os.path.join(COMFY_OUT, i["subfolder"], i["filename"])
                    os.makedirs(out_dir, exist_ok=True)
                    dst = os.path.join(out_dir, i["filename"])
                    with open(src, "rb") as f, open(dst, "wb") as w:
                        w.write(f.read())
                    files.append(dst)
            now = time.time()
            results[name] = (files, round(now - last, 1))
            print(f"{name}: {len(files)} img, {now - last:.1f}s since previous", flush=True)
            last = now
    print(f"total {time.time() - t_queue:.1f}s for {len(jobs)} jobs")
    return results


def main():
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == "bench":
        sid = args[0] if args else "spear_0"
        t = prompt_for(sid)
        dev = "flux1-dev-Q4_K_S.gguf"
        run_all([
            ("warmup_schnell_b4", workflow(t, 1, f"samguk-td/bench_schnell_{sid}", batch=4)),
            ("schnell_b4", workflow(t, 2, f"samguk-td/bench_schnell2_{sid}", batch=4)),
            ("dev14", workflow(t, 2, f"samguk-td/bench_dev14_{sid}", unet=dev, steps=14)),
            ("dev14_easycache", workflow(t, 2, f"samguk-td/bench_dev14cache_{sid}", unet=dev, steps=14, cache=True)),
            ("dev8_turbo", workflow(t, 2, f"samguk-td/bench_dev8turbo_{sid}", unet=dev, steps=8, lora="FLUX.1-Turbo-Alpha.safetensors")),
        ])
    elif cmd == "draft":
        ids = args or list(SOLDIERS)
        run_all([(sid, workflow(prompt_for(sid), DRAFT_SEED, f"samguk-td/draft_{sid}", batch=4)) for sid in ids])
    elif cmd == "final":
        # args like spear_0:2  (draft image index 1..4); optional env FINAL_LORA / FINAL_CACHE / FINAL_STEPS
        steps = int(os.environ.get("FINAL_STEPS", "14"))
        lora = os.environ.get("FINAL_LORA") or None
        cache = os.environ.get("FINAL_CACHE") == "1"
        denoise = float(os.environ.get("FINAL_DENOISE", "0.5"))
        jobs = []
        for a in args:
            sid, idx = a.split(":")
            src = os.path.join(RAW, f"draft_{sid}_{int(idx):05d}_.png")
            img = upload(src)
            jobs.append((sid, workflow(prompt_for(sid), DRAFT_SEED, f"samguk-td/final_{sid}", unet="flux1-dev-Q4_K_S.gguf",
                                       steps=steps, lora=lora, cache=cache, init_image=img, denoise=denoise)))
        run_all(jobs)


if __name__ == "__main__":
    main()
