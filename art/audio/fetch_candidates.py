"""Download music candidates from the authors' OpenGameArt pages into candidates/<track>/<slug>/ and write
candidates/<track>/list.md (name, author, source, license, length). Audio files stay local (gitignored).
    python fetch_candidates.py         (ComfyUI's embedded python: PyAV for lengths)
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
}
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


def main():
    cache = {}
    for track, slugs in PLAN.items():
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
            lens = []
            for f in sorted(os.listdir(d)):
                if f.lower().endswith(AUDIO):
                    try:
                        n = len(load(os.path.join(d, f), 8000)) / 8000
                        lens.append(f"{f} ({int(n // 60)}:{int(n % 60):02d})")
                    except Exception:  # noqa: BLE001
                        lens.append(f"{f} (?)")
            rows.append(f"| {title} | {author} | https://opengameart.org/content/{slug} | {', '.join(lic)} | {'; '.join(lens)} |")
            print(track, slug, len(lens), "files")
        with open(os.path.join(tdir, "list.md"), "w", encoding="utf-8") as w:
            w.write(f"# {track} candidates\n\nDownloaded from the author's OpenGameArt page. Folder = page slug.\n\n")
            w.write("| Name | Author | Source | License | Files (length) |\n|---|---|---|---|---|\n")
            w.write("\n".join(rows) + "\n")


if __name__ == "__main__":
    import urllib.parse  # noqa: F401
    main()
