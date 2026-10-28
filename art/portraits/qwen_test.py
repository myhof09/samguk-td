"""Qwen-Image test (nothing here is used by the game): chibi portrait icons on the shared ComfyUI, the settings of
ComfyUI's official templates (image_qwen_Image_2512 / image_qwen_image_edit_2511) with fewer steps.
    python qwen_test.py gen [n]                 Qwen-Image 2512, words only: 관우, seeds 1..n -> test/qwen/guanyu_<seed>.png
    python qwen_test.py edit <pick.png> <id>    Qwen-Image-Edit 2511, image 1 = the pick (style + framing) -> test/qwen/<id>.png
    python qwen_test.py sheet <a.png> ...       the portraits side by side -> test/qwen/sheet.png
Env STEPS (30), SIZE (1024). Prints the time of every image and ComfyUI's peak VRAM.
"""
import json, os, shutil, sys, time, urllib.request, uuid
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "test", "qwen")
URL = "http://127.0.0.1:8188"
COMFY_OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
STEPS, SIZE = int(os.environ.get("STEPS", 30)), int(os.environ.get("SIZE", 1024))

STYLE = ("A clean chibi game portrait icon: bust from the chest up, facing the viewer straight on, big round head, big "
         "expressive eyes, thick clean black outlines, flat bright colors with simple cel shading, centered inside a square "
         "frame with a thin golden border and a plain soft single-color background. Mobile game character icon, crisp "
         "vector-like lines, no text.")
GUANYU = ("The character is Guan Yu, the legendary Three Kingdoms general: a long flowing black beard down to the chest, "
          "red face, narrow phoenix eyes with thick eyebrows, green headscarf and green robe over dark armor, calm dignified "
          "expression. ")
EDIT = ("Draw a new character in exactly the same style and framing as image 1: same chibi proportions, same head size and "
        "position, same bust crop, same front view, same thick clean black outlines, same flat bright colors and cel "
        "shading, same square golden frame, same plain background color. Replace only the character: {who} Nothing of "
        "Guan Yu remains (no long black beard, no green headscarf, no green robe).")
WHO = {
    "zhangfei": "Zhang Fei, the fierce Three Kingdoms general: wild bristly black beard like a tiger's whiskers, round "
                "glaring eyes, thick eyebrows, tanned skin, black armor with a dark scarf, a wide open angry shout.",
    "caocao": "Cao Cao, the Three Kingdoms warlord: neat short black mustache and small goatee, sharp clever eyes with a "
              "slight sly smile, dark blue and black robes with gold trim, a black official's hat (guan).",
}
NEG = "低分辨率，低画质，肢体畸形，手指畸形，画面过饱和，蜡像感，人脸无细节，过度光滑，画面具有AI感。构图混乱。文字模糊，扭曲, text, watermark, realistic, photo"


def post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def upload(path):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{os.path.basename(path)}\"\r\nContent-Type: image/png\r\n\r\n").encode() \
        + open(path, "rb").read() + f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={b}"})))["name"]


def common(unet):
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": unet, "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_2.5_vl_7b_fp8_scaled.safetensors", "type": "qwen_image"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "qwen_image_vae.safetensors"}},
        "4": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["1", 0], "shift": 3.1}},
        "10": {"class_type": "VAEDecode", "inputs": {"samples": ["9", 0], "vae": ["3", 0]}},
    }


def gen_graph(seed):
    g = common("qwen_image_2512_fp8_e4m3fn.safetensors")
    g.update({
        "5": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": GUANYU + STYLE}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": NEG}},
        "7": {"class_type": "EmptySD3LatentImage", "inputs": {"width": SIZE, "height": SIZE, "batch_size": 1}},
        "9": {"class_type": "KSampler", "inputs": {"model": ["4", 0], "positive": ["5", 0], "negative": ["6", 0], "latent_image": ["7", 0],
                                                   "seed": seed, "steps": STEPS, "cfg": 4.0, "sampler_name": "euler",
                                                   "scheduler": "simple", "denoise": 1.0}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": "qwen/guanyu"}},
    })
    return g


def edit_graph(ref, uid, seed=1):
    g = common("qwen_image_edit_2511_fp8mixed.safetensors")
    g.update({
        "20": {"class_type": "LoadImage", "inputs": {"image": upload(ref)}},
        "21": {"class_type": "FluxKontextImageScale", "inputs": {"image": ["20", 0]}},
        "8": {"class_type": "CFGNorm", "inputs": {"model": ["4", 0], "strength": 1.0}},
        "5": {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {"clip": ["2", 0], "vae": ["3", 0], "image1": ["21", 0],
                                                                      "prompt": EDIT.format(who=WHO[uid])}},
        "6": {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {"clip": ["2", 0], "vae": ["3", 0], "image1": ["21", 0], "prompt": ""}},
        "12": {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {"conditioning": ["5", 0], "reference_latents_method": "index_timestep_zero"}},
        "13": {"class_type": "FluxKontextMultiReferenceLatentMethod", "inputs": {"conditioning": ["6", 0], "reference_latents_method": "index_timestep_zero"}},
        "7": {"class_type": "VAEEncode", "inputs": {"pixels": ["21", 0], "vae": ["3", 0]}},
        "9": {"class_type": "KSampler", "inputs": {"model": ["8", 0], "positive": ["12", 0], "negative": ["13", 0], "latent_image": ["7", 0],
                                                   "seed": seed, "steps": STEPS, "cfg": 3.0, "sampler_name": "euler",
                                                   "scheduler": "simple", "denoise": 1.0}},
        "11": {"class_type": "SaveImage", "inputs": {"images": ["10", 0], "filename_prefix": f"qwen/{uid}"}},
    })
    return g


def run(g, dst):
    t0 = time.time()
    pid = post("/prompt", {"prompt": g})["prompt_id"]
    while True:
        time.sleep(2)
        h = json.load(urllib.request.urlopen(f"{URL}/history/{pid}"))
        if pid in h:
            break
    st = h[pid].get("status", {})
    if st.get("status_str") != "success":
        sys.exit(f"failed: {json.dumps(st)[:2000]}")
    i = [i for o in h[pid]["outputs"].values() for i in o.get("images", [])][0]
    shutil.copy(os.path.join(COMFY_OUT, i["subfolder"], i["filename"]), dst)
    print(f"{os.path.basename(dst)}: {time.time() - t0:.0f} s", flush=True)


def sheet(paths):
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 22)
    names = {"guanyu": "관우 (Qwen-Image)", "zhangfei": "장비 (Edit)", "caocao": "조조 (Edit)"}
    c = 384
    im = Image.new("RGB", (len(paths) * (c + 16) + 16, c + 56), (40, 40, 44))
    d = ImageDraw.Draw(im)
    for j, p in enumerate(paths):
        x = 16 + j * (c + 16)
        im.paste(Image.open(p).convert("RGB").resize((c, c), Image.LANCZOS), (x, 16))
        key = next((k for k in names if os.path.basename(p).startswith(k)), "")
        d.text((x + c / 2, c + 26), names.get(key, os.path.basename(p)), fill=(235, 235, 235), font=font, anchor="ma")
    im.save(os.path.join(OUT, "sheet.png"))


def main():
    os.makedirs(OUT, exist_ok=True)
    cmd = sys.argv[1]
    if cmd == "gen":
        for seed in range(1, int(sys.argv[2]) + 1 if len(sys.argv) > 2 else 9):
            run(gen_graph(seed), os.path.join(OUT, f"guanyu_{seed}.png"))
    elif cmd == "edit":
        run(edit_graph(sys.argv[2], sys.argv[3]), os.path.join(OUT, f"{sys.argv[3]}.png"))
    elif cmd == "sheet":
        sheet(sys.argv[2:])


if __name__ == "__main__":
    main()
