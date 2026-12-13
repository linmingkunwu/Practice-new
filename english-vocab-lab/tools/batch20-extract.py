"""从真实正版教材 PDF 无损抽取连续 PDF 第 6—25 页的主扫描 JPEG。

只读取 PDF 内嵌的 DCTDecode 图像字节，不做重采样、不重新编码，
保证与上一阶段人工核对所用的 p006.jpg 等图像字节级一致。
输出 test-shots/batch20/pages/ 与 extract-meta.json（尺寸 + SHA-256）。
"""
import hashlib
import json
import os

from pypdf import PdfReader

PDF = r"D:/qqdownloads/HY新版专四词汇8000.pdf"
OUT_DIR = r"E:/Git/english-vocab-lab/test-shots/batch20/pages"
META = r"E:/Git/english-vocab-lab/test-shots/batch20/extract-meta.json"
FIRST, LAST = 6, 25

os.makedirs(OUT_DIR, exist_ok=True)
reader = PdfReader(PDF)
assert len(reader.pages) == 430, f"unexpected page count {len(reader.pages)}"

rows = []
for pno in range(FIRST, LAST + 1):
    page = reader.pages[pno - 1]
    xobj = page.get("/Resources", {}).get("/XObject")
    if not xobj:
        raise RuntimeError(f"page {pno}: no XObject")
    candidates = []
    for key, ref in xobj.items():
        obj = ref.get_object()
        if obj.get("/Subtype") != "/Image":
            continue
        if str(obj.get("/Filter")) != "/DCTDecode":
            continue
        w, h = int(obj.get("/Width")), int(obj.get("/Height"))
        candidates.append((w * h, w, h, str(key), obj))
    if not candidates:
        raise RuntimeError(f"page {pno}: no DCTDecode image")
    candidates.sort(reverse=True, key=lambda x: x[0])
    area, w, h, key, obj = candidates[0]
    raw = obj.get_data() if hasattr(obj, "get_data") else obj._data
    # DCTDecode 的原始字节即 JPEG 文件，直接写出，不解码再编码
    fp = os.path.join(OUT_DIR, "p%03d.jpg" % pno)
    with open(fp, "wb") as f:
        f.write(raw)
    rows.append({
        "page": pno,
        "file": "p%03d.jpg" % pno,
        "xobject": key,
        "size": [w, h],
        "bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "otherImages": [{"key": c[3], "size": [c[1], c[2]]} for c in candidates[1:]],
    })
    print("p%03d %s %dx%d %d bytes" % (pno, key, w, h, len(raw)), flush=True)

with open(META, "w", encoding="utf-8") as f:
    json.dump({
        "source": PDF,
        "totalPagesInPdf": len(reader.pages),
        "range": [FIRST, LAST],
        "method": "pypdf direct DCTDecode stream copy (lossless)",
        "note": "只抽取连续 20 页主扫描图，其余 410 页未读取图像。",
        "pages": rows,
    }, f, ensure_ascii=False, indent=1)
print("WROTE", META, "pages=", len(rows))
