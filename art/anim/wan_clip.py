"""Image -> short video with Wan 2.2 TI2V-5B on the shared ComfyUI (test for sprite animation; nothing here is used by
the game). The unit's approved render is cut out (its cached BiRefNet mask), put on plain white with room ahead of it,
and animated; every frame is saved as PNG.
    python wan_clip.py <render.png> "<motion prompt>" [tag]     -> out/<tag>/f_NNNNN_.png, out/<tag>/clip.gif
Env: W, H (832 x 640), LEN frames (49 = 2 s at 24 fps), STEPS (30), CFG (5), SEED (7), DTYPE (fp8_e4m3fn: the 10 GB
fp16 weights cast to fp8 so they fit 8 GB of VRAM), FIG / LEFT (placement), FLF=1 (the same picture as first and last
frame), NEG (negative prompt), NOSTYLE=1 (the prompt as given).
"""
import glob, json, os, shutil, sys, time, urllib.request, uuid
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
URL = "http://127.0.0.1:8188"
COMFY_OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
W, H = int(os.environ.get("W", 832)), int(os.environ.get("H", 640))
LEN = int(os.environ.get("LEN", 49))
STEPS, CFG, SEED = int(os.environ.get("STEPS", 30)), float(os.environ.get("CFG", 5)), int(os.environ.get("SEED", 7))
DTYPE = os.environ.get("DTYPE", "fp8_e4m3fn")
NEG = os.environ.get("NEG") or ("camera movement, zoom, pan, cut, scene change, blurry, smooth 3d render, realistic, photo, extra limbs, extra "
       "weapons, deformed, text, watermark, background details, shadow, ground, low quality")
STYLE = "" if os.environ.get("NOSTYLE") else " Pixel art game sprite, side view, static camera, fixed framing, plain pure white background, no camera movement."


def post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def upload(path):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{os.path.basename(path)}\"\r\nContent-Type: image/png\r\n\r\n").encode() \
        + open(path, "rb").read() + f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={b}"})))["name"]


FIG = float(os.environ.get("FIG", 0.8))  # the figure's height / the frame's height
LEFT = float(os.environ.get("LEFT", 0.06))  # its left edge / the frame's width
FLF = os.environ.get("FLF", "") == "1"  # first + last frame = the same picture (samguk_wan22_flf.py node)


def start_image(render, out):
    """The render's figure (its alpha, or the mask cutout next to it) on white, FIG of the height, its left edge at
    LEFT of the width, the feet near the bottom (the space ahead of it and above is for the weapon)."""
    im = Image.open(render)
    rgb = np.asarray(im.convert("RGB"))
    if im.mode == "RGBA":
        m = np.asarray(im)[..., 3] > 127
    else:
        m = np.asarray(Image.open(os.path.splitext(render)[0] + "_mask.png").convert("L")) > 127
    ys, xs = np.where(m)
    fig = np.where(m[..., None], rgb, 255).astype(np.uint8)[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    fh = int(H * FIG)
    fw = round(fig.shape[1] * fh / fig.shape[0])
    im = Image.new("RGB", (W, H), (255, 255, 255))
    im.paste(Image.fromarray(fig).resize((fw, fh), Image.LANCZOS), (int(W * LEFT), int(H * 0.95) - fh))
    im.save(out)
    return out


def graph(img, prompt, tag):
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "wan2.2_ti2v_5B_fp16.safetensors", "weight_dtype": DTYPE}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": "umt5_xxl_fp8_e4m3fn_scaled.safetensors", "type": "wan"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "wan2.2_vae.safetensors"}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": prompt + STYLE}},
        "5": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": NEG}},
        "6": {"class_type": "LoadImage", "inputs": {"image": upload(img)}},
        "7": ({"class_type": "Wan22FirstLastLatent", "inputs": {"vae": ["3", 0], "width": W, "height": H, "length": LEN,
                                                                "start_image": ["6", 0], "end_image": ["6", 0]}} if FLF else
              {"class_type": "Wan22ImageToVideoLatent", "inputs": {"vae": ["3", 0], "width": W, "height": H, "length": LEN,
                                                                   "batch_size": 1, "start_image": ["6", 0]}}),
        "8": {"class_type": "ModelSamplingSD3", "inputs": {"model": ["1", 0], "shift": 8.0}},
        "9": {"class_type": "KSampler", "inputs": {"model": ["8", 0], "positive": ["4", 0], "negative": ["5", 0], "latent_image": ["7", 0],
                                                   "seed": SEED, "steps": STEPS, "cfg": CFG, "sampler_name": "uni_pc",
                                                   "scheduler": "simple", "denoise": 1.0}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["3", 0]}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": f"anim/{tag}/f"}},
    }


def main():
    render, prompt = sys.argv[1], sys.argv[2]
    tag = sys.argv[3] if len(sys.argv) > 3 else "clip"
    out = os.path.join(HERE, "out", tag)
    os.makedirs(out, exist_ok=True)
    img = start_image(render, os.path.join(out, "start.png"))
    t0 = time.time()
    pid = post("/prompt", {"prompt": graph(img, prompt, tag)})["prompt_id"]
    while True:
        time.sleep(2)
        h = json.load(urllib.request.urlopen(f"{URL}/history/{pid}"))
        if pid in h:
            break
    st = h[pid].get("status", {})
    if st.get("status_str") != "success":
        sys.exit(f"failed: {json.dumps(st)[:2000]}")
    files = [i for o in h[pid]["outputs"].values() for i in o.get("images", [])]
    frames = []
    for i in files:
        dst = os.path.join(out, i["filename"])
        shutil.copy(os.path.join(COMFY_OUT, i["subfolder"], i["filename"]), dst)
        frames.append(Image.open(dst).convert("RGB"))
    frames[0].save(os.path.join(out, "clip.gif"), save_all=True, append_images=frames[1:], duration=1000 // 24, loop=0)
    print(f"{tag}: {len(frames)} frames {W}x{H}, {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
