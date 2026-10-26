"""Scan the music candidates: length, loudness (gated RMS), silent stretches, and which files in a folder are the
same recording (envelope correlation). Prints a table; used to choose files for build_music.py.
    python scan_candidates.py
"""
import glob, os, sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from audiolib import load  # noqa: E402

SR = 8000
AUD = (".ogg", ".mp3", ".wav", ".flac")


def env(a, w=SR // 10):
    n = len(a) // w
    return np.sqrt((a[: n * w].reshape(n, w) ** 2).mean(axis=1) + 1e-12)


def same(e1, e2):
    n = min(len(e1), len(e2))
    if n < 20 or abs(len(e1) - len(e2)) > max(20, 0.03 * max(len(e1), len(e2))):
        return 0.0
    a, b = np.log(e1[:n]), np.log(e2[:n])
    a, b = a - a.mean(), b - b.mean()
    return float((a * b).sum() / (np.sqrt((a * a).sum() * (b * b).sum()) + 1e-9))


for d in sorted(glob.glob(os.path.join(HERE, "candidates", "*", "*"))):
    if not os.path.isdir(d):
        continue
    files = sorted(f for f in os.listdir(d) if f.lower().endswith(AUD))
    if not files:
        continue
    print("==", os.path.relpath(d, os.path.join(HERE, "candidates")))
    envs = {}
    for f in files:
        a = load(os.path.join(d, f), SR)
        e = env(a)
        envs[f] = e
        db = 20 * np.log10(e + 1e-9)
        act = e[db > -40]
        rms = 20 * np.log10(np.sqrt((act ** 2).mean()) + 1e-9) if len(act) else -99
        quiet = db < -45
        gaps, start = [], None
        for i, q in enumerate(list(quiet) + [False]):
            if q and start is None:
                start = i
            elif not q and start is not None:
                if i - start >= 20:
                    gaps.append(f"{start / 10:.0f}-{i / 10:.0f}s")
                start = None
        print(f"   {f:60s} {len(a) / SR:7.1f}s  rms {rms:6.1f} dB  peak {20 * np.log10(np.abs(a).max() + 1e-9):5.1f}  gaps {','.join(gaps) or '-'}")
    for i, f in enumerate(files):
        for g in files[i + 1:]:
            c = same(envs[f], envs[g])
            if c > 0.9:
                print(f"   same recording ({c:.2f}): {f} = {g}")
