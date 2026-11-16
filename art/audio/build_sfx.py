"""Game SFX from CC0 sources (art/audio/kenney, art/audio/oga; see docs/credits.md): each sound = one or more layers
(trim, pitch by resampling, gain, delay), mixed, faded, peak-normalised, then packed into one audio sprite:
src/assets/audio/sfx.ogg (Opus) + sfx.mp3 (fallback) + sfx.json {name: [start s, duration s]}.
    python build_sfx.py            (ComfyUI's embedded python: PyAV + numpy)
"""
import glob, json, os, sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from audiolib import SR, encode, load, onset  # noqa: E402

OUT = os.path.join(HERE, "..", "..", "src", "assets", "audio")
K = "kenney/kenney_"
_cache = {}


def src(path):
    if path not in _cache:
        hits = glob.glob(os.path.join(HERE, path), recursive=True)
        assert hits, path
        _cache[path] = load(hits[0])
    return _cache[path]


def loudest(a, win):
    """Start (samples) of the loudest window of `win` seconds."""
    n = int(win * SR)
    if len(a) <= n:
        return 0
    e = np.convolve(a * a, np.ones(n // 8), "valid")
    i = int(np.argmax(e))
    return max(0, i - n // 4)


def layer(path, at=None, dur=None, pitch=1.0, gain=1.0, delay=0.0, loud=None):
    """at: start in s ('on' = first onset, default); loud: take the loudest `loud`-second window."""
    a = src(path)
    if loud:
        s = loudest(a, loud)
        a = a[s:s + int(loud * SR)]
    else:
        s = onset(a) if at is None else int(at * SR)
        a = a[s:]
    if pitch != 1.0:  # resample: higher pitch = shorter
        n = int(len(a) / pitch)
        a = np.interp(np.arange(n) * pitch, np.arange(len(a)), a).astype(np.float32)
    if dur:
        a = a[: int(dur * SR)]
    a = a * gain
    return np.concatenate([np.zeros(int(delay * SR), np.float32), a])


def mix(*layers, fade=0.04, peak=0.9):
    n = max(len(l) for l in layers)
    out = np.zeros(n, np.float32)
    for l in layers:
        out[: len(l)] += l
    f = min(int(fade * SR), n // 2)
    if f:
        out[-f:] *= np.linspace(1, 0, f)
    out[: int(0.003 * SR)] *= np.linspace(0, 1, int(0.003 * SR))  # no click at the start
    m = np.max(np.abs(out)) or 1
    return out * (peak / m)


SW = K + "impact-sounds/**/"
UI = K + "interface-sounds/**/"
SOUNDS = {
    # ---- basic attacks (short; quiet in the mix: the game plays them at a lower volume)
    "atk_sword_a": lambda: mix(layer("oga/sword/sword - StarNinjas/sword.1.ogg", dur=0.35)),
    "atk_sword_b": lambda: mix(layer("oga/sword/sword - StarNinjas/sword.3.ogg", dur=0.35)),
    "atk_spear": lambda: mix(layer("oga/whoosh/whoosh2_0.wav", loud=0.3, pitch=1.6), layer(SW + "impactPunch_medium_001.ogg", delay=0.07, gain=0.6)),
    "atk_cavalry": lambda: mix(layer("oga/trot/Trot.ogg", dur=0.42, pitch=1.15), layer(SW + "impactSoft_medium_001.ogg", gain=0.5, delay=0.05)),
    "atk_bow": lambda: mix(layer(UI + "pluck_001.ogg", pitch=0.75, gain=0.8), layer("oga/weapons/sfx/arrow-feathers-01.wav", dur=0.3, gain=0.6)),
    "atk_xbow": lambda: mix(layer(SW + "impactPlank_medium_001.ogg", dur=0.3), layer(K + "rpg-audio/**/metalClick.ogg", gain=0.5)),
    "atk_magic": lambda: mix(layer("oga/rpg80/spell_01.ogg", pitch=1.25, dur=0.4)),
    "hit_arrow": lambda: mix(layer(SW + "impactWood_light_002.ogg", dur=0.2)),
    # ---- ancient generals
    "sk_caocao": lambda: mix(layer("oga/drums/horde_war_drums_by_william_hector.wav", loud=1.2, gain=0.9), layer("oga/sfx100/gong_02.ogg", pitch=0.8, gain=0.7)),
    "sk_guanyu": lambda: mix(layer("oga/sword/sword - StarNinjas/sword.5.ogg", pitch=0.72), layer(SW + "impactMetal_heavy_002.ogg", delay=0.1, gain=0.8), layer("oga/whoosh/whoosh2_0.wav", loud=0.5, pitch=0.9, gain=0.8)),
    "sk_lubu": lambda: mix(layer("oga/sword/sword - StarNinjas/sword.7.ogg", pitch=0.8), layer(SW + "impactPlate_heavy_001.ogg", delay=0.08)),
    "sk_lubu_charge": lambda: mix(layer("oga/trot/Trot.ogg", dur=1.0, pitch=1.6), layer("oga/bangs/cannon_03.ogg", pitch=0.7, delay=0.55, gain=0.8), fade=0.2),
    "sk_zhouyu": lambda: mix(layer("oga/flame/flame.ogg", pitch=0.8), layer("oga/bangs/bang_02.ogg", pitch=0.8, gain=0.6), layer("oga/firecrack/fire-1.ogg", loud=1.0, gain=0.5, delay=0.2), fade=0.3),
    "sk_yisunsin": lambda: mix(layer("oga/bangs/cannon_03.ogg", pitch=0.8), layer("oga/bangs/bang_02.ogg", pitch=0.6, delay=0.38, gain=0.9), fade=0.3),
    "sk_yisunsin_charge": lambda: mix(layer("oga/whoosh/whoosh2_0.wav", loud=0.6, pitch=0.6), layer(SW + "impactWood_heavy_002.ogg", delay=0.2), layer("oga/drums/horde_war_drums_by_william_hector.wav", loud=0.5, pitch=0.9, gain=0.6), fade=0.25),
    "sk_zhugeliang": lambda: mix(layer("oga/freeze/freeze.wav", dur=1.6), layer("oga/thunder/rain-thunder.ogg", loud=1.6, pitch=0.8, gain=0.45), fade=0.4),
    # ---- legend generals
    "sk_zhangliao": lambda: mix(layer("oga/sword/sword_clash.4.ogg"), layer("oga/whoosh/whoosh2_0.wav", loud=0.3, pitch=1.4, gain=0.7)),
    "sk_zhangfei": lambda: mix(layer("oga/rpg80/creature_roar_02.ogg", pitch=0.85, gain=0.8), layer("oga/shake/shake.ogg", dur=0.9, gain=0.7), fade=0.2),
    "sk_sunce": lambda: mix(layer("oga/bangs/shot_01.ogg", pitch=0.9, gain=0.7), layer(SW + "impactMetal_medium_002.ogg", delay=0.04)),
    "sk_zhaoyun": lambda: mix(layer("oga/whoosh/whoosh2_0.wav", loud=0.6, pitch=1.1), layer("oga/rpg80/blade_01.ogg", gain=0.8)),
    "sk_machao": lambda: mix(layer(SW + "impactPlate_heavy_003.ogg"), layer("oga/trot/Trot.ogg", dur=0.5, pitch=1.3, gain=0.6)),
    "sk_simayi": lambda: mix(layer("oga/rpg80/spell_02.ogg", pitch=0.65), layer("oga/rpg80/creature_misc_05.ogg", pitch=0.6, gain=0.35), fade=0.2),
    "sk_luxun": lambda: mix(layer("oga/rpg80/spell_fire_06.ogg"), layer("oga/firecrack/fire-1.ogg", loud=0.6, gain=0.5), fade=0.2),
    # ---- rare generals: one per category (+ 하후돈's execute)
    "sk_rare_sword": lambda: mix(layer("oga/rpg80/blade_02.ogg"), layer(SW + "impactMetal_medium_001.ogg", gain=0.6)),
    "sk_rare_spear": lambda: mix(layer(SW + "impactPunch_heavy_001.ogg"), layer("oga/whoosh/whoosh2_0.wav", loud=0.25, pitch=1.5, gain=0.6)),
    "sk_rare_cavalry": lambda: mix(layer(SW + "impactPlate_medium_002.ogg"), layer("oga/trot/Trot.ogg", dur=0.35, pitch=1.3, gain=0.6)),
    "sk_rare_bow": lambda: mix(layer(UI + "pluck_002.ogg", pitch=0.6), layer(SW + "impactWood_heavy_001.ogg", delay=0.06, gain=0.8)),
    "sk_rare_strategist": lambda: mix(layer("oga/rpg80/spell_01.ogg", pitch=0.9)),
    "sk_xiahoudun": lambda: mix(layer("oga/rpg80/blade_03.ogg"), layer(SW + "impactPunch_heavy_003.ogg", delay=0.05)),
    # ---- game events
    "draw": lambda: mix(layer(K + "casino-audio/**/cards-pack-take-out-1.ogg"), layer(K + "casino-audio/**/card-slide-3.ogg", delay=0.08, gain=0.7)),
    "merge": lambda: mix(layer("oga/rpg80/item_gem_01.ogg"), layer(UI + "confirmation_002.ogg", gain=0.5)),
    "tierup": lambda: mix(layer(K + "music-jingles/**/jingles_PIZZI04.ogg")),
    "tierup_ancient": lambda: mix(layer("oga/sfx100/gong_01.ogg", gain=0.8), layer(K + "music-jingles/**/jingles_HIT11.ogg", delay=0.05), fade=0.3),
    # 일기토 (2026-11-17): the banner's sting, our own ACE-Step candidate (three war-drum strikes into a roll; the
    # Kenney HIT jingles were all under 1.2 s, one hit). candidates/duel_sting/list: seed 101
    "duel": lambda: mix(layer("candidates/duel_sting/acestep/duel_sting_1.flac", at=0, dur=3.4), fade=0.6),
    "coin": lambda: mix(layer("oga/rpg80/item_coins_01.ogg", dur=0.35)),
    "round": lambda: mix(layer("oga/drums/horde_war_drums_by_william_hector.wav", loud=1.4), fade=0.3),
    "boss": lambda: mix(layer("oga/sfx100/gong_01.ogg", pitch=0.85), layer("oga/rpg80/creature_roar_03.ogg", pitch=0.7, delay=0.25, gain=0.8), fade=0.4),
    "boss_final": lambda: mix(layer("oga/sfx100/gong_02.ogg", pitch=0.6), layer("oga/thunder/rain-thunder.ogg", loud=2.5, gain=0.7), layer("oga/rpg80/creature_roar_03.ogg", pitch=0.5, delay=0.4, gain=0.9), fade=0.8),
    "castle_hit": lambda: mix(layer(SW + "impactWood_heavy_003.ogg"), layer(SW + "impactPlank_medium_002.ogg", gain=0.6)),
    "victory": lambda: mix(layer("oga/fanfare/fanfare_3.ogg"), fade=0.4),
    "defeat": lambda: mix(layer(K + "music-jingles/**/jingles_SAX07.ogg"), fade=0.3),
    "click": lambda: mix(layer(K + "ui-audio/**/click1.ogg"), peak=0.6),
    # ---- general reveal announcements (src/game/announce.ts): rare = a short chime, legend = a drum hit,
    # ancient = a big drum + gong
    "rev_rare": lambda: mix(layer("oga/sfx100/bell_02.ogg", pitch=1.3, gain=0.7), layer("oga/rpg80/item_gem_01.ogg", gain=0.6, delay=0.03), fade=0.2),
    "rev_legend": lambda: mix(layer("oga/drums/horde_war_drums_by_william_hector.wav", loud=0.6, pitch=0.9), layer(SW + "impactPunch_heavy_002.ogg", pitch=0.6, gain=0.7), fade=0.25),
    "rev_ancient": lambda: mix(layer("oga/drums/horde_war_drums_by_william_hector.wav", loud=0.9, pitch=0.75), layer(SW + "impactPunch_heavy_001.ogg", pitch=0.5), layer("oga/sfx100/gong_02.ogg", pitch=0.7, delay=0.25, gain=0.9), fade=0.8),
    "warn": lambda: mix(layer(UI + "error_004.ogg"), layer(UI + "error_004.ogg", delay=0.16), peak=0.8),
    # 강동의 호랑이 card: a big roar (pitched down = a bigger beast), a second roar under it, a war-drum hit
    # 오호대장군 card: war drums and galloping hooves (no CC0 neigh here yet)
    "five_charge": lambda: mix(layer("oga/drums/horde_war_drums_by_william_hector.wav", loud=1.6, pitch=0.85, gain=0.9), layer("oga/trot/Trot.ogg", loud=1.6, pitch=1.15, gain=0.8, delay=0.1), fade=0.6),
    "tiger_roar": lambda: mix(layer("oga/rpg80/creature_roar_03.ogg", pitch=0.72), layer("oga/rpg80/creature_roar_02.ogg", pitch=0.6, gain=0.5, delay=0.12), layer("oga/drums/horde_war_drums_by_william_hector.wav", loud=0.5, pitch=0.8, gain=0.6), fade=0.5),
}


def main():
    os.makedirs(OUT, exist_ok=True)
    gap = int(0.08 * SR)
    parts, index, pos = [], {}, 0
    for name, make in SOUNDS.items():
        a = make()
        index[name] = [round(pos / SR, 4), round(len(a) / SR, 4)]
        parts += [a, np.zeros(gap, np.float32)]
        pos += len(a) + gap
        print(f"{name:20s} {len(a) / SR:5.2f}s")
    sprite = np.concatenate(parts)
    encode(sprite, os.path.join(OUT, "sfx.ogg"), "libopus", 48000)
    encode(sprite, os.path.join(OUT, "sfx.mp3"), "libmp3lame", 64000)
    json.dump(index, open(os.path.join(OUT, "sfx.json"), "w"), indent=0)
    for f in ("sfx.ogg", "sfx.mp3"):
        print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, "KB")


if __name__ == "__main__":
    main()
