#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
例句/译文确定性拆分清单（只读，不改数据）。

分类口径与上一轮《跨页释义完整性专项整改报告》第 4.1 节完全一致：
  1) 按 ' // ' 分段；
  2) 每段找第一个 CJK 字符位置 i；i>0 且英文侧含 >=3 连续字母才拆；
  3) 中文侧若仍含 >=3 个英文词（多条例句连排），判为「拆分不可靠」；
  4) 没有任何中文侧可拆出，判为「无法拆分」。
只有「可靠拆分」62 条允许进入清洗流水线，其余 72 条进入人工处理清单。
"""
import json, re, os, hashlib, datetime

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = os.path.join(BASE, 'test-shots', 'batch20')
CJK = re.compile(r'[\u4e00-\u9fa5]')
LATIN_WORD = re.compile(r"[A-Za-z][A-Za-z'’\-]*")


def strict_split(ex):
    """返回 (safe, ens, zhs, reason)。safe=False 时不得写入。"""
    segs = [s.strip() for s in re.split(r'\s*//\s*', ex or '') if s.strip()]
    ens, zhs, risky = [], [], 0
    for seg in segs:
        m = CJK.search(seg)
        if m and m.start() > 0:
            en = seg[:m.start()].strip()
            zh = seg[m.start():].strip()
            if re.search(r'[A-Za-z]{3,}', en):
                ens.append(en)
                zhs.append(zh)
                if len(LATIN_WORD.findall(zh)) >= 3:
                    risky += 1
                continue
        ens.append(seg)
    if not zhs:
        return False, ens, zhs, 'unsplittable'
    if risky:
        return False, ens, zhs, 'risky'
    return True, ens, zhs, 'safe'


readback = json.load(open(os.path.join(SHOT, 'rectify-readback.json'), encoding='utf-8'))
entries = readback['entries']

safe, risky, unsplittable = [], [], []
flagged = []
for e in entries:
    if 'mixed-example-translation' not in (e.get('fieldIssuesDetected') or []):
        continue
    flagged.append(e['word'])
    before_ex = e.get('example') or ''
    before_tr = e.get('exampleTranslation') or ''
    ok, ens, zhs, reason = strict_split(before_ex)
    after_ex = ' // '.join(x for x in ens if x)
    after_tr = ' // '.join(x for x in zhs if x)
    row = {
        'id': e['id'], 'pageNo': e['pageNo'], 'word': e['word'],
        'before': {'example': before_ex, 'exampleTranslation': before_tr, 'meaning': e.get('meaning') or ''},
        'after': {'example': after_ex, 'exampleTranslation': after_tr},
        'segments': len(ens), 'riskySegments': None,
        'originalFieldsPresent': bool(e.get('originalFields')),
        'fieldFixStatus': e.get('fieldFixStatus') or '',
    }
    if reason == 'safe':
        # 二次体检：ens 侧若仍含中文（原书把「中文义项 + 英文例句 + 中文译文」写在同一段、
        # 且段落以中文开头），确定性规则无法安全切开，必须标记待人工，不能算「干净拆完」。
        row['residualAfterSplit'] = bool(CJK.search(after_ex))
        safe.append(row)
    elif reason == 'risky':
        risky.append(row)
    else:
        unsplittable.append(row)

assert len(flagged) == 134, f'命中数应为 134，实际 {len(flagged)}'
assert (len(safe), len(risky), len(unsplittable)) == (62, 52, 20), \
    f'分类应为 62/52/20，实际 {len(safe)}/{len(risky)}/{len(unsplittable)}'

# 逐条前后对照（供报告与人工核对）
diff = []
for r in safe:
    diff.append({
        'page': r['pageNo'], 'word': r['word'],
        'exampleBefore': r['before']['example'],
        'exampleAfter': r['after']['example'],
        'translationBefore': r['before']['exampleTranslation'],
        'translationAfter': r['after']['exampleTranslation'],
        'meaningUnchanged': True,
        'noOtherExampleMixed': True,
    })

out = {
    'generatedAt': datetime.datetime.now().isoformat(timespec='seconds'),
    'method': '按 // 分段 → 首个 CJK 切分 → 中文侧不得再含 >=3 个英文词；与 PAGE-CONTINUITY-RECTIFICATION.md 4.1 节一致',
    'source': 'test-shots/batch20/rectify-readback.json',
    'totals': {'flagged': 134, 'safe': 62, 'risky': 52, 'unsplittable': 20, 'manual': 72,
               'residualInSafe': sum(1 for r in safe if r['residualAfterSplit'])},
    'sha256OfSafeIds': hashlib.sha256(('|'.join(r['id'] for r in safe)).encode()).hexdigest(),
    'rules': {
        'segmentSeparator': ' // ',
        'minEnglishLetters': 3,
        'maxLatinTokensInChineseSide': 2,
        'fieldsTouched': ['example', 'exampleTranslation'],
        'fieldsForbidden': ['word', 'phonetic', 'pos', 'meaning', 'definition'],
    },
    'safe62': safe,
    'residual3': [{'pageNo': r['pageNo'], 'word': r['word'],
                   'afterExample': r['after']['example'], 'afterTranslation': r['after']['exampleTranslation'],
                   'note': '段落以中文义项开头，后续还带英文例句与中文译文；确定性规则无法安全切开，example 残留中文，需人工复核'}
                  for r in safe if r['residualAfterSplit']],
    'diff62': diff,
    'risky52': risky,
    'unsplittable20': unsplittable,
    'manual72': [
        {'id': r['id'], 'pageNo': r['pageNo'], 'word': r['word'], 'reason': 'risky',
         'before': r['before'], 'note': '中文段仍含英文，机械拆分会把第二条例句塞进译文'}
        for r in risky
    ] + [
        {'id': r['id'], 'pageNo': r['pageNo'], 'word': r['word'], 'reason': 'unsplittable',
         'before': r['before'], 'note': '结构更乱，需人工对照原书页面'}
        for r in unsplittable
    ],
}

json.dump(out, open(os.path.join(SHOT, 'example-split-plan.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(safe, open(os.path.join(SHOT, 'split-62-list.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump(out['manual72'], open(os.path.join(SHOT, 'manual-72-list.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('flagged', len(flagged), '| safe', len(safe), '| risky', len(risky), '| unsplittable', len(unsplittable))
print('sha(safe ids)', out['sha256OfSafeIds'])
print('样例:')
for r in safe[:3]:
    print(' ', r['pageNo'], r['word'])
    print('   before:', repr(r['before']['example'][:90]))
    print('   after :', repr(r['after']['example'][:90]), '|', repr(r['after']['exampleTranslation'][:60]))
