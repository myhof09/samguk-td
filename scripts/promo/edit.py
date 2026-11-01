import subprocess, sys, os
FF = r"D:\ai-game\_tools\TRELLIS\.venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v7.1.exe"
ROOT = r"D:\ai-game\samguk-td"
RAW = ROOT + r"\store\videos\_raw" + "\\"
OUT = ROOT + r"\store\videos" + "\\"
BG = ROOT + r"\art\ref\gpt-ui\title_bg.png"
LOGO = ROOT + r"\art\ref\gpt-ui\logo.png"
MUS = ROOT + r"\src\assets\music" + "\\"
FONT = "C\\:/Windows/Fonts/georgiab.ttf"
GOLD = "0xffe08a"


def run(args):
    r = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-y"] + args)
    if r.returncode:
        sys.exit(r.returncode)


def cap(text, t0, t1, y="h-190", size=84, x="(w-text_w)/2", color=GOLD, box=True):
    # fade in/out via alpha
    a = f"if(lt(t,{t0}),0,if(lt(t,{t0+0.35}),(t-{t0})/0.35,if(lt(t,{t1-0.35}),1,if(lt(t,{t1}),({t1}-t)/0.35,0))))"
    text = text.replace(':', '\:').replace(',', '\,')
    bx = "box=1:boxcolor=black@0.42:boxborderw=26:" if box else ""
    return (f"drawtext=fontfile='{FONT}':text='{text}':fontsize={size}:fontcolor={color}:borderw=7:bordercolor=black@0.95:{bx}"
            f"shadowx=4:shadowy=5:shadowcolor=black@0.8:x={x}:y={y}:alpha='{a}'")


def card(label, dur, sub=None, subs=None):
    """title card as input args + filter chain producing [label]"""
    return dur


def build_trailer():
    # (file, start, dur)
    parts = [
        ("summon", 4.4, 3.8), ("summon", 16.9, 3.6), ("merge", 9.4, 5.0),
        ("combo", 5.3, 4.0), ("awaken", 7.5, 4.0), ("miniboss", 6.0, 4.0), ("chiyou", 9.6, 7.0), ("summary", 69.3, 3.6),
    ]
    inputs = ["-framerate", "30", "-loop", "1", "-t", "4.2", "-i", BG, "-framerate", "30", "-loop", "1", "-t", "4.2", "-i", LOGO,
              "-framerate", "30", "-loop", "1", "-t", "3.8", "-i", BG, "-framerate", "30", "-loop", "1", "-t", "3.8", "-i", LOGO]
    for f, s, d in parts:
        inputs += ["-ss", str(s), "-t", str(d), "-i", RAW + f + ".webm"]
    inputs += ["-ss", "0", "-i", MUS + "b4_ace1.mp3"]
    n0 = 4
    fc = []
    # intro card (4.2 s): slow zoom on the title art, the logo fades in, the English title under it
    fc.append("[0:v]scale=2304:1296,zoompan=z='1.0+0.0007*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,format=yuv420p[ib]")
    fc.append("[1:v]scale=1344:756,format=rgba,fade=t=in:st=0.4:d=0.9:alpha=1[il]")
    fc.append("[ib][il]overlay=288:10,format=yuv420p,fade=t=in:st=0:d=0.5[intro0]")
    fc.append("[2:v]scale=2304:1296,zoompan=z='1.0+0.0007*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,format=yuv420p[ob]")
    fc.append("[3:v]scale=1344:756,format=rgba[ol]")
    fc.append("[ob][ol]overlay=288:10,format=yuv420p,fade=t=out:st=3.2:d=0.6[outro0]")
    labels = ["intro0"]
    for i, (f, s, d) in enumerate(parts):
        k = n0 + i
        fc.append(f"[{k}:v]fps=30,scale=1920:1080,setpts=PTS-STARTPTS,format=yuv420p,fade=t=in:st=0:d=0.25,fade=t=out:st={d-0.25}:d=0.25[c{i}]")
        labels.append(f"c{i}")
    labels.append("outro0")
    fc.append("".join(f"[{l}]" for l in labels) + f"concat=n={len(labels)}:v=1:a=0[v0]")
    # timeline: intro 4.2, summon 3.8, 3.6 (=11.6), merge 5 (16.6), combo 4 (20.6), awaken 4 (24.6), miniboss 4 (28.6), chiyou 7 (35.6), summary 3.6 (39.2), outro 3.8 (43.0)
    caps = [
        cap("THREE KINGDOMS RANDOM DEFENSE", 0.9, 4.0, y="h*0.80", size=84, box=False),
        cap("Summon random generals", 4.5, 11.3),
        cap("Merge & awaken", 12.0, 20.3),
        cap("Unlock legendary combos", 20.9, 24.3),
        cap("Merge & awaken", 24.9, 28.3),
        cap("Defend 100 rounds together", 28.9, 39.0),
        cap("Defend 100 rounds together", 39.4, 42.7, y="h*0.78", size=88, box=False),
        cap("Free to play in your browser", 40.2, 42.7, y="h*0.78+120", size=52, color="white", box=False),
    ]
    fc.append("[v0]" + ",".join(caps) + "[v]")
    fc.append(f"[{n0 + len(parts)}:a]atrim=0:43,afade=t=in:st=0:d=1.2,afade=t=out:st=40.5:d=2.5,volume=0.9[a]")
    run(inputs + ["-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
                  "-r", "30", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-t", "43", OUT + "trailer_1080p.mp4"])


def build_shorts():
    # vertical 1080x1920: blurred copy behind, a square crop of the game in the middle, captions top and bottom
    parts = [("summon", 17.0, 3.2, 420, "Summon random generals", "Legend generals, one tap"), ("merge", 9.0, 3.0, 60, "Merge three into one", "Pick, confirm, upgrade"),
             ("combo", 5.4, 3.6, 420, "Unlock legendary combos", "Peach Garden Oath"), ("awaken", 7.6, 3.2, 120, "Awaken their weapons", "Guan Yu: Green Dragon Blade"),
             ("chiyou", 7.0, 4.6, 60, "Defend 100 rounds together", "Final boss: Chiyou")]
    inputs = []
    for f, s, d, cx, t1, t2 in parts:
        inputs += ["-ss", str(s), "-t", str(d), "-i", RAW + f + ".webm"]
    inputs += ["-ss", "20", "-i", MUS + "b2_ace1.mp3"]
    fc, labels = [], []
    for i, (f, s, d, cx, t1, t2) in enumerate(parts):
        fc.append(f"[{i}:v]fps=30,setpts=PTS-STARTPTS,split=2[a{i}][b{i}]")
        fc.append(f"[a{i}]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=28:4,eq=brightness=-0.25[bg{i}]")
        fc.append(f"[b{i}]crop=1080:1080:{cx}:0,format=yuv420p[fg{i}]")
        fc.append(f"[bg{i}][fg{i}]overlay=0:420,format=yuv420p,fade=t=in:st=0:d=0.2,fade=t=out:st={d-0.2}:d=0.2[s{i}]")
        labels.append(f"s{i}")
    fc.append("".join(f"[{l}]" for l in labels) + f"concat=n={len(labels)}:v=1:a=0[v0]")
    # captions per part (timeline start offsets)
    t = 0.0
    caps = []
    for f, s, d, cx, t1, t2 in parts:
        caps.append(cap(t1, round(t + 0.1, 2), round(t + d - 0.1, 2), y="210", size=62))
        caps.append(cap(t2, round(t + 0.1, 2), round(t + d - 0.1, 2), y="1590", size=50, color="white"))
        t += d
    total = round(t, 2)
    fc.append("[v0]" + ",".join(caps) + "[v]")
    fc.append(f"[{len(parts)}:a]atrim=0:{total},afade=t=in:st=0:d=0.6,afade=t=out:st={total-1.6}:d=1.5,volume=0.9[a]")
    run(inputs + ["-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30",
                  "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-t", str(total), OUT + "shorts_vertical_1080x1920.mp4"])
    print("shorts length", total)


def build_reddit():
    parts = [("combo", 5.5, 4.2), ("awaken", 7.4, 4.2)]
    inputs = []
    for f, s, d in parts:
        inputs += ["-ss", str(s), "-t", str(d), "-i", RAW + f + ".webm"]
    inputs += ["-ss", "30", "-i", MUS + "b4_ace2.mp3"]
    fc, labels = [], []
    for i, (f, s, d) in enumerate(parts):
        fc.append(f"[{i}:v]fps=30,scale=1280:720,setpts=PTS-STARTPTS,format=yuv420p,fade=t=in:st=0:d=0.2,fade=t=out:st={d-0.2}:d=0.2[c{i}]")
        labels.append(f"c{i}")
    fc.append("".join(f"[{l}]" for l in labels) + "concat=n=2:v=1:a=0[v0]")
    fc.append("[v0]" + cap("Combo + weapon awakening", 0.3, 8.0, y="h-110", size=54) + "[v]")
    fc.append("[2:a]atrim=0:8.4,afade=t=in:st=0:d=0.4,afade=t=out:st=7.4:d=1,volume=0.9[a]")
    run(inputs + ["-filter_complex", ";".join(fc), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-maxrate", "2500k", "-bufsize", "5000k", "-pix_fmt", "yuv420p",
                  "-r", "30", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", "-t", "8.4", OUT + "reddit_highlight_1280x720.mp4"])


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    if which in ("all", "trailer"): build_trailer()
    if which in ("all", "shorts"): build_shorts()
    if which in ("all", "reddit"): build_reddit()
    for f in sorted(os.listdir(OUT)):
        p = OUT + f
        if os.path.isfile(p): print(f, round(os.path.getsize(p) / 1048576, 2), "MB")
