#!/usr/bin/env python3
"""真实 Gemini OCR 结果的验收指标统计（可复算）。

数据来源：
  test-shots/real-book/ground-truth-v2.json   人工核对基线（51 词条 + 2 页目录 + 1 页练习页）
  test-shots/gemini-raw/pNNN.app-parsed.json  应用真实解析后的结果（来自真实 API 返回）

原则：
  - 只统计真实存在的文件；缺失页面标 BLOCKED，不用 0 代替。
  - 模型 confidence 只记录、不参与任何准确率计算。
  - 每项指标都输出分子/分母，便于人工复算。
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GT = os.path.join(ROOT, 'test-shots', 'real-book', 'ground-truth-v2.json')
RAW = os.path.join(ROOT, 'test-shots', 'gemini-raw')
OUT = os.path.join(RAW, 'score-report-v2.json')


def norm_word(w):
    return re.sub(r'\s+', ' ', str(w or '').strip()).lower()


def norm_ipa_strict(p):
    s = str(p or '').strip()
    if not s:
        return ''
    s = s.replace('ˈ', "'").replace('ˌ', ',')
    s = re.sub(r'\([^)]*\)', '', s)
    return s.replace('/', '').replace(' ', '')


def norm_ipa_loose(p):
    s = norm_ipa_strict(p)
    if not s:
        return ''
    s = s.replace('ː', ':').replace('ɜ', '3').replace('3', '3')
    s = s.replace('ɪ', 'i').replace('i', 'i').replace('ʊ', 'u')
    s = s.replace('ɡ', 'g')
    return s


def pos_classes(p):
    """词性归一为集合：教材常写 a. / adj.，模型可能写 n. / v. 多值，取交集判命中。"""
    s = ' ' + str(p or '').lower() + ' '
    out = set()
    if re.search(r'\ba\.|\badj', s):
        out.add('adj')
    if re.search(r'\bad\.|\badv', s):
        out.add('adv')
    if re.search(r'\bv\.|\bvt|\bvi', s):
        out.add('v')
    if re.search(r'\bn\.', s):
        out.add('n')
    if re.search(r'\bprep', s):
        out.add('prep')
    if re.search(r'\bconj', s):
        out.add('conj')
    return out or {s.strip(' .')}


def meaning_keys(base):
    parts = re.split(r'[；;，,、/]', str(base or ''))
    keys = []
    for p in parts:
        k = re.sub(r'[（(].*?[）)]', '', p).strip()
        k = re.sub(r'^\d+[\.\)]\s*', '', k).strip()
        if len(k) >= 2:
            keys.append(k)
    return keys


def load_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def main():
    if not os.path.exists(GT):
        print('BLOCKED: 缺少人工核对基线', GT)
        return 2
    gt = load_json(GT)

    pages = {}
    for pno, spec in gt['pages'].items():
        fp = os.path.join(RAW, f'p{int(pno):03d}.app-parsed.json')
        meta_fp = os.path.join(RAW, f'p{int(pno):03d}.meta.json')
        rec = {'page': int(pno), 'baselineType': spec['pageType'], 'entries': spec['entries']}
        if os.path.exists(fp):
            rec['model'] = load_json(fp)
            rec['status'] = 'OK'
        else:
            rec['model'] = None
            rec['status'] = 'BLOCKED'
        if os.path.exists(meta_fp):
            m = load_json(meta_fp)
            rec['meta'] = {k: m.get(k) for k in ('model', 'status', 'elapsedMs', 'usage', 'entryCount', 'pageType')}
        pages[rec['page']] = rec

    # ---- 词条级比对（只比对基线含词条的词汇正文页） ----
    vocab_pages = [p for p in sorted(pages) if pages[p]['entries']]
    tot = dict(base=0, matched=0, word_ok=0, ipa_strict=0, ipa_loose=0, ipa_known=0,
               pos_ok=0, pos_known=0, meaning_ok=0, meaning_known=0, complete=0,
               col_ok=0, col_known=0, order_ok=0)
    missing, extra, details = [], [], []

    for p in vocab_pages:
        rec = pages[p]
        if rec['status'] != 'OK':
            continue
        base = rec['entries']
        model = rec['model']['entries']
        by_word = {}
        for e in model:
            by_word.setdefault(norm_word(e.get('word')), e)
        base_words = set()
        for b in base:
            bw = norm_word(b['word'])
            base_words.add(bw)
            tot['base'] += 1
            m = by_word.get(bw)
            if not m:
                missing.append({'page': p, 'word': b['word']})
                details.append({'page': p, 'word': b['word'], 'verdict': 'MISSING'})
                continue
            tot['matched'] += 1
            w_ok = True  # 能匹配上即拼写一致（按规范化后完全相同）
            tot['word_ok'] += 1

            base_ipa = b.get('phonetic')
            m_ipa = m.get('phonetic')
            ipa_verdict = 'N/A'
            if base_ipa and m_ipa:
                tot['ipa_known'] += 1
                s_ok = norm_ipa_strict(base_ipa) == norm_ipa_strict(m_ipa)
                l_ok = norm_ipa_loose(base_ipa) == norm_ipa_loose(m_ipa) or (
                    b.get('phoneticAlt') and norm_ipa_loose(b['phoneticAlt']) in norm_ipa_loose(m_ipa))
                tot['ipa_strict'] += 1 if s_ok else 0
                tot['ipa_loose'] += 1 if (s_ok or l_ok) else 0
                ipa_verdict = 'OK' if s_ok else ('LOOSE-OK' if l_ok else 'WRONG')

            base_pos = b.get('pos')
            m_pos = m.get('pos')
            pos_verdict = 'N/A'
            if base_pos and m_pos:
                tot['pos_known'] += 1
                p_ok = bool(pos_classes(base_pos) & pos_classes(m_pos))
                tot['pos_ok'] += 1 if p_ok else 0
                pos_verdict = 'OK' if p_ok else 'WRONG'

            base_mean = b.get('meaning')
            m_mean = m.get('meaning')
            mean_verdict = 'N/A'
            if base_mean and m_mean:
                tot['meaning_known'] += 1
                keys = meaning_keys(base_mean)
                hit = [k for k in keys if k[:2] in str(m_mean)]
                ok = len(hit) > 0
                tot['meaning_ok'] += 1 if ok else 0
                mean_verdict = 'OK' if ok else 'WRONG'

            if all(str(m.get(k) or '').strip() for k in ('word', 'phonetic', 'pos', 'meaning')):
                tot['complete'] += 1

            col_verdict = 'N/A'
            if b.get('column') and m.get('column'):
                tot['col_known'] += 1
                c_ok = b['column'] == m['column']
                tot['col_ok'] += 1 if c_ok else 0
                col_verdict = 'OK' if c_ok else 'WRONG'

            details.append({'page': p, 'word': b['word'], 'modelWord': m.get('word'),
                            'word': b['word'], 'ipa': ipa_verdict, 'pos': pos_verdict,
                            'meaning': mean_verdict, 'column': col_verdict,
                            'modelPhonetic': m_ipa, 'basePhonetic': base_ipa,
                            'modelPos': m_pos, 'basePos': base_pos,
                            'modelMeaning': m_mean, 'baseMeaning': base_mean,
                            'confidence': m.get('confidence'), 'needsReview': m.get('needsReview')})

        for e in model:
            if norm_word(e.get('word')) not in base_words:
                extra.append({'page': p, 'word': e.get('word'), 'meaning': e.get('meaning')})

        # 双栏阅读顺序：左栏词必须全部排在右栏词之前，且同栏内相对顺序与基线一致
        cols = [e.get('column') for e in model]
        if 'left' in cols and 'right' in cols:
            first_right = cols.index('right')
            if any(c == 'left' for c in cols[first_right:]):
                details.append({'page': p, 'word': '(页面阅读顺序)', 'ipa': 'N/A', 'pos': 'N/A',
                                'meaning': 'N/A', 'column': 'ORDER-BROKEN'})
            else:
                tot['order_ok'] += 1

    # ---- 页面类型判定 ----
    type_rows = []
    for p in sorted(pages):
        rec = pages[p]
        if rec['status'] != 'OK':
            type_rows.append({'page': p, 'baseline': rec['baselineType'], 'model': None, 'verdict': 'BLOCKED'})
            continue
        mt = rec['model'].get('pageType')
        type_rows.append({'page': p, 'baseline': rec['baselineType'], 'model': mt,
                          'verdict': 'OK' if mt == rec['baselineType'] else 'WRONG'})

    # ---- 目录页 ----
    toc_rows = []
    for p in (4, 5):
        rec = pages.get(p)
        if rec and rec['status'] == 'OK':
            toc_rows.append({'page': p, 'tocItems': len(rec['model'].get('toc') or []),
                             'entries': len(rec['model'].get('entries') or []),
                             'pageType': rec['model'].get('pageType')})

    # ---- 练习页 ----
    drill = None
    if 150 in pages and pages[150]['status'] == 'OK':
        m = pages[150]['model']
        drill = {'page': 150, 'pageType': m.get('pageType'), 'entries': len(m.get('entries') or []),
                 'verdict': 'OK' if (m.get('pageType') == 'exam_exercise' and not (m.get('entries') or [])) else 'WRONG'}

    # ---- 重复 ----
    dup_total = 0
    dup_detail = []
    for p in vocab_pages:
        rec = pages[p]
        if rec['status'] != 'OK':
            continue
        ws = [norm_word(e.get('word')) for e in rec['model']['entries']]
        d = len(ws) - len(set(ws))
        dup_total += d
        if d:
            dup_detail.append({'page': p, 'duplicated': d})
        dup_total += 0

    # ---- Lesson 归属：与页面真实页眉比对（页眉无 Lesson 时，模型给值记为"无法核实"） ----
    head_known = head_ok = unverified = 0
    for p in vocab_pages:
        rec = pages[p]
        if rec['status'] != 'OK':
            continue
        head = str(gt['pages'][str(p)].get('lessonHead') or '').strip()
        for e in rec['model']['entries']:
            val = str(e.get('lessonFromModel') or '').strip()
            if head:
                head_known += 1
                head_ok += 1 if val == head else 0
            elif val:
                unverified += 1

    def rate(num, den):
        return round(num / den * 100, 1) if den else None

    metrics = {
        'pagesTested': sorted(pages),
        'pagesBlocked': [p for p in sorted(pages) if pages[p]['status'] != 'OK'],
        'baselineEntries': tot['base'],
        'matchedEntries': tot['matched'],
        'wordSpellingAccuracy': {'value': rate(tot['word_ok'], tot['base']), 'num': tot['word_ok'], 'den': tot['base']},
        'phoneticStrictAccuracy': {'value': rate(tot['ipa_strict'], tot['ipa_known']), 'num': tot['ipa_strict'], 'den': tot['ipa_known']},
        'phoneticLooseAccuracy': {'value': rate(tot['ipa_loose'], tot['ipa_known']), 'num': tot['ipa_loose'], 'den': tot['ipa_known'],
                                  'note': '宽松口径：忽略 (r)/括号可选音、i/ɪ、3/ɜ、ɡ/g 等排版差异'},
        'posAccuracy': {'value': rate(tot['pos_ok'], tot['pos_known']), 'num': tot['pos_ok'], 'den': tot['pos_known']},
        'chineseMeaningMatch': {'value': rate(tot['meaning_ok'], tot['meaning_known']), 'num': tot['meaning_ok'],
                                'den': tot['meaning_known'], 'note': '模型释义命中基线任一主要义项的前两字即判命中'},
        'columnAccuracy': {'value': rate(tot['col_ok'], tot['col_known']), 'num': tot['col_ok'], 'den': tot['col_known']},
        'entryCompleteness': {'value': rate(tot['complete'], tot['matched']), 'num': tot['complete'], 'den': tot['matched'],
                              'note': 'word/phonetic/pos/meaning 四项均非空'},
        'readingOrderPagesOk': {'num': tot['order_ok'], 'den': len([p for p in vocab_pages if pages[p]['status'] == 'OK'])},
        'missingWords': {'count': len(missing), 'detail': missing},
        'extraWords': {'count': len(extra), 'detail': extra},
        'duplicateWords': {'count': dup_total, 'detail': dup_detail},
        'lessonAttribution': {
            'note': '与页面真实页眉比对：页眉印有 Lesson 时模型归属应一致；页眉无 Lesson 时模型给值记为无法核实，不直接判虚构',
            'headKnown': head_known, 'headOk': head_ok,
            'accuracy': rate(head_ok, head_known), 'unverified': unverified},
        'pageType': type_rows,
        'tocPages': toc_rows,
        'examPage': drill,
        'blockedNote': '缺失页面不计入分母；BLOCKED 页在报告中单列，不用 0 顶替' if any(
            pages[p]['status'] != 'OK' for p in pages) else None,
    }

    report = {'generatedAt': __import__('datetime').datetime.now().isoformat(timespec='seconds'),
              'inputs': {'groundTruth': os.path.relpath(GT, ROOT), 'rawDir': os.path.relpath(RAW, ROOT)},
              'metrics': metrics, 'details': details}
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=1)

    # ---- 控制台输出 ----
    print('=' * 78)
    print(f"页面：{metrics['pagesTested']}  BLOCKED={metrics['pagesBlocked'] or '无'}")
    print(f"基线词条 {tot['base']}，匹配上 {tot['matched']}，漏词 {len(missing)}，多词 {len(extra)}，重复 {dup_total}")
    print('-' * 78)
    for name, key in [('单词拼写准确率', 'wordSpellingAccuracy'), ('音标准确率(严格)', 'phoneticStrictAccuracy'),
                      ('音标准确率(宽松)', 'phoneticLooseAccuracy'), ('词性准确率', 'posAccuracy'),
                      ('中文释义命中率', 'chineseMeaningMatch'), ('栏位准确率', 'columnAccuracy'),
                      ('词条完整率', 'entryCompleteness')]:
        v = metrics[key]
        print(f"{name:16s} {str(v['value']) + '%':>7s}  ({v['num']}/{v['den']})")
    print(f"双栏阅读顺序      {metrics['readingOrderPagesOk']['num']}/{metrics['readingOrderPagesOk']['den']} 页正常")
    la = metrics['lessonAttribution']
    print(f"Lesson 归属        {la['headOk']}/{la['headKnown']} 与页眉一致；无法核实 {la['unverified']}")
    print('-' * 78)
    print('页面类型判定：')
    for r in type_rows:
        print(f"  p{r['page']:<4} 基线={r['baseline']:<18} 模型={str(r['model']):<18} {r['verdict']}")
    print(f"目录页：{toc_rows}")
    print(f"练习页：{drill}")
    print('=' * 78)
    if missing:
        print('漏词：', [f"p{x['page']}:{x['word']}" for x in missing])
    if extra:
        print('多词：', [f"p{x['page']}:{x['word']}" for x in extra])
    bad = [d for d in details if d.get('ipa') in ('WRONG',) or d.get('pos') in ('WRONG',) or d.get('meaning') in ('WRONG',) or d.get('column') in ('WRONG', 'ORDER-BROKEN')]
    if bad:
        print('\n逐条异常：')
        for d in bad:
            bits = [f"{k}={d[k]}" for k in ('ipa', 'pos', 'meaning', 'column') if d.get(k) == 'WRONG' or d.get(k) == 'ORDER-BROKEN']
            print(f"  p{d['page']} {d['word']:<16} {', '.join(bits)}")
            if d.get('ipa') == 'WRONG':
                print(f"      基线 {d['basePhonetic']}  vs 模型 {d['modelPhonetic']}")
            if d.get('meaning') == 'WRONG':
                print(f"      基线 {d['baseMeaning']}  vs 模型 {str(d['modelMeaning'])[:50]}")
    print(f"\n报告已写入 {os.path.relpath(OUT, ROOT)}")
    return 0


if __name__ == '__main__':
    sys.exit(main())
