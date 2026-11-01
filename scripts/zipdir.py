"""zip a folder with its files at the zip root (UTF-8 names, deflate): python scripts/zipdir.py <folder> <out.zip>"""
import os, sys, zipfile

src, out = sys.argv[1], sys.argv[2]
n = total = 0
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for root, _, files in os.walk(src):
        for f in sorted(files):
            p = os.path.join(root, f)
            z.write(p, os.path.relpath(p, src).replace(os.sep, "/"))
            n += 1
            total += os.path.getsize(p)
print(f"{n} files, {total / 1048576:.1f} MB unpacked, {os.path.getsize(out) / 1048576:.1f} MB zip -> {out}")
