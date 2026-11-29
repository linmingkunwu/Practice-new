#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""双引擎对比：只以人工参照集为准，不使用模型自报 confidence。"""
import json, os, re, difflib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REAL = os.path.join(BASE, 'test-shots', 'sf-real')
ref = json.load(open(os.path.join(REAL, 'reference-pages.json'), encoding='utf-8'))
pages = [int(p) for p in ref['pages'].keys()]


def load_json_text(path):
    t = open(path, encoding='utf-8').read().strip()
    t = re.sub(r'^```(?:json)?\s*', '', t)
    t = re.sub(r'\s*```$', '', t)
    return json.loads(t)


def norm_word(w):
    return re.sub(r'\s+', ' ', str(w or '').strip()).lower()


def norm_ipa(s):
    s = str(s or '').strip()
    s = s.replace('’', "'").replace('ʹ', "'").replace('ˈ', "'")
    s = s.replace('：', ':').replace('ː', ':')
    s = re.sub(r'[\s/\[\]]', '', s)
    return s


def norm_pos(s):
    s = re.sub(r'[\s.]', '', str(s or '').lower())
    return {'adj': 'a', 'ad': 'ad', 'adv': 'ad', 'n': 'n', 'v': 'v', 'vt': 'vt', 'vi': 'vi'}.get(s, s)


def norm_meaning(s):
    s = str(s or '')
    s = re.sub(r'[\s，,。；;、（）()【】\[\]·:：]', '', s)
    return s.lower()


def extract_entries(obj):
    if not isinstance(obj, dict):
        return []
    arr = obj.get('entries') or []
    out = []
    for e in arr:
        if not isinstance(e, dict):
            continue
        out.append({
            'word': e.get('word') or '',
            'ipa': e.get('phonetic') or e.get('ipa') or '',
            'pos': e.get('partOfSpeech') or e.get('pos') or '',
            'meaning': e.get('chineseMeaning') or e.get('meaning') or '',
            'definition': e.get('englishDefinition') or e.get('definition') or '',
            'column': e.get('column') or '',
            'originalOrder': e.get('originalOrder') or 0,
        })
    return out


def first_sense(s):
    s = str(s or '')
    s = re.split(r'[；;，,、/]', s)[0]
    s = s.replace('把', '').replace('…', '').replace('...', '')
    return norm_meaning(s)


def score(expected, actual):
    exp = [e for e in expected if norm_word(e['word'])]
    act = [e for e in actual if norm_word(e['word'])]
    exp_by = {}
    for e in exp:
        exp_by.setdefault(norm_word(e['word']), e)
    act_words = [norm_word(e['word']) for e in act]
    act_by = {}
    for e in act:
        act_by.setdefault(norm_word(e['word']), e)
    matched = [w for w in exp_by if w in act_by]
    missing = [exp_by[w]['word'] for w in exp_by if w not in act_by]
    extra = []
    for w in act_words:
        if w not in exp_by:
            extra.append(w)
    # 重复词也算多词（同一个词出现两次，第二次是多余条目）
    for w in set(act_words):
        if act_words.count(w) > 1:
            extra.extend([w] * (act_words.count(w) - 1))
    ipa_ok = pos_ok = mean_ok = 0
    def_den = def_ok = 0
    ipa_err, pos_err, mean_err = [], [], []
    for w in matched:
        e, a = exp_by[w], act_by[w]
        if norm_ipa(e['ipa']) and norm_ipa(e['ipa']) == norm_ipa(a['ipa']):
            ipa_ok += 1
        elif norm_ipa(e['ipa']):
            ipa_err.append({'word': e['word'], 'expected': e['ipa'], 'actual': a['ipa']})
        if norm_pos(e['pos']) and norm_pos(e['pos']) == norm_pos(a['pos']):
            pos_ok += 1
        elif norm_pos(e['pos']):
            pos_err.append({'word': e['word'], 'expected': e['pos'], 'actual': a['pos']})
        fe, fa = first_sense(e['meaning']), first_sense(a['meaning'])
        if fe and (fe == fa or fe in fa or fa in fe):
            mean_ok += 1
        elif fe:
            mean_err.append({'word': e['word'], 'expected': e['meaning'], 'actual': a['meaning']})
        if str(e['definition'] or '').strip():
            def_den += 1
            if str(a['definition'] or '').strip():
                def_ok += 1
    denom = len(exp)
    seq_exp = [norm_word(e['word']) for e in exp]
    seq_act = act_words
    order_ratio = difflib.SequenceMatcher(a=seq_exp, b=seq_act).ratio() if denom else 0
    return {
        'expected': denom, 'actual': len(act), 'matched': len(matched),
        'spellingAccuracy': round(len(matched) / denom, 4) if denom else 0,
        'ipaAccuracy': round(ipa_ok / len(matched), 4) if matched else 0,
        'posAccuracy': round(pos_ok / len(matched), 4) if matched else 0,
        'meaningFirstSenseAccuracy': round(mean_ok / len(matched), 4) if matched else 0,
        'definitionCompleteness': (round(def_ok / def_den, 4) if def_den else None),
        'definitionDenominator': def_den,
        'orderRatio': round(order_ratio, 4),
        'missingCount': len(missing), 'extraCount': len(extra),
        'missing': missing, 'extra': extra,
        'ipaErrors': ipa_err, 'posErrors': pos_err, 'meaningErrors': mean_err,
    }


def model_report(raw_name, text_name, summary_path):
    per = {}
    parsed_ok = 0
    for p in pages:
        f = os.path.join(REAL, raw_name(p))
        if not os.path.exists(f):
            per[str(p)] = {'error': 'missing raw file'}
            continue
        raw = json.load(open(f, encoding='utf-8'))
        try:
            obj = load_json_text(os.path.join(REAL, text_name(p)))
            ents = extract_entries(obj)
            parsed_ok += 1
            per[str(p)] = score(ref['pages'][str(p)]['entries'], ents)
            per[str(p)]['continuation'] = obj.get('continuation') or {}
            per[str(p)]['usage'] = raw.get('usage') or {}
            per[str(p)]['elapsedMs'] = raw.get('elapsedMs') or 0
            per[str(p)]['http'] = raw.get('http') or 0
            per[str(p)]['model'] = raw.get('model') or ''
        except Exception as e:
            per[str(p)] = {'error': 'JSON parse failed: ' + str(e)[:200]}
    return {'perPage': per, 'parsedPages': parsed_ok, 'summaryFile': summary_path}


out = {'method': '以 test-shots/sf-real/reference-pages.json 为人工参照；不使用模型 confidence；IPA 归一化只处理重音符号/空格/斜杠与长短音冒号，不替换音素。', 'pages': pages}
for name, rf, tf in [
    ('siliconflow', lambda p: f'p{p:03d}.raw.json', lambda p: f'p{p:03d}.model-text.txt'),
    ('gemini', lambda p: f'gemini-p{p:03d}.raw.json', lambda p: f'gemini-p{p:03d}.model-text.txt')
]:
    out[name] = model_report(rf, tf, os.path.join(REAL, 'ocr-run-summary.json' if name == 'siliconflow' else 'gemini-run-summary.json'))

# 汇总（只统计成功解析页）
for name in ['siliconflow', 'gemini']:
    ok = {k: v for k, v in out[name]['perPage'].items() if 'error' not in v}
    if not ok:
        out[name]['aggregate'] = None
        continue
    tot_exp = sum(v['expected'] for v in ok.values())
    tot_match = sum(v['matched'] for v in ok.values())
    out[name]['aggregate'] = {
        'pages': len(ok), 'expected': tot_exp, 'matched': tot_match,
        'spellingAccuracy': round(tot_match / tot_exp, 4) if tot_exp else 0,
        'ipaAccuracy': round(sum(v['ipaAccuracy'] * v['matched'] for v in ok.values()) / tot_match, 4) if tot_match else 0,
        'posAccuracy': round(sum(v['posAccuracy'] * v['matched'] for v in ok.values()) / tot_match, 4) if tot_match else 0,
        'meaningFirstSenseAccuracy': round(sum(v['meaningFirstSenseAccuracy'] * v['matched'] for v in ok.values()) / tot_match, 4) if tot_match else 0,
        'definitionCompleteness': round(sum((v['definitionCompleteness'] or 0) * (v['definitionDenominator'] or 0) for v in ok.values()) / max(1, sum(v['definitionDenominator'] or 0 for v in ok.values())), 4),
        'orderRatio': round(sum(v['orderRatio'] for v in ok.values()) / len(ok), 4),
        'missingCount': sum(v['missingCount'] for v in ok.values()),
        'extraCount': sum(v['extraCount'] for v in ok.values()),
    }

# 时间与 tokens：逐页原始文件聚合（避免单页重跑覆盖汇总）
for name, pat, tokkey in [
    ('siliconflow', re.compile(r'^p0\d\d\.raw\.json$'), 'total_tokens'),
    ('gemini', re.compile(r'^gemini-p0\d\d\.raw\.json$'), 'totalTokenCount')
]:
    files = sorted([f for f in os.listdir(REAL) if pat.match(f)])
    tok = 0; elapsed = 0; retries = 0; models = set(); okpages = 0
    for f in files:
        d = json.load(open(os.path.join(REAL, f), encoding='utf-8'))
        u = d.get('usage') or {}
        tok += int(u.get(tokkey) or 0)
        elapsed += int(d.get('elapsedMs') or 0)
        models.add(d.get('model') or '')
        okpages += 1 if d.get('content') else 0
        retries += max(0, len(d.get('attempts') or []) - 1)
    out[name]['usage'] = {
        'models': sorted(models), 'requests': len(files), 'okPages': okpages,
        'totalTokens': tok, 'totalElapsedMs': elapsed, 'retries': retries,
        'avgElapsedMs': round(elapsed / okpages) if okpages else 0,
        'cost': None, 'costNote': '无法估算：未提供可靠实时单价，未按模型自报或猜测计费'
    }

# 跨页 6→7 专项
cp = {}
for name in ['siliconflow', 'gemini']:
    p6 = out[name]['perPage'].get('6') or {}
    p7 = out[name]['perPage'].get('7') or {}
    try:
        o6 = load_json_text(os.path.join(REAL, ('p006.model-text.txt' if name == 'siliconflow' else 'gemini-p006.model-text.txt')))
        o7 = load_json_text(os.path.join(REAL, ('p007.model-text.txt' if name == 'siliconflow' else 'gemini-p007.model-text.txt')))
        cp[name] = {
            'p6_lastEntryContinues': (o6.get('continuation') or {}).get('lastEntryContinuesToNextPage'),
            'p7_firstEntryContinues': (o7.get('continuation') or {}).get('firstEntryContinuesFromPrevious'),
            'p7_firstWord': (extract_entries(o7)[0]['word'] if extract_entries(o7) else None),
        }
    except Exception as e:
        cp[name] = {'error': str(e)[:160]}
out['crossPage6to7'] = cp

json.dump(out, open(os.path.join(REAL, 'engine-comparison.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(json.dumps({k: out[k].get('aggregate') for k in ['siliconflow', 'gemini']}, ensure_ascii=False, indent=1))
print('usage', json.dumps({k: out[k].get('usage') for k in ['siliconflow', 'gemini']}, ensure_ascii=False))
print('crosspage', json.dumps(cp, ensure_ascii=False))
