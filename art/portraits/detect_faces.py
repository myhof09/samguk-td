"""Face boxes of the portrait sources with deepghs/anime_face_detection face_detect_v1.4_n (MIT, YOLOv8 ONNX, in
D:/ai-game/_tools/anime-face with its own venv: onnxruntime, numpy, pillow).
    D:/ai-game/_tools/anime-face/venv/Scripts/python.exe detect_faces.py
Writes art/portraits/faces.json: { "<file name>": [x0, y0, x1, y1, score] } (source px; the best face, the highest one
when several - a rider over his horse), and lists the files with no face.
"""
import json, os, sys
import numpy as np
import onnxruntime as ort
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
TOOL = "D:/ai-game/_tools/anime-face"
THR = json.load(open(os.path.join(TOOL, "threshold.json")))["threshold"]
S = 640


def detect(sess, path):
    im = Image.open(path).convert("RGBA")
    bg = Image.new("RGB", im.size, (255, 255, 255))
    bg.paste(im, (0, 0), im)
    k = S / max(im.size)
    w, h = round(im.width * k), round(im.height * k)
    lb = Image.new("RGB", (S, S), (114, 114, 114))
    ox, oy = (S - w) // 2, (S - h) // 2
    lb.paste(bg.resize((w, h), Image.LANCZOS), (ox, oy))
    x = np.asarray(lb, np.float32).transpose(2, 0, 1)[None] / 255
    out = sess.run(None, {sess.get_inputs()[0].name: x})[0][0]  # (5, N): cx, cy, w, h, score
    out = out.T
    out = out[out[:, 4] >= THR]
    boxes = []
    for cx, cy, bw, bh, sc in sorted(out.tolist(), key=lambda r: -r[4]):
        b = [(cx - bw / 2 - ox) / k, (cy - bh / 2 - oy) / k, (cx + bw / 2 - ox) / k, (cy + bh / 2 - oy) / k, sc]
        if all(_iou(b, c) < 0.4 for c in boxes):
            boxes.append(b)
    return boxes


def _iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    i = ix * iy
    return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i + 1e-9)


def main():
    sess = ort.InferenceSession(os.path.join(TOOL, "model.onnx"), providers=["CPUExecutionProvider"])
    res, miss = {}, []
    for d in ("generals_src", "soldiers_src"):
        for f in sorted(os.listdir(os.path.join(ROOT, "art", d))):
            if not f.endswith("-공격.png"):
                continue
            boxes = detect(sess, os.path.join(ROOT, "art", d, f))
            if not boxes:
                miss.append(f)
                continue
            strong = [b for b in boxes if b[4] >= boxes[0][4] * 0.5]
            res[f] = [round(v, 3) for v in min(strong, key=lambda b: b[1])]  # the highest strong face
            if len(boxes) > 1:
                print(f, "faces:", len(boxes), [round(b[4], 2) for b in boxes])
    json.dump(res, open(os.path.join(HERE, "faces.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("found", len(res), "missing", len(miss), miss)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
