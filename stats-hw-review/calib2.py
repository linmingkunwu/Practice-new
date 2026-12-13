# -*- coding: utf-8 -*-
"""Locate x tick labels to calibrate x axis, then recompute r and OLS."""
import sys
from PIL import Image
import numpy as np

sys.stdout.reconfigure(encoding="utf-8")
img = Image.open(r"E:\Git\stats-hw-review\hw1_media\image6.png").convert("RGB")
a = np.asarray(img).astype(int)
H, W, _ = a.shape
R, G, B = a[:, :, 0], a[:, :, 1], a[:, :, 2]
dark = (R < 120) & (G < 120) & (B < 120)

# x tick labels live just under the axis line at y~450
band = dark[455:485, :]
colsum = band.sum(axis=0)
cols = [x for x in range(W) if colsum[x] > 0]
def group(v, gap=6):
    if not v: return []
    out, cur = [], [v[0]]
    for x in v[1:]:
        if x - cur[-1] <= gap: cur.append(x)
        else: out.append(cur); cur = [x]
    out.append(cur)
    return out
gs = group(cols)
print("x label clusters (center, width):")
for c in gs:
    print(f"   center={sum(c)/len(c):7.1f}  width={c[-1]-c[0]+1:3d}  [{c[0]}-{c[-1]}]")

# y tick labels just left of axis x~86
band2 = dark[:, 2:80]
rows = [y for y in range(H) if band2[y, :].sum() > 0]
print("\ny label clusters (center):")
for c in group(rows, gap=4):
    print(f"   center={sum(c)/len(c):7.1f}")
