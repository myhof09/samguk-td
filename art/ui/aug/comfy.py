"""Tiny ComfyUI client (local, http://127.0.0.1:8188): upload an image, queue a prompt, wait, fetch the images."""
import io, json, time, uuid, urllib.request, urllib.parse

HOST = "http://127.0.0.1:8188"


def upload(png_bytes: bytes, name: str) -> str:
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{name}\"\r\n"
            f"Content-Type: image/png\r\n\r\n").encode() + png_bytes + \
        f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    req = urllib.request.Request(f"{HOST}/upload/image", data=body,
                                 headers={"Content-Type": f"multipart/form-data; boundary={b}"})
    return json.loads(urllib.request.urlopen(req).read())["name"]


def run(workflow: dict, timeout=1800) -> list[bytes]:
    req = urllib.request.Request(f"{HOST}/prompt", data=json.dumps({"prompt": workflow}).encode(),
                                 headers={"Content-Type": "application/json"})
    pid = json.loads(urllib.request.urlopen(req).read())["prompt_id"]
    t0 = time.time()
    while time.time() - t0 < timeout:
        h = json.loads(urllib.request.urlopen(f"{HOST}/history/{pid}").read())
        if pid in h:
            st = h[pid].get("status", {})
            if st.get("status_str") == "error":
                raise RuntimeError(json.dumps(st)[:2000])
            out = []
            for node in h[pid]["outputs"].values():
                for o in node.get("images", []):
                    q = urllib.parse.urlencode({"filename": o["filename"], "subfolder": o["subfolder"], "type": o["type"]})
                    out.append(urllib.request.urlopen(f"{HOST}/view?{q}").read())
            return out
        time.sleep(2)
    raise TimeoutError(pid)


def png(im) -> bytes:
    b = io.BytesIO(); im.save(b, "PNG"); return b.getvalue()
