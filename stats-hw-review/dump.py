# -*- coding: utf-8 -*-
"""Dump text + tables + equation/math content of a docx in document order."""
import sys, os, io
from docx import Document
from docx.oxml.ns import qn

sys.stdout.reconfigure(encoding="utf-8")

M_NS = "http://schemas.openxmlformats.org/officeDocument/2006/math"
A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"


def omml_to_text(el):
    """Crude flatten of OMML math into readable text."""
    out = []

    def walk(node):
        tag = node.tag.split("}")[-1] if isinstance(node.tag, str) else ""
        if tag == "t":
            out.append(node.text or "")
            return
        if tag == "f":  # fraction
            num, den = [], []
            for child in node:
                ctag = child.tag.split("}")[-1]
                if ctag == "num":
                    num.append(child)
                elif ctag == "den":
                    den.append(child)
            out.append("(")
            for c in num:
                walk(c)
            out.append(")/(")
            for c in den:
                walk(c)
            out.append(")")
            return
        if tag == "rad":  # radical
            out.append("sqrt(")
            for child in node:
                walk(child)
            out.append(")")
            return
        if tag == "d":  # delimiter
            beg, end = "(", ")"
            for child in node:
                ctag = child.tag.split("}")[-1]
                if ctag == "dPr":
                    for pr in child:
                        ptag = pr.tag.split("}")[-1]
                        if ptag == "begChr":
                            beg = pr.get(qn("m:val"), beg)
                        elif ptag == "endChr":
                            end = pr.get(qn("m:val"), end)
            out.append(beg)
            for child in node:
                if child.tag.split("}")[-1] == "e":
                    walk(child)
            out.append(end)
            return
        if tag == "sSup":
            base, sup = None, None
            for child in node:
                ctag = child.tag.split("}")[-1]
                if ctag == "e":
                    base = child
                elif ctag == "sup":
                    sup = child
            walk(base) if base is not None else None
            out.append("^")
            out.append("{")
            walk(sup) if sup is not None else None
            out.append("}")
            return
        if tag == "sSub":
            base, sub = None, None
            for child in node:
                ctag = child.tag.split("}")[-1]
                if ctag == "e":
                    base = child
                elif ctag == "sub":
                    sub = child
            walk(base) if base is not None else None
            out.append("_")
            out.append("{")
            walk(sub) if sub is not None else None
            out.append("}")
            return
        if tag == "sSubSup":
            base = sub = sup = None
            for child in node:
                ctag = child.tag.split("}")[-1]
                if ctag == "e":
                    base = child
                elif ctag == "sub":
                    sub = child
                elif ctag == "sup":
                    sup = child
            walk(base) if base is not None else None
            out.append("_")
            out.append("{")
            walk(sub) if sub is not None else None
            out.append("}^{")
            walk(sup) if sup is not None else None
            out.append("}")
            return
        if tag == "nary":  # integral / sum
            chr_ = "sum"
            for child in node:
                if child.tag.split("}")[-1] == "naryPr":
                    for pr in child:
                        if pr.tag.split("}")[-1] == "chr":
                            chr_ = pr.get(qn("m:val"), chr_)
            out.append(f"{chr_}")
            for child in node:
                ctag = child.tag.split("}")[-1]
                if ctag in ("sub", "sup"):
                    out.append("_{" if ctag == "sub" else "^{")
                    walk(child)
                    out.append("}")
                elif ctag == "e":
                    out.append(" ")
                    walk(child)
            return
        for child in node:
            walk(child)

    walk(el)
    return "".join(out)


W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def para_text(p):
    """Text of a paragraph, expanding math runs and noting images."""
    el = p._p if hasattr(p, "_p") else p
    text = []
    for node in el.iter():
        if not isinstance(node.tag, str):
            continue
        ns = node.tag.split("}")[0][1:]
        tag = node.tag.split("}")[-1]
        if ns == W and tag == "t":
            text.append(node.text or "")
        elif tag == "blip" and ns == A_NS:
            text.append("⟦IMAGE⟧")
        elif ns == M_NS and tag in ("oMath", "oMathPara"):
            parent = node.getparent()
            pt = parent.tag.split("}")[-1] if isinstance(parent.tag, str) else ""
            if pt in ("oMathPara",) and tag == "oMath":
                continue
            text.append(" ⟦MATH:" + omml_to_text(node) + "⟧ ")
    return "".join(text)


def dump_table(tbl, indent=""):
    lines = []
    for ri, row in enumerate(tbl.rows):
        cells = []
        for cell in row.cells:
            sub = []
            for p in cell.paragraphs:
                sub.append(para_text(p).strip())
            for t in cell.tables:
                sub.extend(dump_table(t, indent + "    "))
            cells.append(" / ".join([s for s in sub if s]))
        lines.append(indent + f"R{ri}: " + " | ".join(cells))
    return lines


def main(path):
    doc = Document(path)
    body = doc.element.body
    out = []
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    for child in body.iterchildren():
        tag = child.tag.split("}")[-1] if isinstance(child.tag, str) else ""
        if tag == "p":
            p = Paragraph(child, doc)
            t = para_text(p)
            style = p.style.name if p.style is not None else ""
            if t.strip():
                out.append(f"[{style}] {t}")
            else:
                out.append("")
        elif tag == "tbl":
            out.append("=== TABLE ===")
            out.extend(dump_table(Table(child, doc)))
            out.append("=== /TABLE ===")
    print("\n".join(out))


if __name__ == "__main__":
    main(sys.argv[1])
