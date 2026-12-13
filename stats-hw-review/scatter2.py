# -*- coding: utf-8 -*-
"""Full blue-component inventory + zoom crops around each marker column."""
import sys
from PIL import Image
import numpy as np
from collections import deque

sys.stdout.reconfigure(encoding="utf-8")
img = Image.open(r"E:\Git\stats-hw-review\hw1_media\image6.png").convert("RGB")
a = np.asarray(img).astype(int)
R, G, B = a[:, :, 0], a[:, :, 1], a[:, :, 2]
blue = (B > 140) & (B - R > 60) & (B - G > 20)
print("blue px:", blue.sum())

ys, xs = np.nonzero(blue)
visited = np.zeros(blue.shape, dtype=bool)
comps = []
for y0, x0 in zip(ys, xs):
    if visited[y0, x0]:
        continue
    q = deque([(y0, x0)]); visited[y0, x0] = True; pts = []
    while q:
        y, x = q.popleft(); pts.append((y, x))
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                ny, nx = y + dy, x + dx
                if 0 <= ny < blue.shape[0] and 0 <= nx < blue.shape[1] and blue[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True; q.append((ny, nx))
    comps.append(pts)

print(f"components: {len(comps)}")
for pts in sorted(comps, key=lambda p: len(p), reverse=True):
    arr = np.array(pts)
    print(f"  npx={len(pts):4d} cx={arr[:,1].mean():7.1f} cy={arr[:,0].mean():7.1f} "
          f"w={arr[:,1].max()-arr[:,1].min()+1:3d} h={arr[:,0].max()-arr[:,0].min()+1:3d} "
          f"xr=[{arr[:,1].min()},{arr[:,1].max()}] yr=[{arr[:,0].min()},{arr[:,0].max()}]")

# zoom crops: plot area per x column
for i, cx in enumerate([152, 220, 288, 356, 424, 492, 560, 628, 696]):
    box = (cx - 22, 95, cx + 22, 450)
    crop = img.crop(box).resize(((box[2]-box[0])*4, (box[3]-box[1])*4), Image.NEAREST)
    crop.save(rf"E:\Git\stats-hw-review\col_{i+2}.png")
print("crops saved")
