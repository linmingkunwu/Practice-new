#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""真实 Gemini 识别结果验收统计。

原则：
- 只有存在真实模型返回（test-shots/gemini-raw/pXXX.response.json 且 run-summary 中该页 PASS）时才计算指标。
- 没有真实返回时，所有指标输出 BLOCKED，绝不编造任何准确率数字。
- 模型自报 confidence 只统计为「低置信度数量」，绝不当作准确率。

用法：python tools/gemini_score.py
"""
import glob
import json
import os
import re
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'test-shots', 'gemini-raw')
GT_PATH = os.path.join(ROOT, 'test-shots', 'real-book', 'ground-truth.json')
OUT = os.path.join(RAW, 'score-report.json')

METRIC_KEYS = [
    'spelling_accuracy', 'phonetic_accuracy', 'pos_accuracy', 'meaning_accuracy',
    'column_order_accuracy', 'entry_completeness', 'lesson_accuracy',
    'duplicate_count', 'missing_count', 'low_confidence_count',
]


def norm_word(s):
    s = unicodedata.normalize('NFKC', str(s or '')).strip().lower()
    return re.sub(r'[\s\-]+', ' ', s)


def norm_ipa(s):
    if s is None:
        return None
    t = unicodedata.normalize('NFKC', str(s)).strip()
    t = t.replace("'", 'ˈ').replace('`', 'ˈ').replace(':', 'ː')
    t = t.strip('/[] ')
    return re.sub(r'\s+', '', t)


def norm_pos(s):
    if s is None:
        return None
    t = unicodedata.normalize('NFKC', str(s)).lower()
    return t.replace('.', '').replace(' ', '')


def meaning_units(s):
    if not s:
        return []
    parts = re.split(r'[；;，,、/（）()\[\]【】]', str(s))
    return [p.strip() for p in parts if p.strip()]


def read_model_entries(page_no):
    """读取某页所有真实返回文件，合并词条（支持整页或左右栏分次调用）。"""
    entries, page_types, files = [], [], sorted(
        glob.glob(os.path.join(RAW, 'p%03d*.response.json' % page_no)))
    for f in files:
        try:
            obj = json.load(open(f, encoding='utf-8'))
        except Exception:
            continue
        cands = obj.get('candidates') or []
        if not cands:
            continue
        text = ''.join(p.get('text', '') for p in (cands[0].get('content') or {}).get('parts', [])
                       if isinstance(p, dict))
        text = re.sub(r'```(?:json)?', '', text).replace('```', '').strip()
        try:
            data = json.loads(text)
        except Exception:
            a, b = text.find('{'), text.rfind('}')
            if a < 0 or b <= a:
                continue
            try:
                data = json.loads(text[a:b + 1])
            except Exception:
                continue
        if data.get('pageType'):
            page_types.append(data['pageType'])
        for e in (data.get('entries') or []):
            if not isinstance(e, dict):
                continue
            entries.append({
                'word': e.get('word'),
                'phonetic': e.get('phonetic'),
                'pos': e.get('partOfSpeech') or e.get('pos'),
                'meaning': e.get('chineseMeaning') or e.get('meaning'),
                'column': str(e.get('column') or '').lower(),
                'lesson': e.get('lesson') or e.get('lessonTitle'),
                'confidence': e.get('confidence'),
                'needsReview': e.get('needsReview'),
                'continuesToNextColumn': e.get('continuesToNextColumn'),
                'file': os.path.basename(f),
            })
    return entries, page_types


def main():
    if not os.path.exists(GT_PATH):
        print('BLOCKED: 缺少 ground-truth.json')
        return 1
    gt = json.load(open(GT_PATH, encoding='utf-8'))
    gt_pages = {int(k): v for k, v in (gt.get('pages') or {}).items()}
    all_gt_words = set()
    for p in gt_pages.values():
        for e in p.get('entries', []):
            all_gt_words.add(norm_word(e.get('word')))

    preview_words = set()
    for col in ((gt.get('wordlistPreview') or {}).get('columns') or []):
        for w in col:
            preview_words.add(norm_word(w))

    summary = {}
    if os.path.exists(os.path.join(RAW, 'run-summary.json')):
        summary = json.load(open(os.path.join(RAW, 'run-summary.json'), encoding='utf-8'))
    results = summary.get('results') or []
    passed_pages = sorted({r.get('page') for r in results
                           if r.get('status') == 'PASS' and r.get('page') in gt_pages})
    requested_pages = summary.get('pages') or sorted(gt_pages)

    report = {
        'runAt': summary.get('runAt'), 'endpoint': summary.get('endpoint'),
        'model': summary.get('model'), 'prompt': summary.get('prompt'),
        'requestedPages': requested_pages, 'passedPages': passed_pages,
        'note': '指标只在真实模型返回存在时计算；模型 confidence 不是准确率。',
    }

    if not passed_pages:
        errs = {}
        for r in results:
            if r.get('status') != 'PASS':
                key = re.sub(r'\s+', ' ', str(r.get('error') or 'unknown'))[:200]
                errs[key] = errs.get(key, 0) + 1
        report.update({
            'status': 'BLOCKED',
            'blockedReason': errs or {'no-run': '未找到真实调用记录'},
            'metrics': {k: 'BLOCKED' for k in METRIC_KEYS},
            'conclusion': '没有任何页面获得真实 Gemini 返回，10 项验收指标全部无法计算。'
                          '不得宣称任何准确率，也不得用合成样本或本地 OCR 结果替代。',
        })
        os.makedirs(RAW, exist_ok=True)
        json.dump(report, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('STATUS: BLOCKED —— 无真实模型返回，指标全部无法计算')
        for e, n in (errs or {}).items():
            print('  x%d %s' % (n, e))
        print('报告已写入 %s' % OUT)
        return 0

    # ===== 有真实返回，逐项计算 =====
    spell_ok = spell_tot = 0
    ipa_ok = ipa_tot = 0
    pos_ok = pos_tot = 0
    mean_ok = mean_tot = 0
    lesson_ok = lesson_tot = 0
    missing = 0
    low_conf = 0
    duplicates = 0
    column_order = {}
    completeness = {}
    preview_leak = 0
    per_page = {}

    for pno in passed_pages:
        gtp = gt_pages[pno]
        gt_entries = gtp.get('entries') or []
        model, page_types = read_model_entries(pno)
        by_word = {}
        seen = {}
        for e in model:
            w = norm_word(e.get('word'))
            if not w:
                continue
            seen[w] = seen.get(w, 0) + 1
            if w not in by_word:
                by_word[w] = e
            c = e.get('confidence')
            try:
                c = float(c) if c is not None else None
            except Exception:
                c = None
            if (c is not None and c < 0.8) or e.get('needsReview'):
                low_conf += 1
            if w in preview_words and w not in all_gt_words:
                preview_leak += 1
        duplicates += sum(v - 1 for v in seen.values() if v > 1)

        p = {'spelling': [0, 0], 'phonetic': [0, 0], 'pos': [0, 0], 'meaning': [0, 0],
             'missing': 0, 'modelEntries': len(model), 'gtEntries': len(gt_entries),
             'pageTypes': page_types}
        for g in gt_entries:
            w = norm_word(g.get('word'))
            m = by_word.get(w)
            p['spelling'][1] += 1
            spell_tot += 1
            if not m:
                missing += 1
                p['missing'] += 1
                continue
            p['spelling'][0] += 1
            spell_ok += 1
            gi, mi = norm_ipa(g.get('phonetic')), norm_ipa(m.get('phonetic'))
            if gi is not None:
                ipa_tot += 1
                p['phonetic'][1] += 1
                if mi is not None and gi == mi:
                    ipa_ok += 1
                    p['phonetic'][0] += 1
            gp, mp = norm_pos(g.get('pos')), norm_pos(m.get('pos'))
            if gp:
                pos_tot += 1
                p['pos'][1] += 1
                if mp and (gp == mp or gp in mp or mp in gp):
                    pos_ok += 1
                    p['pos'][0] += 1
            gm, mm = g.get('meaning'), m.get('meaning')
            if gm:
                mean_tot += 1
                p['meaning'][1] += 1
                if mm and any(u in str(mm) for u in meaning_units(gm)):
                    mean_ok += 1
                    p['meaning'][0] += 1
            if g.get('lesson'):
                lesson_tot += 1
                if m.get('lesson') and norm_word(m['lesson']) == norm_word(g['lesson']):
                    lesson_ok += 1
        # 双栏顺序：所有 left 必须排在 right 之前
        cols = [e.get('column') for e in model if e.get('column') in ('left', 'right')]
        if 'left' in cols and 'right' in cols:
            last_left = max((i for i, c in enumerate(cols) if c == 'left'), default=-1)
            first_right = min((i for i, c in enumerate(cols) if c == 'right'), default=10 ** 6)
            column_order[pno] = (last_left < first_right)
        else:
            column_order[pno] = None
        completeness[pno] = {'model': len(model), 'gt': len(gt_entries)}
        per_page[pno] = p

    def ratio(a, b):
        return None if not b else round(a / b * 100, 1)

    order_vals = [v for v in column_order.values() if v is not None]
    total_model = sum(v['model'] for v in completeness.values())
    total_gt = sum(v['gt'] for v in completeness.values())
    report.update({
        'status': 'PARTIAL' if len(passed_pages) < len(requested_pages) else 'COMPLETE',
        'metrics': {
            'spelling_accuracy': {'value': ratio(spell_ok, spell_tot), 'correct': spell_ok, 'total': spell_tot, 'unit': '%'},
            'phonetic_accuracy': {'value': ratio(ipa_ok, ipa_tot), 'correct': ipa_ok, 'total': ipa_tot, 'unit': '%'},
            'pos_accuracy': {'value': ratio(pos_ok, pos_tot), 'correct': pos_ok, 'total': pos_tot, 'unit': '%'},
            'meaning_accuracy': {'value': ratio(mean_ok, mean_tot), 'correct': mean_ok, 'total': mean_tot,
                                 'unit': '%', 'method': '义项关键词包含启发式，需人工复核'},
            'column_order_accuracy': {'value': ratio(sum(1 for v in order_vals if v), len(order_vals)),
                                      'correct': sum(1 for v in order_vals if v), 'total': len(order_vals),
                                      'unit': '%', 'perPage': column_order},
            'entry_completeness': {'modelEntries': total_model, 'gtEntries': total_gt,
                                   'value': ratio(total_model, total_gt), 'unit': '%', 'perPage': completeness},
            'lesson_accuracy': {'value': ratio(lesson_ok, lesson_tot), 'correct': lesson_ok, 'total': lesson_tot, 'unit': '%'},
            'duplicate_count': duplicates,
            'missing_count': missing,
            'low_confidence_count': low_conf,
        },
        'previewLeakCount': preview_leak,
        'perPage': per_page,
        'conclusion': '以上为真实模型返回与人工基线的逐项比对结果。模型自报 confidence 未参与任何准确率计算。',
    })
    os.makedirs(RAW, exist_ok=True)
    json.dump(report, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('STATUS: %s，通过页 %s / 请求页 %s' % (report['status'], passed_pages, requested_pages))
    for k, v in report['metrics'].items():
        print('  %-24s %s' % (k, json.dumps(v, ensure_ascii=False) if isinstance(v, dict) else v))
    print('  previewLeakCount        %d' % preview_leak)
    print('报告已写入 %s' % OUT)
    return 0


if __name__ == '__main__':
    sys.exit(main())
