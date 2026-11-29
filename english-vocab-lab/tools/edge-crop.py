"""相邻页边缘区域裁切（真实扫描图，记录原始坐标）

为什么不按固定比例切：
- 本书 p6 有「单词预习+追记」大表和 Lesson 大标题，正文从约 47% 高度才开始；
  其他页正文从约 7% 开始。固定比例会把 p6 的预习表当成正文底部。
- 页眉 LessON 大标题、页脚页码都会被误当内容。必须先做行/列投影找真实正文边界。

方法（全部基于真实像素，不重采样原图）：
1. 灰度 + 二值（<200 视为墨迹），按 1/6 降采样做投影，速度快且足够定位。
2. 列投影：在 x∈[35%,65%] 找墨迹最少的一段作为栏间距 gutter。
3. 行投影：在 y∈[3.5%,95.5%] 内找首个/末个有明显墨迹的行，作为正文上下界
   （上限排除页脚页码，下限排除页眉）。
4. 上页底部带 = [contentBottom - BAND*H, contentBottom]；下页顶部带 = [contentTop, contentTop + BAND*H]。
5. 左右栏分别裁切，保留 x/y/w/h 与页宽高。

输出：edge/crops/*.png、edge/edge-crops.json、edge/preview-<pair>.png（仅供目视核对）
"""
import json
import os
import hashlib
from PIL import Image

ROOT = r"E:/Git/english-vocab-lab/test-shots/batch20"
PAGES = os.path.join(ROOT, "pages")
OUT = os.path.join(ROOT, "edge", "crops")
os.makedirs(OUT, exist_ok=True)

BAND = 0.30            # 边缘带高度占页高比例
SCAN_TOP = 0.035       # 正文扫描上界（排除页眉）
SCAN_BOT = 0.955       # 正文扫描下界（排除页脚页码）
INK = 200              # 灰度阈值：< 200 视为墨迹
REDUCE = 6             # 投影降采样倍数
MIN_INK_ROWS = 0.002   # 一行墨迹比例达到该值才算正文行
PAD_X = 6              # 栏边留白（避免切到字）

# 本批有词汇词条的页（练习页 17/18 无词条，不参与词条续接复核）
PAIRS = [(a, a + 1) for a in range(6, 25)]


def profile(im):
    """返回 (gutter_x, content_top, content_bottom, col_ranges)"""
    W, H = im.size
    small = im.convert("L").reduce(REDUCE)
    sw, sh = small.size
    bw = small.point(lambda v: 1 if v < INK else 0)
    data = list(bw.getdata())

    # 行墨迹
    row_ink = [0] * sh
    for y in range(sh):
        base = y * sw
        s = 0
        for x in range(sw):
            s += data[base + x]
        row_ink[y] = s / sw

    y0 = int(sh * SCAN_TOP)
    y1 = int(sh * SCAN_BOT)
    top = next((y for y in range(y0, y1) if row_ink[y] >= MIN_INK_ROWS), y0)
    bot = next((y for y in range(y1 - 1, y0, -1) if row_ink[y] >= MIN_INK_ROWS), y1)

    # 列墨迹（只统计正文行区间，避免页眉装饰干扰）
    col_ink = [0] * sw
    for y in range(top, bot + 1):
        base = y * sw
        for x in range(sw):
            col_ink[x] += data[base + x]
    denom = max(1, bot - top + 1)
    col_rate = [c / denom for c in col_ink]

    # 在中间 35%–65% 找墨迹最少的窗口作为 gutter
    lo, hi = int(sw * 0.35), int(sw * 0.65)
    win = max(6, int(sw * 0.02))
    best_x, best_v = (lo + hi) // 2, 1e9
    for x in range(lo, max(lo + 1, hi - win)):
        v = sum(col_rate[x:x + win]) / win
        if v < best_v:
            best_v, best_x = v, x + win // 2
    gutter = int(best_x * REDUCE)

    # 栏边界：gutter 两侧各留 PAD_X
    left = (int(W * 0.02), gutter - PAD_X)
    right = (gutter + PAD_X, int(W * 0.98))

    return {
        "w": W, "h": H,
        "gutterX": gutter,
        "contentTop": int(top * REDUCE), "contentBottom": int(bot * REDUCE),
        "cols": {"left": list(left), "right": list(right)},
    }


def crop(im, box, name):
    x1, y1, x2, y2 = [int(round(v)) for v in box]
    x1 = max(0, x1); y1 = max(0, y1)
    x2 = min(im.size[0], x2); y2 = min(im.size[1], y2)
    if x2 - x1 < 8 or y2 - y1 < 8:
        return None
    c = im.crop((x1, y1, x2, y2))
    fp = os.path.join(OUT, name)
    c.save(fp, "PNG", optimize=True)
    raw = open(fp, "rb").read()
    g = c.convert("L").reduce(4)
    d = list(g.point(lambda v: 1 if v < INK else 0).getdata())
    ink = sum(d) / max(1, len(d))
    return {
        "file": name, "x": x1, "y": y1, "w": x2 - x1, "h": y2 - y1,
        "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
        "inkRatio": round(ink, 5), "blank": ink < 0.002,
    }


def preview(items, path):
    """items = [(Image, box), ...]；把各区域从各自页面裁出后纵向拼接，仅用于人工目视核对。"""
    ims = [im.crop((int(b[0]), int(b[1]), int(b[2]), int(b[3]))) for im, b in items]
    maxw = max(i.size[0] for i in ims)
    totalh = sum(i.size[1] for i in ims) + 12 * (len(ims) - 1) + 8
    canvas = Image.new("RGB", (maxw + 8, totalh), "white")
    y = 4
    for c in ims:
        canvas.paste(c, (4, y))
        y += c.size[1] + 12
    canvas.thumbnail((900, 4200))
    canvas.save(path, "PNG")
    return path


page_info = {}
images = {}
for p in range(6, 26):
    fp = os.path.join(PAGES, "p%03d.jpg" % p)
    im = Image.open(fp)
    im.load()
    images[p] = im
    info = profile(im)
    page_info[str(p)] = info
    print("p%-3d %dx%d gutter=%d contentTop=%d contentBottom=%d cols=%s" %
          (p, info["w"], info["h"], info["gutterX"], info["contentTop"], info["contentBottom"], info["cols"]))

pairs_out = []
for prev, cur in PAIRS:
    ip, ic = page_info[str(prev)], page_info[str(cur)]
    Hp, Hc = ip["h"], ic["h"]
    band_p = int(Hp * BAND)
    band_c = int(Hc * BAND)

    specs = []
    for side in ("left", "right"):
        x1, x2 = ip["cols"][side]
        specs.append(dict(key="A" if side == "left" else "B", side=side, edge="prevBottom", page=prev,
                          box=(x1, max(ip["contentTop"], ip["contentBottom"] - band_p), x2, ip["contentBottom"])))
    for side in ("left", "right"):
        x1, x2 = ic["cols"][side]
        specs.append(dict(key="C" if side == "left" else "D", side=side, edge="curTop", page=cur,
                          box=(x1, ic["contentTop"], x2, min(ic["contentBottom"], ic["contentTop"] + band_c))))

    crops = []
    for s in specs:
        name = "e%03d_%03d_%s_%s_%s.png" % (prev, cur, s["key"], s["side"], s["edge"])
        rec = crop(images[s["page"]], s["box"], name)
        if rec:
            rec.update({"key": s["key"], "side": s["side"], "edge": s["edge"], "page": s["page"]})
            crops.append(rec)
    pairs_out.append({"prev": prev, "cur": cur, "crops": crops})
    print("pair %d->%d: %d crops, blank=%s" % (prev, cur, len(crops), [c["blank"] for c in crops]))

# 目视预览：取 6->7、22->23、24->25 三组（每块从各自页面裁切）
for prev, cur in [(6, 7), (22, 23), (24, 25)]:
    ip, ic = page_info[str(prev)], page_info[str(cur)]
    items = [
        (images[prev], (ip["cols"]["left"][0], max(ip["contentTop"], ip["contentBottom"] - int(ip["h"] * BAND)), ip["cols"]["left"][1], ip["contentBottom"])),
        (images[prev], (ip["cols"]["right"][0], max(ip["contentTop"], ip["contentBottom"] - int(ip["h"] * BAND)), ip["cols"]["right"][1], ip["contentBottom"])),
        (images[cur], (ic["cols"]["left"][0], ic["contentTop"], ic["cols"]["left"][1], min(ic["contentBottom"], ic["contentTop"] + int(ic["h"] * BAND)))),
        (images[cur], (ic["cols"]["right"][0], ic["contentTop"], ic["cols"]["right"][1], min(ic["contentBottom"], ic["contentTop"] + int(ic["h"] * BAND)))),
    ]
    preview(items, os.path.join(ROOT, "edge", "preview-%d-%d.png" % (prev, cur)))

pay = {
    "band": BAND, "inkThreshold": INK, "reduce": REDUCE,
    "note": "坐标均为原始扫描图像素坐标，未对原图重采样；裁切图为无损 PNG。",
    "pages": page_info, "pairs": pairs_out,
}
with open(os.path.join(ROOT, "edge", "edge-crops.json"), "w", encoding="utf-8") as f:
    json.dump(pay, f, ensure_ascii=False, indent=1)
print("\nwrote edge/edge-crops.json, %d pairs, %d crops" %
      (len(pairs_out), sum(len(x["crops"]) for x in pairs_out)))
