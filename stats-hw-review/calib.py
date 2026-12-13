# -*- coding: utf-8 -*-
"""Calibrate the scatter axes from gridlines, then recompute r and OLS line."""
import sys
from PIL import Image
import numpy as np

sys.stdout.reconfigure(encoding="utf-8")
img = Image.open(r"E:\Git\stats-hw-review\hw1_media\image6.png").convert("RGB")
a = np.asarray(img).astype(int)
H, W, _ = a.shape

# gridlines: light grey, roughly equal channels, value between 200 and 240
R, G, B = a[:, :, 0], a[:, :, 1], a[:, :, 2]
grey = (np.abs(R - G) < 8) & (np.abs(G - B) < 8) & (R > 195) & (R < 245)
rowcount = grey.sum(axis=1)
colcount = grey.sum(axis=0)

print("rows with >=300 grey px (horizontal gridlines):")
rows = [y for y in range(H) if rowcount[y] >= 300]
# group consecutive
def group(v):
    out, cur = [], [v[0]]
    for x in v[1:]:
        if x - cur[-1] <= 2:
            cur.append(x)
        else:
            out.append(cur); cur = [x]
    out.append(cur)
    return [sum(c) / len(c) for c in out]
print("  ", [round(x, 1) for x in group(rows)] if rows else "none")

print("cols with >=250 grey px (vertical gridlines):")
cols = [x for x in range(W) if colcount[x] >= 250]
print("  ", [round(x, 1) for x in group(cols)] if cols else "none")

# axis spines: darker grey
spine = (np.abs(R - G) < 10) & (np.abs(G - B) < 10) & (R > 120) & (R < 200)
rc = spine.sum(axis=1); cc = spine.sum(axis=0)
print("row spine candidates:", [y for y in range(H) if rc[y] > 400][:20])
print("col spine candidates:", [x for x in range(W) if cc[x] > 300][:20])
