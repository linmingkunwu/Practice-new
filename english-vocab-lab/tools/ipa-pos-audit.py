"""音标 / 词性专项核对（规则筛查 + 人工核对清单）

不修改人工基线，不计算"准确率"，只做两件事：
1. 用确定性规则筛出「可能有问题」的词条（缺失、格式异常、多音多词性未拆、ɪ/i 混用等）；
2. 输出逐条核对表，标注哪些已人工核对（ground-truth 已确认的错误）、哪些仍待人工。

已知错误的核对结果来自 ground-truth-batch20.json 的 entryErrors，不重复判定。
"""
import json
import os
import re

ROOT = r"E:/Git/english-vocab-lab/test-shots/batch20"
RAW = os.path.join(ROOT, "raw")
POS = r"(?:vt|vi|v|n|a|adj|ad|adv|prep|conj|pron|num|art|int)\."

gt = json.load(open(os.path.join(ROOT, "ground-truth-batch20.json"), encoding="utf-8"))
known = gt["entryErrors"]          # "page|word" -> {ipa/pos/meaning: {model, book}}

rows = []
for p in range(6, 26):
    d = json.load(open(os.path.join(RAW, "p%03d.app-parsed.json" % p), encoding="utf-8"))
    fps = set(gt["pages"][str(p)]["falsePositives"])
    for e in d.get("entries") or []:
        w = (e.get("word") or "").strip()
        if not w or w in fps:
            continue
        ph = (e.get("phonetic") or "").strip()
        pos = (e.get("pos") or "").strip()
        flags = []
        if not ph:
            flags.append("phonetic-missing")
        if not pos:
            flags.append("pos-missing")
        if ph and not re.search(r"/[^/]+/", ph):
            flags.append("ipa-no-slash")
        if re.search(r"(?<![A-Za-z])I(?=[ˈˌ]|[^A-Za-z])", ph):
            flags.append("ipa-capital-I")
        if re.search(POS, ph):
            flags.append("ipa-pos-mixed")
        if "(r)" in ph:
            flags.append("ipa-optional-r")
        ipas = re.findall(r"/[^/]+/", ph)
        if len(ipas) >= 2 and len(re.findall(POS, pos)) <= 1:
            flags.append("multi-ipa-single-pos")
        if re.search(r"[\s/]", w):
            flags.append("compound-headword")
        rows.append({
            "page": p, "word": w, "phonetic": ph, "pos": pos,
            "column": e.get("column"), "originalOrder": e.get("originalOrder"),
            "flags": flags,
            "knownError": known.get("%d|%s" % (p, w), None),
            "needsManual": bool(flags) and ("%d|%s" % (p, w)) not in known,
        })

total = len(rows)
flag_counts = {}
for r in rows:
    for f in r["flags"]:
        flag_counts[f] = flag_counts.get(f, 0) + 1

known_rows = [r for r in rows if r["knownError"]]
manual_rows = [r for r in rows if r["needsManual"]]
clean = [r for r in rows if not r["flags"] and not r["knownError"]]

out = {
    "method": "确定性规则筛查 + 人工基线核对；不修改基线，不把模型 confidence 当准确率。",
    "realEntries": total,
    "knownErrorCount": len(known_rows),
    "ruleFlaggedCount": len(manual_rows),
    "cleanCount": len(clean),
    "flagCounts": flag_counts,
    "knownErrors": [{
        "page": r["page"], "word": r["word"], "model": {"phonetic": r["phonetic"], "pos": r["pos"]},
        "book": r["knownError"], "flags": r["flags"]
    } for r in known_rows],
    "needsManual": [{
        "page": r["page"], "word": r["word"], "phonetic": r["phonetic"], "pos": r["pos"],
        "column": r["column"], "originalOrder": r["originalOrder"], "flags": r["flags"]
    } for r in manual_rows],
    "note": "needsManual 是规则命中的待人工项，不代表确定错误；clean 仅表示未触发规则，也不等于逐字符核对通过。",
}
with open(os.path.join(ROOT, "ipa-pos-audit.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)

print("=== IPA/POS AUDIT ===")
print("real entries =", total, "| known errors =", len(known_rows), "| rule flagged =", len(manual_rows), "| clean =", len(clean))
print("flag counts:", json.dumps(flag_counts, ensure_ascii=False))
print("\n-- known errors (人工基线已确认) --")
for r in known_rows:
    print("  p%-2d %-12s ph=%-22s pos=%-8s flags=%s" % (r["page"], r["word"], r["phonetic"][:22], r["pos"][:8], ",".join(r["flags"])))
print("\n-- needs manual (规则命中，未核对) --")
for r in manual_rows:
    print("  p%-2d %-16s ph=%-24s pos=%-10s %s" % (r["page"], r["word"], r["phonetic"][:24], r["pos"][:10], ",".join(r["flags"])))
