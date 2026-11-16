"""Music candidates generated locally with ACE-Step 1.5 (turbo, MIT / Apache-2.0) in the shared ComfyUI, after
ComfyUI's own "Text to Audio (ACE-Step 1.5)" blueprint (8 steps, euler, AuraFlow shift 3), with the 0.6B text
encoder + the 1.7B language model for the audio codes (the blueprint's 4B LM is not downloaded).
    python gen_music.py [track ...]     -> candidates/<track>/acestep/<track>_<n>.flac (+ rows in candidates/<track>/list.md)
MUSIC_CANDIDATES=<dir>: write the candidates there instead (e.g. D:/ai-game/_archive/samguk-td/audio, outside the repo).
A spec's optional 7th field is the lyrics language (default en).
"""
import json, os, shutil, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CAND = os.environ.get("MUSIC_CANDIDATES") or os.path.join(HERE, "candidates")
URL = "http://127.0.0.1:8188"
OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
INSTR = "[Instrumental]"
CHOIR = "[Intro]\n\n[Verse]\nOh oh oh, ah ah ah\nHo ha, ho ha\n\n[Chorus]\nOh oh oh, ah ah ah\n\n[Outro]"
BASE = "ancient chinese, three kingdoms era, traditional chinese instruments, cinematic game soundtrack, high quality, instrumental"

# track: [(tags, bpm, key, seconds, lyrics, seeds)]
SPECS = {
    "lobby": [("calm peaceful, guzheng, dizi bamboo flute, soft erhu, slow, gentle, ambient, waiting room, " + BASE, 72, "D major", 120, INSTR, [11, 12])],
    "block1": [("light military march, snare and small war drums, dizi, guzheng, pipa, steady marching rhythm, bright, " + BASE, 104, "G major", 120, INSTR, [21, 22])],
    "block2": [("fast battle music, erhu lead, pipa tremolo, war drums, strings, energetic, driving, " + BASE, 132, "A minor", 120, INSTR, [31, 32])],
    "block3": [("full battle, epic orchestra, big taiko war drums, erhu lead, brass, intense, heroic, " + BASE, 140, "D minor", 120, INSTR, [41, 42])],
    "block4": [("rising tension, ostinato strings, low pounding drums, erhu, suspense, building up, dark, " + BASE, 120, "C minor", 120, INSTR, [51, 52])],
    "block5": [("crisis, heavy war drums, dark epic orchestra, brass stabs, erhu, urgent, desperate, " + BASE, 146, "F minor", 120, INSTR, [61, 62])],
    "block6": [("grand epic war, huge war drums, brass and horns, guzheng and erhu melody, male choir, heroic, urgent, climactic, " + BASE, 150, "E minor", 120, INSTR, [71, 72])],
    # 일기토 sting (2026-11-17): a few seconds of war drums for the banner (art/audio/build_sfx.py trims it)
    "duel_sting": [("short dramatic sting, huge taiko war drum hits, three heavy drum strikes then a gong crash, suspense, duel begins, " + BASE, 90, "D minor", 8, INSTR, [101, 102, 103])],
    "boss": [("boss battle, menacing, heavy war drums, low brass, erhu, dark and intense, " + BASE, 150, "B minor", 120, INSTR, [81, 82])],
    "final": [
        ("final boss, majestic and solemn, slow heavy opening with deep war drums and a low horn, building into a massive epic battle, brass and horns, erhu and guzheng melody, suona calls, dizi, male choir chanting, rising to a climax, overwhelming, " + BASE, 92, "D minor", 150, INSTR, [91, 92]),
        ("final boss, majestic and solemn, deep war drums, low horn, massive epic battle, brass, erhu, guzheng, suona, male choir chanting, climax, overwhelming, orchestral, ancient chinese, three kingdoms, cinematic game soundtrack", 96, "C minor", 150, CHOIR, [93]),
    ],
    "final_win": [("triumphant majestic victory ending, gong, brass fanfare, war drums, male choir, suona, short stinger, " + BASE, 90, "D major", 14, INSTR, [95, 96])],
    "victory": [("short triumphant victory fanfare, suona, gongs, drums, brass, celebration, " + BASE, 110, "C major", 10, INSTR, [101, 102])],
    "defeat": [("short sad defeat ending, solo erhu, slow, low gong, sorrowful, " + BASE, 60, "A minor", 10, INSTR, [111, 112])],
    # late game (rounds 61-80): 몽고군, 징기스칸, 병마용, 진시황 - wordless vocals only (no words)
    "mongol": [("galloping steppe war music, mongolian, morin khuur horsehead fiddle lead, wordless throat singing drone, "
                "driving hoofbeat drums, galloping rhythm, fast, fierce, cavalry charge, loopable, cinematic game soundtrack, "
                "high quality, instrumental", 138, "D minor", 150, INSTR, [121, 122, 123])],
    "genghis": [("overwhelming epic boss battle, mongolian, huge war drums, low male choir, morin khuur lead, wordless "
                 "throat singing, rising intensity, massive, relentless, cinematic game soundtrack, high quality",
                 128, "C minor", 150, CHOIR, [131, 132, 133])],
    "terracotta": [("ancient, heavy and ominous, ancient chinese bronze bells bianzhong, xun clay flute, slow approaching "
                    "war drums, low strings, dark, solemn, tomb of the first emperor, suspense, loopable, cinematic game "
                    "soundtrack, high quality, instrumental", 84, "E minor", 150, INSTR, [141, 142, 143])],
    "qinshihuang": [("final boss, imperial majesty and final battle, massive choir, ancient chinese bronze bells bianzhong, "
                     "huge war drums, brass, building to a climax, overwhelming, epic, solemn, ancient chinese, cinematic "
                     "game soundtrack, high quality", 100, "D minor", 150, CHOIR, [151, 152, 153])],
    # 제천대성 (rounds 81-90): A = the 81-89 stage, B = 손오공 (round 90), the grand finale; wordless choir + a short chant
    "wukong": [
        ("epic orchestral battle music, chinese instruments, erhu lead, dizi flute, guzheng, big war drums, gongs, rising "
         "tension, heroic, mythical journey to the west, monkey king, loopable, cinematic game soundtrack, high quality, "
         "instrumental", 132, "D minor", 150, INSTR, [161, 162, 163]),
        ("epic orchestral battle music, chinese instruments, erhu and dizi melody, guzheng, big war drums, gongs, rising "
         "tension, light wordless choir in the background, heroic, mythical monkey king, loopable, cinematic game soundtrack, "
         "high quality", 128, "E minor", 150, "[Intro]\n\n[Verse]\nAh ah ah, oh oh oh\n\n[Chorus]\nAh ah ah ah\n\n[Outro]", [164, 165, 166]),
    ],
    "wukong_boss": [
        ("grand finale boss battle, full symphony orchestra, huge wordless choir, strong male lead vocal chant, heroic, "
         "overwhelming, massive war drums, gongs, brass, erhu, suona, monkey king qi tian da sheng, epic, powerful intro, "
         "loopable, cinematic game soundtrack, high quality", 140, "D minor", 150,
         "[Intro]\nQi tian da sheng!\n\n[Chorus]\nOh oh oh, ah ah ah\nQi tian da sheng! Qi tian da sheng!\n\n[Verse]\nAh ah ah, oh oh oh\n\n"
         "[Chorus]\nQi tian da sheng! Qi tian da sheng!\nOh oh oh\n\n[Outro]", [171, 172], "en"),
        ("grand finale boss battle, full symphony orchestra, huge wordless choir, strong male lead vocal chant, heroic, "
         "overwhelming, massive war drums, gongs, brass, erhu, suona, chinese epic, powerful intro, loopable, cinematic game "
         "soundtrack, high quality", 136, "C minor", 150,
         "[Intro]\n齊天大聖!\n\n[Chorus]\n啊 啊 啊, 哦 哦 哦\n齊天大聖! 齊天大聖!\n\n[Verse]\n啊 啊 啊\n\n[Chorus]\n齊天大聖! 齊天大聖!\n\n[Outro]", [173, 174], "zh"),
        ("grand finale boss battle, full symphony orchestra, huge wordless choir, strong male lead vocal chant, heroic, "
         "overwhelming, massive war drums, gongs, brass, erhu, epic, powerful intro, loopable, cinematic game soundtrack, "
         "high quality", 138, "D minor", 150,
         "[Intro]\n제천대성!\n\n[Chorus]\n아 아 아, 오 오 오\n제천대성! 제천대성!\n\n[Verse]\n아 아 아\n\n[Chorus]\n제천대성! 제천대성!\n\n[Outro]", [175, 176], "ko"),
    ],
    # 산해경 (rounds 91-99): the mythical beasts; 치우천왕 (100): the end of the world (wordless choir / ancient chant only)
    "shanhai": [("mysterious and tense, ancient chinese mythology, shan hai jing mythical beasts, guzheng plucks, erhu lead, "
                 "deep taiko war drums, low drones, eerie suspense, dark ritual atmosphere, steady pulse, loopable, cinematic "
                 "game soundtrack, high quality, instrumental", 96, "D minor", 150, INSTR, [181, 182, 183])],
    "chiyou": [
        ("apocalyptic end of the world final boss, huge wordless choir, deep male chant, very heavy low brass, massive war "
         "drums, distorted low strings, slow and crushing at first, building to a massive climax, dark, doom-laden, grand, "
         "overwhelming, epic dark orchestral, cinematic game soundtrack, high quality", 76, "C minor", 150,
         "[Intro]\n\n[Verse]\nOh oh oh, ah ah ah\nOh ah oh\n\n[Chorus]\nAh ah ah ah, oh oh oh oh\n\n[Outro]", [191, 192]),
        ("apocalyptic final battle, ancient ritual chant, huge choir chanting, deep male voices, very heavy low brass, war "
         "drums, distorted low strings, slow crushing opening building to an overwhelming climax, dark, doom, grand, epic "
         "dark orchestral, cinematic game soundtrack, high quality", 80, "D minor", 150,
         "[Intro]\n\n[Verse]\n蚩尤, 蚩尤\n啊 啊 啊, 哦 哦 哦\n\n[Chorus]\n蚩尤! 蚩尤!\n啊 啊 啊 啊\n\n[Outro]", [193, 194], "zh"),
    ],
    # round 100 cleared (치우천왕 beaten): a hard-won, heroic victory (2 with a wordless choir, 2 instrumental)
    "victory100": [
        ("triumphant victory, hard-won heroic achievement, opens with an east asian fanfare, war drums, brass, suona, then "
         "swells into an emotional uplifting orchestral finale, big hopeful wordless choir, guzheng and erhu melody, warm "
         "and conclusive ending, cinematic game soundtrack, high quality", 92, "D major", 60,
         "[Intro]\n\n[Chorus]\nAh ah ah, oh oh oh\nAh ah ah ah\n\n[Outro]\nAh ah ah", [201, 202]),
        ("triumphant victory, hard-won heroic achievement, opens with an east asian fanfare, war drums, brass, suona, then "
         "swells into an emotional uplifting orchestral finale, guzheng and erhu melody, warm and conclusive ending, "
         "cinematic game soundtrack, high quality, instrumental", 92, "D major", 60, INSTR, [203, 204]),
    ],
}


def post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def graph(tags, bpm, key, seconds, lyrics, seed, prefix, lang="en"):
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "acestep_v1.5_turbo.safetensors", "weight_dtype": "default"}},
        "2": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["1", 0], "shift": 3.0}},
        "3": {"class_type": "DualCLIPLoader", "inputs": {"clip_name1": "qwen_0.6b_ace15.safetensors", "clip_name2": "qwen_1.7b_ace15.safetensors", "type": "ace", "device": "default"}},
        "4": {"class_type": "VAELoader", "inputs": {"vae_name": "ace_1.5_vae.safetensors"}},
        "5": {"class_type": "TextEncodeAceStepAudio1.5", "inputs": {
            "clip": ["3", 0], "tags": tags, "lyrics": lyrics, "seed": seed, "bpm": bpm, "duration": float(seconds),
            "timesignature": "4", "language": lang, "keyscale": key, "generate_audio_codes": True, "cfg_scale": 2.0,
            "temperature": 0.85, "top_p": 0.9, "top_k": 0, "min_p": 0.0}},
        "6": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["5", 0]}},
        "7": {"class_type": "EmptyAceStep1.5LatentAudio", "inputs": {"seconds": float(seconds), "batch_size": 1}},
        "8": {"class_type": "KSampler", "inputs": {"model": ["2", 0], "positive": ["5", 0], "negative": ["6", 0], "latent_image": ["7", 0],
                                                   "seed": seed, "steps": 8, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0}},
        "9": {"class_type": "VAEDecodeAudio", "inputs": {"samples": ["8", 0], "vae": ["4", 0]}},
        "10": {"class_type": "SaveAudio", "inputs": {"audio": ["9", 0], "filename_prefix": prefix}},
    }


def run(g, dest):
    """Queue one graph, wait, copy the audio to dest. Raises when ComfyUI fails (the loop in gen_music.sh restarts it)."""
    t0 = time.time()
    pid = post("/prompt", {"prompt": g})["prompt_id"]
    while True:
        time.sleep(2)
        h = json.load(urllib.request.urlopen(f"{URL}/history/{pid}"))
        if pid in h:
            break
    st = h[pid].get("status", {}).get("status_str")
    if st != "success":
        raise RuntimeError(f"{os.path.basename(dest)}: {st}")
    for o in h[pid]["outputs"].values():
        for a in o.get("audio", []):
            shutil.copy(os.path.join(OUT, a["subfolder"], a["filename"]), dest)
    print(os.path.basename(dest), st, f"{time.time() - t0:.0f}s", flush=True)


def list_rows(track, d):
    """Rows in the candidates' list.md format for the generated files of a track."""
    sys.path.insert(0, HERE)
    from audiolib import load  # noqa: E402
    prompts = open(os.path.join(d, "prompts.txt"), encoding="utf-8").read().splitlines() if os.path.exists(os.path.join(d, "prompts.txt")) else []
    rows = []
    for f in sorted(os.listdir(d)):
        if not f.endswith(".flac"):
            continue
        a = load(os.path.join(d, f), 8000)
        n = len(a) / 8000
        # silent stretches (1 s windows under -40 dB) of 3 s or more: worth knowing before picking a loop
        quiet = [i for i in range(int(n)) if (a[i * 8000:(i + 1) * 8000] ** 2).mean() ** 0.5 < 0.01]
        gaps, start = [], None
        for i in range(int(n) + 1):
            if i in quiet and start is None:
                start = i
            elif i not in quiet and start is not None:
                if i - start >= 3:
                    gaps.append(f"{start}-{i}s")
                start = None
        note = f"; silence {', '.join(gaps)}" if gaps else ""
        meta = next((l.split(": ", 1)[1] for l in prompts if l.startswith(f[:-5] + ":")), "")
        rows.append(f"| {f[:-5]} (ACE-Step) | generated locally | art/audio/gen_music.py ({meta}) | own output of ACE-Step 1.5 (MIT; no attribution needed) | acestep/{f} ({int(n // 60)}:{int(n % 60):02d}{note}) |")
    return rows


def update_list(track):
    d = os.path.join(CAND, track, "acestep")
    lp = os.path.join(CAND, track, "list.md")
    old = open(lp, encoding="utf-8").read().splitlines() if os.path.exists(lp) else [
        f"# {track} candidates", "", "Generated locally with ACE-Step 1.5 (art/audio/gen_music.py).", "",
        "| Name | Author | Source | License | Files (length) |", "|---|---|---|---|---|"]
    keep = [l for l in old if "(ACE-Step)" not in l]
    open(lp, "w", encoding="utf-8").write("\n".join(keep + list_rows(track, d)) + "\n")


def main():
    for track in sys.argv[1:] or SPECS:
        d = os.path.join(CAND, track, "acestep")
        os.makedirs(d, exist_ok=True)
        n = 0
        for tags, bpm, key, secs, lyrics, seeds, *lang in SPECS[track]:
            for seed in seeds:
                n += 1
                if os.path.exists(os.path.join(d, f"{track}_{n}.flac")):  # resume after a crash
                    continue
                run(graph(tags, bpm, key, secs, lyrics, seed, f"music/{track}_{n}", *lang), os.path.join(d, f"{track}_{n}.flac"))
                with open(os.path.join(d, "prompts.txt"), "a", encoding="utf-8") as w:
                    w.write(f"{track}_{n}: seed {seed}, {bpm} bpm, {key}, {secs}s, lyrics {lyrics.splitlines()[0]}\n  tags: {tags}\n")
        update_list(track)


if __name__ == "__main__":
    main()
