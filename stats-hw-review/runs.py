# -*- coding: utf-8 -*-
"""Dump paragraph/run structure for paragraphs containing given markers."""
import sys
from docx import Document
sys.stdout.reconfigure(encoding="utf-8")

path = sys.argv[1]
markers = sys.argv[2:]
doc = Document(path)
print(f"### {path}")
for i, p in enumerate(doc.paragraphs):
    t = p.text
    if any(m in t for m in markers):
        print(f"\n--- para[{i}] style={p.style.name!r} ---")
        print(f"FULL: {t}")
        for j, r in enumerate(p.runs):
            f = r.font
            print(f"   run[{j}]: {r.text!r}  bold={r.bold} size={f.size} name={f.name} eastasia?")
print("\n### TABLES")
for ti, tbl in enumerate(doc.tables):
    for ri, row in enumerate(tbl.rows):
        for ci, cell in enumerate(row.cells):
            for p in cell.paragraphs:
                if any(m in p.text for m in markers):
                    print(f"\n--- tbl={ti} R{ri}C{ci} ---")
                    print(f"FULL: {p.text}")
                    for j, r in enumerate(p.runs):
                        print(f"   run[{j}]: {r.text!r} bold={r.bold} size={r.font.size}")
