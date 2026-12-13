# -*- coding: utf-8 -*-
"""Extract scatter-plot marker centers from image6.png by colour segmentation,
then calibrate axes from gridlines and recompute r / regression."""
import sys
from PIL import Image
import numpy as np

sys.stdout.reconfigure(encoding="utf-8")

img = Image.open(r"E:\Git\stats-hw-review\hw1_media\image6.png").convert("RGB")
a = np.asarray(img).astype(int)
print("size:", img.size)

# Excel default series blue is ~ (68,114,196) = #4472C4
R, G, B = a[:, :, 0], a[:, :, 1], a[:, :, 2]
blue = (np.abs(R - 68) < 45) & (np.abs(G - 114) < 45) & (np.abs(B - 196) < 45)
print("blue px:", blue.sum())

ys, xs = np.nonzero(blue)
print("blue bbox x:", xs.min(), xs.max(), " y:", ys.min(), ys.max())

# connected components (simple flood fill via scipy-free union find on a coarse grid)
lab = np.zeros(blue.shape, dtype=int)
cur = 0
comps = []
from collections import deque
visited = np.zeros(blue.shape, dtype=bool)
for y0, x0 in zip(ys, xs):
    if visited[y0, x0]:
        continue
    cur += 1
    q = deque([(y0, x0)])
    visited[y0, x0] = True
    pts = []
    while q:
        y, x = q.popleft()
        pts.append((y, x))
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                ny, nx = y + dy, x + dx
                if 0 <= ny < blue.shape[0] and 0 <= nx < blue.shape[1] and blue[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))
    comps.append(pts)

print("components:", len(comps))
markers = []
for pts in comps:
    arr = np.array(pts)
    n = len(arr)
    if n < 80:      # ignore the legend swatch? no - keep and filter later by geometry
        continue
    cy, cx = arr[:, 0].mean(), arr[:, 1].mean()
    h = arr[:, 0].max() - arr[:, 0].min() + 1
    w = arr[:, 1].max() - arr[:, 1].min() + 1
    markers.append((cx, cy, n, w, h))
markers.sort(key=lambda t: (t[0], t[1]))
print(f"\n{'cx':>8} {'cy':>8} {'npx':>6} {'w':>4} {'h':>4}")
for m in markers:
    print(f"{m[0]:8.1f} {m[1]:8.1f} {m[2]:6d} {m[3]:4d} {m[4]:4d}")
