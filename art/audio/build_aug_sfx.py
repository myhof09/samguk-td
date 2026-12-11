"""증강 개인 SFX: one audio sprite src/assets/audio/augsfx.ogg (Opus) + augsfx.mp3 (fallback) + augsfx.json
{name: [start s, duration s]}, built from the same CC0 packs as build_sfx.py (see docs/credits.md) plus a few tones /
noise sweeps made here with numpy (our own output, no license).
    RAW=<folder with kenney/ and oga/>  python build_aug_sfx.py   (ComfyUI's embedded python: PyAV + numpy)
RAW defaults to this folder, then to the main checkout's art/audio.

Names: shot_a/b (shared base: string twang + whoosh + deep thump), sa_<i> shot accent of AUG_GENERALS[i], h_<family> /
c_<family> hit / crit accent per family (the game pitches them per general), kill, big shapes, ui.
"""
import json, os, sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_sfx as B  # noqa: E402
from audiolib import SR, encode  # noqa: E402

RAW = os.environ.get("RAW") or (HERE if os.path.isdir(os.path.join(HERE, "oga")) else "D:/ai-game/samguk-td/art/audio")
B.HERE = RAW  # build_sfx.src() reads the packs relative to it
OUT = os.path.join(HERE, "..", "..", "src", "assets", "audio")
layer, mix, SW, UI, K = B.layer, B.mix, B.SW, B.UI, B.K
rng = np.random.default_rng(7)
T = lambda s: np.arange(int(s * SR)) / SR  # noqa: E731


def lowpass(a, hz):
    k = np.exp(-2 * np.pi * hz / SR)
    out = np.empty_like(a)
    y = 0.0
    for i, x in enumerate(a):
        y = x + k * (y - x)
        out[i] = y
    return out


def noise(s, hz=None):
    n = rng.standard_normal(int(s * SR)).astype(np.float32)
    return lowpass(n, hz) * 3 if hz else n


def sweep(s, f0, f1, gain=1.0):
    t = T(s)
    ph = 2 * np.pi * np.cumsum(np.linspace(f0, f1, len(t))) / SR
    return (np.sin(ph) * gain).astype(np.float32)


def env(a, attack=0.01, decay=None):
    n = len(a)
    e = np.ones(n, np.float32)
    at = int(attack * SR)
    if at:
        e[:at] = np.linspace(0, 1, at)
    if decay:
        e *= np.exp(-np.arange(n) / (decay * SR)).astype(np.float32)
    return a * e


def wh(s, hz0, hz1, gain=1.0):
    """A noise whoosh: low-passed noise swelling and fading (cutoff glides hz0 -> hz1 in 4 blocks)."""
    n = noise(s)
    parts = []
    for i, h in enumerate(np.linspace(hz0, hz1, 4)):
        c = n[i * len(n) // 4:(i + 1) * len(n) // 4]
        parts.append(lowpass(c, h))
    a = np.concatenate(parts) * 3
    sw = np.sin(np.linspace(0, np.pi, len(a))) ** 1.5
    return (a * sw * gain).astype(np.float32)


def loopable(a, xf=0.06):
    """Cross-fade the tail into the head so it repeats without a click."""
    n = int(xf * SR)
    head, tail = a[:n].copy(), a[-n:].copy()
    out = a[:-n].copy()
    out[:n] = head * np.linspace(0, 1, n) + tail * np.linspace(1, 0, n)
    return out


O = "oga/"
R80 = O + "rpg80/"
S100 = O + "sfx100/"
BANG = O + "bangs/"
imp = lambda n: SW + n  # noqa: E731

# ---- shared base of a shot: string twang + whoosh + deep thump
def shot(variant):
    p = [1.0, 0.9][variant]
    return mix(
        layer(UI + "pluck_001.ogg", pitch=0.8 * p, gain=0.9, dur=0.25),
        layer(O + "whoosh/whoosh2_0.wav", loud=0.25, pitch=1.9 * p, gain=0.55, delay=0.02),
        layer(imp("impactSoft_heavy_000.ogg"), pitch=0.8, gain=0.9, dur=0.18, delay=0.01),
        fade=0.08, peak=0.85,
    )

# ---- per-general accent of the shot (index = AUG_GENERALS order). (path, pitch, gain, delay) layers, ~0.2-0.3 s
ACCENT = [
    ("황충 heavy iron longbow", [(imp("impactMetal_heavy_000.ogg"), 0.7, 0.9, 0), (UI + "pluck_001.ogg", 0.5, 0.8, 0.01)]),
    ("하후연 fast light", [(O + "whoosh/whoosh2_0.wav", 2.4, 0.9, 0), (UI + "pluck_002.ogg", 1.4, 0.6, 0)]),
    ("태사자 ringing", [(imp("impactPlate_light_000.ogg"), 1.0, 0.7, 0), (S100 + "bell_03.ogg", 1.5, 0.35, 0.02)]),
    ("엄안 old oak", [(imp("impactWood_heavy_001.ogg"), 0.8, 0.9, 0), (R80 + "wood_02.ogg", 0.7, 0.5, 0.03)]),
    ("손상향 chime", [(R80 + "item_gem_02.ogg", 1.3, 0.6, 0), (UI + "pluck_002.ogg", 1.6, 0.5, 0)]),
    ("장임 precise tick", [(UI + "tick_001.ogg", 1.0, 0.9, 0), (O + "whoosh/whoosh2_0.wav", 2.8, 0.5, 0.01)]),
    ("황조 tinny rapid", [(imp("impactTin_medium_000.ogg"), 1.3, 0.7, 0), (imp("impactTin_medium_001.ogg"), 1.5, 0.5, 0.07)]),
    ("김시민 조선 horn bow", [(imp("impactWood_medium_002.ogg"), 0.9, 0.8, 0), (R80 + "wood_01.ogg", 0.8, 0.5, 0.02), (UI + "pluck_001.ogg", 0.7, 0.5, 0)]),
    ("이억기 piercing ping", [(imp("impactMetal_light_001.ogg"), 1.5, 0.7, 0), (O + "whoosh/whoosh2_0.wav", 3.0, 0.5, 0)]),
    ("변이중 hand cannon", [(BANG + "shot_02.ogg", 0.9, 0.8, 0), (K + "rpg-audio/**/metalClick.ogg", 0.8, 0.6, 0.04)]),
    ("사이카 일본 yumi + powder", [(imp("impactWood_light_001.ogg"), 1.0, 0.7, 0), (BANG + "bang_05.ogg", 1.4, 0.35, 0.02)]),
    ("황월영 spring trap", [(S100 + "spring_03.ogg", 1.2, 0.7, 0), (UI + "pluck_002.ogg", 1.0, 0.6, 0)]),
    ("아케치 dry click", [(R80 + "item_misc_02.ogg", 1.0, 0.7, 0), (imp("impactWood_light_002.ogg"), 1.2, 0.6, 0.01)]),
    ("손책 blade", [(R80 + "blade_01.ogg", 1.1, 0.7, 0), (UI + "pluck_001.ogg", 1.1, 0.6, 0)]),
    ("손권 soft bell", [(S100 + "bell_02.ogg", 1.3, 0.45, 0), (imp("impactSoft_medium_000.ogg"), 1.0, 0.7, 0)]),
    ("이성계 great bow", [(imp("impactPunch_medium_000.ogg"), 0.6, 0.9, 0), (S100 + "gong_01.ogg", 1.1, 0.25, 0.01), (UI + "pluck_001.ogg", 0.6, 0.6, 0)]),
    ("주유 fire flare hiss", [(R80 + "spell_fire_03.ogg", 1.2, 0.8, 0), ("noise", 0, 0.5, 0)]),
    ("이순신 naval cannon", [(BANG + "cannon_04.ogg", 1.5, 0.7, 0), (R80 + "wood_03.ogg", 0.8, 0.5, 0.02)]),
    ("오다 firearm volley", [(BANG + "shot_01.ogg", 1.1, 0.8, 0), (BANG + "bang_03.ogg", 1.3, 0.35, 0.03)]),
    ("육항 dark rattle", [(R80 + "creature_misc_05.ogg", 0.6, 0.7, 0), (UI + "pluck_001.ogg", 0.7, 0.5, 0)]),
    # the Western legends (2026-12-08)
    ("로빈 후드 yew longbow", [(imp("impactWood_light_000.ogg"), 1.1, 0.8, 0), (UI + "pluck_002.ogg", 1.2, 0.6, 0), (O + "whoosh/whoosh2_0.wav", 2.0, 0.4, 0.01)]),
    ("빌헬름 텔 crossbow latch", [(K + "rpg-audio/**/metalClick.ogg", 1.2, 0.8, 0), (imp("impactMetal_light_002.ogg"), 1.3, 0.6, 0.02)]),
    ("오디세우스 bronze bow", [(imp("impactPlate_medium_000.ogg"), 0.85, 0.8, 0), (UI + "pluck_001.ogg", 0.8, 0.6, 0)]),
    ("테우크로스 quick snap", [(UI + "tick_002.ogg", 1.3, 0.8, 0), (UI + "pluck_002.ogg", 1.7, 0.5, 0)]),
    ("파리스 golden chime", [(S100 + "bell_01.ogg", 1.6, 0.4, 0), (R80 + "item_gem_01.ogg", 1.1, 0.6, 0)]),
    ("필록테테스 hydra hiss", [(R80 + "creature_misc_02.ogg", 1.0, 0.6, 0), ("noise", 0, 0.4, 0), (imp("impactWood_heavy_000.ogg"), 0.9, 0.7, 0)]),
    ("아탈란테 light runner", [(O + "whoosh/whoosh2_0.wav", 2.6, 0.8, 0), (R80 + "item_gem_03.ogg", 1.5, 0.4, 0.02)]),
    ("펜테실레이아 shield clang", [(imp("impactPlate_heavy_000.ogg"), 0.9, 0.8, 0), (R80 + "blade_02.ogg", 0.9, 0.5, 0.02)]),
    ("아라시 sun flare", [(R80 + "spell_01.ogg", 1.3, 0.6, 0), (imp("impactPunch_heavy_000.ogg"), 0.7, 0.8, 0)]),
    ("에길 frost rune", [(S100 + "bell_02.ogg", 0.7, 0.4, 0), (imp("impactGlass_light_000.ogg"), 1.0, 0.7, 0)]),
]


def mix_raw(*ls):
    """Sum without normalising (a shot as the game layers it)."""
    out = np.zeros(max(len(l) for l in ls), np.float32)
    for l in ls:
        out[: len(l)] += l
    return out


def accent(layers):
    ls = []
    for p, pitch, gain, delay in layers:
        if p == "noise":
            ls.append(np.concatenate([np.zeros(int(delay * SR), np.float32), wh(0.28, 6000, 2500, gain)]))
        else:
            ls.append(layer(p, pitch=pitch, gain=gain, delay=delay, dur=0.28))
    return mix(*ls, fade=0.08, peak=0.8)


# ---- hit / crit accents per family (the game pitches them per general)
HIT = {
    "iron": lambda: mix(layer(imp("impactMetal_light_000.ogg"), dur=0.14), layer(imp("impactWood_light_001.ogg"), gain=0.6, dur=0.1), fade=0.04),
    "wood": lambda: mix(layer(imp("impactWood_light_003.ogg"), dur=0.14), layer(imp("impactSoft_medium_001.ogg"), gain=0.6, dur=0.1), fade=0.04),
    "fire": lambda: mix(layer(R80 + "spell_fire_01.ogg", dur=0.2, pitch=1.3), layer(imp("impactWood_light_002.ogg"), gain=0.6, dur=0.1), fade=0.06),
    "gun": lambda: mix(layer(BANG + "bang_07.ogg", dur=0.16, pitch=1.6, gain=0.7), layer(imp("impactWood_light_000.ogg"), gain=0.6, dur=0.1), fade=0.05),
    "bell": lambda: mix(layer(R80 + "item_gem_03.ogg", dur=0.2, pitch=1.1, gain=0.8), layer(imp("impactSoft_medium_002.ogg"), gain=0.6, dur=0.1), fade=0.06),
    "dark": lambda: mix(layer(R80 + "creature_hurt_01.ogg", dur=0.18, pitch=0.8, gain=0.6), layer(imp("impactPunch_medium_001.ogg"), gain=0.8, dur=0.12), fade=0.05),
}
# crit: heavy, crunchy, a short low boom
def crit(extra):
    return lambda: mix(
        layer(imp("impactPunch_heavy_000.ogg"), dur=0.3, pitch=0.9),
        layer(S100 + "hit_02.ogg", dur=0.2, gain=0.7, pitch=0.8),
        extra(),
        np.concatenate([np.zeros(int(0.005 * SR), np.float32), env(sweep(0.32, 90, 38, 0.9), 0.004, 0.09)]),
        fade=0.1, peak=0.9,
    )
CRIT = {
    "iron": crit(lambda: layer(imp("impactMetal_heavy_001.ogg"), dur=0.22, gain=0.7)),
    "wood": crit(lambda: layer(imp("impactWood_heavy_000.ogg"), dur=0.22, gain=0.8)),
    "fire": crit(lambda: layer(R80 + "spell_fire_06.ogg", dur=0.3, gain=0.7)),
    "gun": crit(lambda: layer(BANG + "bang_02.ogg", dur=0.3, gain=0.6, pitch=1.2)),
    "bell": crit(lambda: layer(S100 + "bell_01.ogg", dur=0.4, gain=0.5, pitch=1.4)),
    "dark": crit(lambda: layer(R80 + "creature_monster_02.ogg", dur=0.35, gain=0.6, pitch=0.8)),
}

# ---- everything else
SOUNDS = {
    "shot_a": lambda: shot(0),
    "shot_b": lambda: shot(1),
    "kill": lambda: mix(layer(imp("impactGeneric_light_000.ogg"), pitch=1.2, dur=0.12), layer(R80 + "item_stone_02.ogg", pitch=1.6, gain=0.4, dur=0.1), fade=0.05, peak=0.6),
    # big shapes
    "beam_start": lambda: mix(layer(R80 + "spell_02.ogg", pitch=0.8, dur=0.55), env(sweep(0.5, 180, 520, 0.6), 0.05), fade=0.15),
    "beam_hum": lambda: loopable(mix(
        env(sum(np.sin(2 * np.pi * f * T(1.06)) * g for f, g in ((110, 0.6), (165, 0.35), (221, 0.25))) * (0.75 + 0.25 * np.sin(2 * np.pi * 8 * T(1.06))), 0.001).astype(np.float32),
        lowpass(noise(1.06), 1800) * 0.25,
        fade=0.001, peak=0.55)),
    "railgun_charge": lambda: mix(env(sweep(0.9, 160, 2200, 0.6), 0.2) * np.linspace(0.3, 1, int(0.9 * SR)).astype(np.float32), layer(R80 + "spell_01.ogg", pitch=0.7, gain=0.5, dur=0.9), fade=0.05),
    "railgun_crack": lambda: mix(layer(BANG + "bang_03.ogg", gain=0.9, dur=0.35), layer(imp("impactMetal_heavy_002.ogg"), dur=0.4, gain=0.8), wh(0.35, 7000, 1500, 0.7), np.concatenate([np.zeros(int(0.01 * SR), np.float32), env(sweep(0.4, 80, 35, 0.8), 0.004, 0.1)]), fade=0.15),
    "meteor_warn": lambda: mix(env(sweep(0.7, 1300, 280, 0.35), 0.1), wh(0.7, 5000, 700, 0.5), fade=0.1, peak=0.6),
    "meteor_hit": lambda: mix(layer(S100 + "explosion.ogg", pitch=0.8, dur=0.9), layer(imp("impactPunch_heavy_001.ogg"), pitch=0.6, dur=0.5, gain=0.8), layer(R80 + "stones_02.ogg", pitch=0.8, gain=0.5, delay=0.1, dur=0.6), fade=0.3),
    "dragon": lambda: mix(layer(R80 + "creature_roar_03.ogg", pitch=0.85, dur=1.1), layer(R80 + "spell_fire_05.ogg", dur=1.0, gain=0.6, delay=0.1), wh(0.9, 4000, 800, 0.4), fade=0.3),
    "phoenix": lambda: mix(layer(R80 + "spell_fire_05.ogg", pitch=1.1, dur=1.0), layer(S100 + "bell_03.ogg", pitch=1.6, dur=0.9, gain=0.4, delay=0.05), env(sweep(0.8, 600, 1800, 0.25), 0.1), fade=0.3),
    "tornado": lambda: mix(wh(1.1, 900, 2400, 0.9) * (0.8 + 0.2 * np.sin(2 * np.pi * 6 * T(1.1))).astype(np.float32), layer(O + "whoosh/whoosh2_0.wav", loud=0.8, pitch=0.6, gain=0.5, dur=1.0), fade=0.3, peak=0.7),
    "blackhole": lambda: mix(env(sweep(1.2, 420, 38, 0.8), 0.15), wh(1.2, 400, 150, 0.7), layer(R80 + "spell_02.ogg", pitch=0.5, dur=1.0, gain=0.5), fade=0.4),
    # 2026-12-09: the sky strikes - a sharp crack, then a low boom (the game pitches each one at random)
    "thunder": lambda: mix(wh(0.12, 9000, 4000, 0.7), layer(BANG + "bang_07.ogg", pitch=1.8, dur=0.15, gain=0.6), env(sweep(0.7, 90, 32, 0.9), 0.005), layer(O + "thunder/rain-thunder.ogg", dur=0.6, gain=0.45, delay=0.05), fade=0.3),
    "thunder_big": lambda: mix(wh(0.16, 9000, 3500, 0.8), layer(BANG + "bang_02.ogg", pitch=1.3, dur=0.2, gain=0.7), env(sweep(1.3, 70, 25, 1.0), 0.005), layer(O + "thunder/rain-thunder.ogg", dur=1.2, gain=0.9, delay=0.06), fade=0.5),
    "lightning": lambda: mix(layer(BANG + "bang_02.ogg", pitch=1.5, dur=0.3, gain=0.7), layer(O + "thunder/rain-thunder.ogg", loud=0.9, gain=0.8, delay=0.04), wh(0.25, 9000, 3000, 0.6), fade=0.25),
    "explosion": lambda: mix(layer(S100 + "explosion.ogg", dur=0.9), layer(imp("impactPunch_heavy_002.ogg"), pitch=0.55, dur=0.4, gain=0.8), fade=0.3),
    "quake": lambda: mix(layer(O + "shake/shake.ogg", loud=0.8, gain=0.8), layer(R80 + "stones_03.ogg", pitch=0.6, gain=0.6, dur=0.6), fade=0.25),
    "chakram": lambda: mix(wh(0.4, 7000, 3000, 0.5), layer(imp("impactMetal_light_002.ogg"), pitch=1.3, gain=0.5, delay=0.12, dur=0.3), fade=0.12),
    "orbs": lambda: mix(layer(R80 + "item_gem_01.ogg", pitch=1.2, dur=0.5), layer(UI + "confirmation_004.ogg", gain=0.4, dur=0.4, delay=0.05), fade=0.15),
    "fx_misc": lambda: mix(layer(R80 + "spell_01.ogg", pitch=1.3, dur=0.35, gain=0.8), fade=0.1, peak=0.7),
    "rapid_loop": lambda: loopable(mix(
        *[layer(UI + "pluck_002.ogg", pitch=1.15 + 0.05 * (i % 3), gain=0.6, dur=0.1, delay=i * 0.075) for i in range(10)],
        *[layer(imp("impactSoft_medium_000.ogg"), pitch=1.4, gain=0.4, dur=0.08, delay=i * 0.075) for i in range(10)],
        wh(0.8, 5000, 3000, 0.3), fade=0.001, peak=0.7)),
    # cards / sets / procs
    "offer": lambda: mix(layer(K + "casino-audio/**/cards-pack-take-out-1.ogg"), layer(K + "casino-audio/**/card-fan-1.ogg", gain=0.7, delay=0.1), layer(S100 + "bell_02.ogg", pitch=1.4, gain=0.3, delay=0.18, dur=0.4), fade=0.15),
    "pick": lambda: mix(layer(UI + "confirmation_002.ogg", dur=0.5), layer(R80 + "item_gem_02.ogg", gain=0.6, delay=0.04, dur=0.4), layer(K + "casino-audio/**/card-place-2.ogg", gain=0.7), fade=0.15),
    "reroll": lambda: mix(layer(K + "casino-audio/**/card-shuffle.ogg", dur=0.6), layer(K + "casino-audio/**/card-slide-5.ogg", gain=0.6, delay=0.1, dur=0.3), fade=0.12, peak=0.8),
    "syn": lambda: mix(layer(S100 + "bell_01.ogg", pitch=1.2, dur=0.7, gain=0.6), env(sweep(0.4, 500, 1500, 0.3), 0.05), layer(R80 + "item_gem_04.ogg", delay=0.1, gain=0.6, dur=0.4), fade=0.25),
    "combo": lambda: mix(layer(K + "music-jingles/**/jingles_PIZZI04.ogg", dur=1.0), layer(S100 + "gong_02.ogg", pitch=1.3, gain=0.35, dur=0.9), fade=0.3),
    "prism": lambda: mix(*[layer(R80 + "item_gem_0%d.ogg" % (1 + i % 4), pitch=1.0 + 0.19 * i, gain=0.55, delay=0.07 * i, dur=0.3) for i in range(5)], env(sweep(0.6, 900, 2600, 0.15), 0.1), fade=0.3),
}


# ---- the user's Pixabay bow shots (2026-12-11; Pixabay Content License, see docs/credits.md; raws in art/audio/pixabay/,
# gitignored: no standalone redistribution). A few generals only: their shot is this clip INSTEAD of base + accent
# (aug-sfx.ts). Each file is cut to its shot (onset, the sound above -30 dB, a short tail), faded out, and set to the
# loudness (RMS) of an ordinary shot as the game plays it (base x0.4 + accent x0.3). Several shots in one file:
# variations bow_<i>_<k> of the same general.
PX = "pixabay/"
BOW = {
    "주유": (PX + "freesound_community-burning-arrow-05-85092.mp3", None),  # burning arrow: 화공
    "아라시": (PX + "joe_bou_khalil-kinetic-tension-release-a-procedural-arrow-launch-563450.mp3", None),  # heavy launch: the mighty shot
    "하후연": (PX + "djartmusic-arrow-swish_03-306040.mp3", None),  # light swish: the fast archer
    "아탈란테": (PX + "freesoundeffects-wind-swoosh-short-289744.mp3", None),  # short wind: the swift huntress
    "이성계": (PX + "freesound_gamestudio-arrow-408434.mp3", None),  # clean crisp shot: the great bow
    "로빈 후드": (PX + "freesound_community-arrows-fly-by-101468.mp3", 3),  # arrows flying by: split into 3 variations
}


def events(a, db=-30.0):
    """(start, end) samples of the sounds above `db` (10 ms windows, gaps under 40 ms joined)."""
    w = int(0.01 * SR)
    n = len(a) // w
    rms = np.sqrt((a[: n * w].reshape(n, w) ** 2).mean(1))
    on = 20 * np.log10(rms / (rms.max() or 1) + 1e-9) > db
    out, i = [], 0
    while i < n:
        if not on[i]:
            i += 1
            continue
        j = i
        while j < n and on[j: j + 4].any():
            j += 1
        if j - i >= 3:
            out.append((i * w, j * w, float(rms[i:j].max())))
        i = j
    return out


def rms_of(a):
    """Loudness of a clip: the RMS of its loudest 150 ms."""
    w = int(0.15 * SR)
    s = B.loudest(a, 0.15)
    seg = a[s: s + w]
    return float(np.sqrt((seg ** 2).mean())) if len(seg) else 0.0


def bow_clips(target):
    out = {}
    names = [g for g, _ in ACCENT]
    for gen, (path, n) in BOW.items():
        i = next(k for k, g in enumerate(names) if g.split(" ")[0] == gen or g.startswith(gen + " "))
        a = B.src(path)
        ev = events(a)
        if n:  # the loudest n passes, in file order
            ev = sorted(sorted(ev, key=lambda e: -e[2])[:n], key=lambda e: e[0])
        else:
            ev = ev[:1]
        for k, (s0, s1, _) in enumerate(ev):
            s0 = max(0, s0 - int(0.005 * SR))
            end = min(len(a), s1 + int(0.1 * SR), s0 + int(0.6 * SR))  # + a short tail, 0.6 s at most
            c = a[s0:max(end, s0 + int(0.2 * SR))].astype(np.float32).copy()
            f = min(int(0.08 * SR), len(c) // 2)
            c[-f:] *= np.linspace(1, 0, f) ** 2  # fade out
            c[: int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))  # starts at once, no click
            g = target / (rms_of(c) or 1)
            g = min(g, 0.95 / (np.max(np.abs(c)) or 1))  # never clip
            out[f"bow_{i}_{k}"] = (c * g).astype(np.float32)
            print(f"bow_{i}_{k} {gen}: {len(c) / SR:.2f}s, gain {g:.2f}")
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    SOUNDS_ALL = dict(SOUNDS)
    for i, (_, ls) in enumerate(ACCENT):
        SOUNDS_ALL[f"sa_{i}"] = lambda ls=ls: accent(ls)
    # the loudness of an ordinary shot as played (base x0.4 + a typical accent x0.3)
    base = shot(0) * 0.4
    acc = [accent(ls) * 0.3 for _, ls in ACCENT[:8]]
    ref = float(np.median([rms_of(mix_raw(base, x)) for x in acc]))
    for name, clip in bow_clips(ref).items():
        SOUNDS_ALL[name] = lambda clip=clip: clip
    # 팔진도's snap (2026-12-11): a crisp metal latch + click + a light metal hit (Kenney CC0, already listed in credits)
    SOUNDS_ALL["trap_snap"] = lambda: mix(
        layer(K + "rpg-audio/**/metalLatch.ogg", dur=0.25),
        layer(K + "rpg-audio/**/metalClick.ogg", pitch=1.2, gain=0.6, dur=0.12),
        layer(imp("impactMetal_light_002.ogg"), pitch=1.3, gain=0.7, dur=0.15, delay=0.01),
        fade=0.08, peak=0.85,
    )
    for f, mk in HIT.items():
        SOUNDS_ALL[f"h_{f}"] = mk
    for f, mk in CRIT.items():
        SOUNDS_ALL[f"c_{f}"] = mk
    gap = int(0.05 * SR)
    parts, index, pos = [], {}, 0
    for name, make in SOUNDS_ALL.items():
        a = make().astype(np.float32)
        index[name] = [round(pos / SR, 4), round(len(a) / SR, 4)]
        parts += [a, np.zeros(gap, np.float32)]
        pos += len(a) + gap
    sprite = np.concatenate(parts)
    peak = float(np.max(np.abs(sprite)))
    print(f"{len(index)} sounds, {len(sprite) / SR:.1f}s, peak {peak:.2f}")
    encode(sprite, os.path.join(OUT, "augsfx.ogg"), "libopus", 40000)
    encode(sprite, os.path.join(OUT, "augsfx.mp3"), "libmp3lame", 56000)
    json.dump(index, open(os.path.join(OUT, "augsfx.json"), "w"), indent=0)
    for f in ("augsfx.ogg", "augsfx.mp3"):
        print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, "KB")


if __name__ == "__main__":
    main()
