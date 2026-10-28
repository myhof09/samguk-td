"""Download music candidates from the authors' OpenGameArt pages (and Kevin MacLeod's incompetech.com) into
candidates/<track>/<slug>/ and write candidates/<track>/list.md (name, author, source, license, length, loop note;
the ACE-Step rows of gen_music.py are kept). Audio files stay local (gitignored).
    python fetch_candidates.py [track ...]   (ComfyUI's embedded python: PyAV for lengths)
"""
import html, os, re, sys, urllib.request, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from audiolib import SR, load  # noqa: E402

# track -> OpenGameArt slugs (licenses checked: CC0 or CC-BY 3.0 / 4.0, or multi-licensed including one of them)
PLAN = {
    "lobby": ["orient-peace-valley", "asianoriental1", "asian-string-suite", "liyan", "rpg-misty-mountains", "orien"],
    "block1": ["asianoriental2", "sunrise-in-the-dynasty", "views-from-atop-the-jade-kings-throne", "kingdom-of-a-million-elephants-under-a-white-parasol", "rpg-orient-17"],
    "block2": ["samurai-nights", "light-battle-theme", "drums-of-dawn", "ritual"],
    "block3": ["blackmoor-ninjas-battle-theme", "samurai", "taiko-drums-seamless-loop", "revenge", "massive-battle"],
    "block4": ["determined-pursuit-epic-orchestra-loop", "never-ceasing-militarism", "invasion-of-chaos", "war-theme"],
    "block5": ["battle-march-epic-orchestral-music-loop", "fantasy-armies", "the-last-samurai", "cinematic-percussion-loop"],
    "block6": ["its-our-battle", "rise-of-spirit", "epic-endgame-cinematic", "laments-of-the-war"],
    "boss": ["boss-battle-music", "dramatic-boss-encounter", "bosskoto", "little-war-march-or-to-death-with-a-smile"],
    "final": ["colossal-boss-battle-theme", "blackmoor-ninjas-battle-theme", "boss-battle-music", "epic-endgame-cinematic"],
    "victory": ["victory-theme-for-rpg", "10-fanfares"],
    "defeat": ["death-of-a-ninja-game-over"],
    # late game: 몽고군 61-69, 징기스칸 70, 병마용 71-79, 진시황 80 (CC0 / CC-BY only: no SA, ND, NC, OGA-BY)
    "mongol": ["tribal-music", "theme-of-agrual", "generic-2-minute-asian-arrangement"],
    "genghis": ["a-slave-to-no-one-rpg-orchestral-essentials-boss-music", "winter-legion", "stronghold-0"],
    "terracotta": ["ancient-temple", "dark-shrine-loop", "the-descecrated-temple"],
    "qinshihuang": ["dream-raid-cinematic-action-soundtrack", "leap-into-eternity-live-orchestra"],
}
# track -> Kevin MacLeod pieces (CC-BY 4.0), downloaded from incompetech.com
INCOMPETECH = {
    "mongol": ["Cartoon Battle", "Five Armies"],
    "genghis": ["Final Battle of the Dark Wizards", "Hitman"],
    "terracotta": ["Oppressive Gloom", "Mountain Emperor"],
    "qinshihuang": ["Crusade", "Rising Game", "Truth of the Legend"],
}
INC_MP3 = "https://incompetech.com/music/royalty-free/mp3-royaltyfree/"
OK_LICENSES = ("CC0", "CC-BY 3.0", "CC-BY 4.0")
UA = {"User-Agent": "Mozilla/5.0"}
AUDIO = (".ogg", ".mp3", ".wav", ".flac")


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()


def page(slug):
    h = get(f"https://opengameart.org/content/{slug}").decode("utf-8", "replace")
    t = re.search(r"<title>(.*?)\s*\|\s*OpenGameArt", h, re.S)
    title = html.unescape(t.group(1).strip()) if t else slug
    lic = sorted(set(re.findall(r"license-name'>([^<]+)", h)))
    m = re.search(r"field-name-author-submitter.{0,600}?href=\"/users/([^\"]+)\">([^<]+)<", h, re.S)
    author = html.unescape(m.group(2)) if m else "?"
    files = sorted(set(f for f in re.findall(r"https://opengameart.org/sites/default/files/[^\"' ]+\.(?:zip|ogg|wav|mp3|flac)", h) if "styles/" not in f and "audio_preview" not in f))
    return title, author, lic, files


def loop_note(path):
    """Quiet head / tail (under -40 dB) and a fade-out to trim before looping; ending at full level loops as is."""
    a = load(path, 8000)
    w = 4000  # 0.5 s windows
    lv = [float((a[i:i + w] ** 2).mean() ** 0.5) for i in range(0, len(a) - w, w)]
    if not lv:
        return "?"
    head = next((i for i, v in enumerate(lv) if v > 0.01), 0) * 0.5
    tail = next((i for i, v in enumerate(reversed(lv)) if v > 0.01), 0) * 0.5
    med = sorted(lv)[len(lv) // 2]
    fade = 0.0  # the last stretch under a third of the median level, before the silent tail
    for v in reversed(lv[: len(lv) - int(tail * 2)]):
        if v > med / 3:
            break
        fade += 0.5
    if head < 1 and tail < 1 and fade < 2:
        return "loop OK (ends at full level)"
    bits = [f"head {head:.0f}s" if head >= 1 else "", f"silent tail {tail:.0f}s" if tail >= 1 else "", f"fade-out {fade:.0f}s" if fade >= 2 else ""]
    return "loop OK after trim (" + ", ".join(b for b in bits if b) + ")"


def lengths(d):
    out = []
    for f in sorted(os.listdir(d)):
        if f.lower().endswith(AUDIO):
            try:
                p = os.path.join(d, f)
                n = len(load(p, 8000)) / 8000
                out.append(f"{f} ({int(n // 60)}:{int(n % 60):02d}; {loop_note(p)})")
            except Exception:  # noqa: BLE001
                out.append(f"{f} (?)")
    return out


def main():
    cache = {}
    only = sys.argv[1:]
    for track, slugs in PLAN.items():
        if only and track not in only:
            continue
        tdir = os.path.join(HERE, "candidates", track)
        os.makedirs(tdir, exist_ok=True)
        rows = []
        for slug in slugs:
            if slug not in cache:
                cache[slug] = page(slug)
            title, author, lic, files = cache[slug]
            ok = [l for l in lic if l in OK_LICENSES]
            if not ok:
                print("skip (license)", slug, lic)
                continue
            d = os.path.join(tdir, slug)
            os.makedirs(d, exist_ok=True)
            for url in files:
                name = urllib.parse.unquote(url.rsplit("/", 1)[1])
                p = os.path.join(d, name)
                if not os.path.exists(p):
                    open(p, "wb").write(get(url))
                if name.endswith(".zip"):
                    with zipfile.ZipFile(p) as z:
                        for n in z.namelist():
                            if n.lower().endswith(AUDIO) and not n.startswith("__MACOSX"):
                                out = os.path.join(d, os.path.basename(n))
                                if not os.path.exists(out):
                                    open(out, "wb").write(z.read(n))
            lens = lengths(d)
            rows.append(f"| {title} | {author} | https://opengameart.org/content/{slug} | {', '.join(lic)} | {'; '.join(lens)} |")
            print(track, slug, len(lens), "files")
        for title in INCOMPETECH.get(track, []):
            d = os.path.join(tdir, "incompetech-" + re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-"))
            os.makedirs(d, exist_ok=True)
            p = os.path.join(d, title + ".mp3")
            if not os.path.exists(p):
                open(p, "wb").write(get(INC_MP3 + urllib.parse.quote(title + ".mp3")))
            rows.append(f"| {title} | Kevin MacLeod | https://incompetech.com/music/royalty-free/music.html ({title}) | CC-BY 4.0 | {'; '.join(lengths(d))} |")
            print(track, "incompetech", title)
        # the ACE-Step rows (gen_music.py) stay
        lp = os.path.join(tdir, "list.md")
        ace = [l for l in open(lp, encoding="utf-8").read().splitlines() if "(ACE-Step)" in l] if os.path.exists(lp) else []
        with open(lp, "w", encoding="utf-8") as w:
            w.write(f"# {track} candidates\n\nDownloaded from the author's OpenGameArt page (folder = page slug) or incompetech.com (Kevin MacLeod); ACE-Step = generated locally (gen_music.py).\n\n")
            w.write("| Name | Author | Source | License | Files (length; loop) |\n|---|---|---|---|---|\n")
            w.write("\n".join(rows + ace) + "\n")


if __name__ == "__main__":
    import urllib.parse  # noqa: F401
    main()
