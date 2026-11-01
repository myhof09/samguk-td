import numpy as np
from PIL import Image
from scipy import ndimage
src = r"D:\ai-game\samguk-td\art\ref\gpt-ui2\매칭아이콘.png"
im = Image.open(src).convert("RGBA")
a = np.array(im)[:, :, 3]
mask = a > 8
big = ndimage.binary_dilation(mask, iterations=6)
lab, n = ndimage.label(big)
print("components", n)
objs = ndimage.find_objects(lab)
items = []
for i, sl in enumerate(objs, 1):
    if sl is None: continue
    area = int((lab[sl] == i).sum())
    if area < 5000: continue
    y0, y1 = sl[0].start, sl[0].stop
    x0, x1 = sl[1].start, sl[1].stop
    items.append((area, x0, y0, x1, y1))
items.sort(reverse=True)
for it in items[:10]:
    print(it)
