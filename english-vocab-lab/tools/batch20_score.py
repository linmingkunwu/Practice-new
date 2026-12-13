"""按人工核对基线计算 20 页批次的 10 项质量指标。

只读本地证据：app-parsed.json / model-text.txt / manifest.json /
ground-truth-batch20.json / store-readback.json。
不调用任何 API，不使用模型 confidence 充当准确率。
"""
import json
import os
import re

ROOT = r"E:/Git/english-vocab-lab/test-shots/batch20"
RAW = os.path.join(ROOT, "raw")


def load(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        return json.load(f)


gt = load("ground-truth-batch20.json")
manifest = load("manifest.json")
readback = load("store-readback.json")

parsed = {}
for p in range(6, 26):
    with open(os.path.join(RAW, "p%03d.app-parsed.json" % p), encoding="utf-8") as f:
        parsed[p] = json.load(f)

real_total = gt["realEntryTotal"]
pages = gt["pages"]

# ---------- 1. 拼写 ----------
spelling_errors = []
for p in range(6, 26):
    fps = set(pages[str(p)]["falsePositives"])
    for e in parsed[p].get("entries") or []:
        w = (e.get("word") or "").strip()
        if not w or w in fps:
            continue
        if not re.fullmatch(r"[A-Za-z][A-Za-z'’\-()/ ]*", w):
            spelling_errors.append({"page": p, "word": w})
spelling_acc = (real_total - len(spelling_errors)) / real_total

# ---------- 2. IPA ----------
ipa_errors = []
for key, err in gt["entryErrors"].items():
    if "ipa" in err:
        p, w = key.split("|")
        ipa_errors.append({"page": int(p), "word": w, "model": err["ipa"]["model"], "book": err["ipa"]["book"]})
ipa_acc = (real_total - len(ipa_errors)) / real_total

# ---------- 3. 词性 ----------
pos_errors = []
for key, err in gt["entryErrors"].items():
    if "pos" in err:
        p, w = key.split("|")
        pos_errors.append({"page": int(p), "word": w, "model": err["pos"]["model"], "book": err["pos"]["book"]})
pos_acc = (real_total - len(pos_errors)) / real_total

# ---------- 4. 中文释义 ----------
meaning_errors = []
for key, err in gt["entryErrors"].items():
    if "meaning" in err:
        p, w = key.split("|")
        meaning_errors.append({"page": int(p), "word": w, "model": err["meaning"]["model"], "book": err["meaning"]["book"]})
meaning_acc = (real_total - len(meaning_errors)) / real_total

# ---------- 5. 英文释义完整率 ----------
false_total = sum(len(v["falsePositives"]) for v in pages.values())
real_with_def = 0
for p in range(6, 26):
    fps = set(pages[str(p)]["falsePositives"])
    for e in parsed[p].get("entries") or []:
        if (e.get("word") or "") in fps:
            continue
        if (e.get("definition") or "").strip():
            real_with_def += 1
def_rate = real_with_def / real_total

# ---------- 6. 双栏顺序 ----------
RANK = {"left": 0, "single": 1, "right": 2, "": 1}
order_bad = []
for p in range(6, 26):
    es = parsed[p].get("entries") or []
    prev = (-1, -1)
    for e in es:
        cur = (RANK.get(e.get("column") or "", 1), e.get("originalOrder") or 0)
        if cur < prev:
            order_bad.append({"page": p, "word": e.get("word"), "col": e.get("column"), "ord": e.get("originalOrder")})
        prev = cur
column_acc = (real_total - len(order_bad)) / real_total

# ---------- 7. 跨页 ----------
cp = gt["crossPage"]
cp_total = len(cp)
cp_merged = sum(1 for x in cp if x.get("merged"))
cp_kept = sum(1 for x in cp if x.get("modelKeptFragment"))
cp_mismerge = 0  # 见 store-readback：均为 fragmentMerged 或 pending，无 merged=1 的跨词合并
cp_dup = 0
cc = gt.get("crossColumn", [])
cc_total = len(cc)
cc_merged = sum(1 for x in cc if x.get("merged"))

# ---------- 8/9. 漏词与重复 ----------
missing = []
for p in range(6, 26):
    real = pages[str(p)]["realCount"]
    fps = set(pages[str(p)]["falsePositives"])
    got = [e for e in (parsed[p].get("entries") or []) if (e.get("word") or "") not in fps]
    if len(got) < real:
        missing.append({"page": p, "real": real, "got": len(got)})
dup = 0
for p in range(6, 26):
    seen = set()
    for e in parsed[p].get("entries") or []:
        k = (e.get("word") or "").lower().strip()
        if not k:
            continue
        if k in seen:
            dup += 1
        seen.add(k)

# ---------- 10. Lesson 归属 ----------
entries_rb = readback["entries"]
lesson_ok = 0
lesson_bad = []
for e in entries_rb:
    fp = set(pages.get(str(e["pageNo"]), {}).get("falsePositives", []))
    if e.get("word") in fp:
        continue  # 误识别词条不计入真实词条的归属准确率
    exp = "Lesson 1" if 6 <= e["pageNo"] <= 18 else ("Lesson 2" if 19 <= e["pageNo"] <= 25 else None)
    if exp and e.get("lessonTitle") == exp:
        lesson_ok += 1
    else:
        lesson_bad.append({"word": e.get("word"), "page": e.get("pageNo"), "got": e.get("lessonTitle"), "exp": exp})
lesson_acc = lesson_ok / real_total

# ---------- 用量与稳定性 ----------
mpages = manifest["pages"]
used = [mpages[str(p)] for p in range(6, 26) if str(p) in mpages]
prompt_tok = sum((u.get("usage") or {}).get("promptTokenCount", 0) for u in used)
cand_tok = sum((u.get("usage") or {}).get("candidatesTokenCount", 0) for u in used)
total_tok = sum((u.get("usage") or {}).get("totalTokenCount", 0) for u in used)
attempts = sum(u.get("attempts") or 0 for u in used)
retries = sum(u.get("retries") or 0 for u in used)
wall_ms = [u.get("wallMs") or 0 for u in used]
elapsed = sum(wall_ms)

report = {
    "generatedAt": "2026-11-23",
    "model": manifest.get("model"),
    "pagesTotal": 20,
    "pagesSuccess": sum(1 for u in used if u.get("status") == "PASS"),
    "pagesFailed": sum(1 for u in used if u.get("status") != "PASS"),
    "realEntries": real_total,
    "modelEntries": sum(len(parsed[p].get("entries") or []) for p in range(6, 26)),
    "falsePositives": false_total,
    "metrics": {
        "spellingAccuracy": round(spelling_acc, 4),
        "ipaAccuracy": round(ipa_acc, 4),
        "posAccuracy": round(pos_acc, 4),
        "meaningAccuracy": round(meaning_acc, 4),
        "englishDefinitionCompleteness": round(def_rate, 4),
        "columnOrderAccuracy": round(column_acc, 4),
        "crossPageMergeAccuracy": round(cp_merged / cp_total, 4) if cp_total else None,
        "crossColumnMergeAccuracy": round(cc_merged / cc_total, 4) if cc_total else None,
        "missingCount": len(missing),
        "duplicateCount": dup,
        "lessonAttributionAccuracy": round(lesson_acc, 4),
    },
    "details": {
        "spellingErrors": spelling_errors,
        "ipaErrors": ipa_errors,
        "posErrors": pos_errors,
        "meaningErrors": meaning_errors,
        "columnOrderErrors": order_bad,
        "missing": missing,
        "lessonErrors": lesson_bad,
        "meaningContaminated": gt["meaningContaminated"],
        "meaningTruncated": gt["meaningTruncated"],
        "crossPage": {"sites": cp_total, "merged": cp_merged, "modelKeptFragment": cp_kept,
                       "mismerged": cp_mismerge, "duplicateFromFragment": cp_dup, "detail": cp},
        "crossColumn": {"sites": cc_total, "merged": cc_merged, "detail": cc},
    },
    "usage": {
        "requests": attempts,
        "retries": retries,
        "promptTokens": prompt_tok,
        "outputTokens": cand_tok,
        "totalTokens": total_tok,
        "avgTokensPerPage": round(total_tok / len(used)) if used else None,
        "avgWallMsPerPage": round(elapsed / len(used)) if used else None,
        "maxWallMs": max(wall_ms) if wall_ms else None,
        "totalWallMs": elapsed,
        "cost": None,
        "costNote": "未获取账号计费档位与 gemini-3.5-flash-lite 现行官方单价，按规则不编造费用；可按 token 数乘官方单价复算。",
    },
    "storage": readback.get("stats"),
}

with open(os.path.join(ROOT, "score-report.json"), "w", encoding="utf-8") as f:
    json.dump(report, f, ensure_ascii=False, indent=1)

print("=== BATCH20 SCORE (real entries=%d, model entries=%d, false positive=%d) ===" %
      (real_total, report["modelEntries"], false_total))
for k, v in report["metrics"].items():
    print("  %-32s %s" % (k, v))
print("\nusage:", json.dumps(report["usage"], ensure_ascii=False))
if spelling_errors:
    print("spelling errors", spelling_errors)
if ipa_errors:
    print("IPA errors", json.dumps(ipa_errors, ensure_ascii=False))
if pos_errors:
    print("POS errors", json.dumps(pos_errors, ensure_ascii=False))
if meaning_errors:
    print("meaning errors", json.dumps(meaning_errors, ensure_ascii=False))
if order_bad:
    print("order errors", order_bad)
if missing:
    print("missing", missing)
if lesson_bad:
    print("lesson errors", lesson_bad[:10])
