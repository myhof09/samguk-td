"""Small audio helpers on PyAV + numpy (ComfyUI's embedded python): decode any file to mono float32 at 48 kHz,
encode ogg/opus and mp3."""
import av
import numpy as np

SR = 48000


def load(path, sr=SR):
    """Decode to mono float32 at `sr`."""
    c = av.open(path)
    rs = av.AudioResampler(format="flt", layout="mono", rate=sr)
    out = []
    for frame in c.decode(audio=0):
        for f in rs.resample(frame):
            out.append(f.to_ndarray().reshape(-1))
    for f in rs.resample(None):
        out.append(f.to_ndarray().reshape(-1))
    c.close()
    return np.concatenate(out).astype(np.float32) if out else np.zeros(0, np.float32)


def onset(a, thr=0.02):
    """First sample above thr * peak."""
    p = np.max(np.abs(a)) if len(a) else 0
    idx = np.nonzero(np.abs(a) > thr * p)[0] if p else []
    return int(idx[0]) if len(idx) else 0


def encode(a, path, codec, bitrate, sr=SR, channels=1):
    """a: float32 mono (or (2, n) stereo) in [-1, 1]."""
    a = np.atleast_2d(a.astype(np.float32))
    c = av.open(path, "w")
    s = c.add_stream(codec, rate=sr)
    s.bit_rate = bitrate
    s.layout = "mono" if channels == 1 else "stereo"
    frame_n = 960 if codec == "libopus" else 1152
    fmt = "flt" if codec == "libopus" else "fltp"
    for i in range(0, a.shape[1], frame_n):
        chunk = a[:, i:i + frame_n]
        if chunk.shape[1] < frame_n:
            chunk = np.pad(chunk, ((0, 0), (0, frame_n - chunk.shape[1])))
        if fmt == "flt":
            f = av.AudioFrame.from_ndarray(chunk.T.reshape(1, -1).copy(), format="flt", layout=s.layout)
        else:
            f = av.AudioFrame.from_ndarray(chunk.copy(), format="fltp", layout=s.layout)
        f.sample_rate = sr
        f.pts = i
        for p in s.encode(f):
            c.mux(p)
    for p in s.encode(None):
        c.mux(p)
    c.close()
