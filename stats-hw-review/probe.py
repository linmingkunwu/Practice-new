# -*- coding: utf-8 -*-
"""Probe a docx package: all w:t text anywhere, txbx, drawings, media files."""
import sys, zipfile, re
from lxml import etree

sys.stdout.reconfigure(encoding="utf-8")
W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
M = "http://schemas.openxmlformats.org/officeDocument/2006/math"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
V = "urn:schemas-microsoft-com:vml"

path = sys.argv[1]
z = zipfile.ZipFile(path)
print("=== MEMBERS ===")
for n in z.namelist():
    print(f"  {n:60s} {z.getinfo(n).file_size:>9d}")

for part in ("word/document.xml",):
    xml = z.read(part)
    root = etree.fromstring(xml)
    print(f"\n=== {part} ===")
    # all text runs in document order
    body = root.find(f"{{{W}}}body")
    seen = 0
    for p in root.iter(f"{{{W}}}p"):
        texts = [t.text or "" for t in p.iter(f"{{{W}}}t")]
        math = [etree.tostring(m, encoding="unicode") for m in p.iter(f"{{{M}}}oMath")]
        imgs = p.findall(f".//{{{A}}}blip")
        vimgs = p.findall(f".//{{{V}}}imagedata")
        line = "".join(texts)
        if line.strip() or imgs or vimgs or math:
            seen += 1
            print(f"P{seen:03d}|{line}")
            if imgs:
                for b in imgs:
                    print(f"      img embed={b.get(f'{{{R}}}embed')} name={b.get('name')} descr={(b.get('descr') or '')[:60]}")
            if vimgs:
                for b in vimgs:
                    print(f"      vml src={b.get(f'{{{R}}}id')}")
            if math:
                print(f"      math-count={len(math)}")
print("\n=== RELS ===")
print(z.read("word/_rels/document.xml.rels").decode("utf-8"))
