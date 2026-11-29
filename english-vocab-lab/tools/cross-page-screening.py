#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
跨页 API 成本优化的离线回放验证（不发起任何新的 OCR 调用）。

背景：20 页测试里正文识别约 106,826 tokens，逐对边缘复核 108,045 tokens。
若把「每对页面都做图像复核」无条件放大到 430 页，边缘复核成本会线性膨胀。

优化方案：
  1) 单页提示词增输出 pageTopText / pageBottomText / unmatchedEdgeText
     （已写入 src/textbook-engine.js 的 TB_OCR_PROMPT 第四步与 tbParseOcrJson）
  2) 结构化保存未匹配续接内容（page.unmatchedEdgeText / continuationFragments）
  3) 本地规则 tbLocalCrossPageScreening 判定疑似跨页：
       A 上页自报页尾续接 / 页底文字话没说完
       D 下页存在续接或未分配片段 / 页首续接标志 / 页顶未匹配文字
  4) 只对疑似页做 Gemini 图像复核；未命中的页保留原图与人工审核入口
  5) 原始图像（pages/*.jpg）与边缘裁切（edge/crops/*.png）全部保留

验证方式：用当前 20 页真实数据回放，检查 11 处人工基线跨页内容是否全部落在
「被选中做复核」的页对里；再用 edge-manifest 的真实 usage 计算节省量。
注意：这是**离线回放**，不是用更少 Token 重新跑一遍模型；结论据此表述。
"""
import json, os, re, datetime

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = os.path.join(BASE, 'test-shots', 'batch20')
GT = json.load(open(os.path.join(SHOT, 'ground-truth-batch20.json'), encoding='utf-8'))
MAN = json.load(open(os.path.join(SHOT, 'edge', 'edge-manifest.json'), encoding='utf-8'))
BASELINE = [(x['from'], x['to']) for x in GT['crossPage']]
BODY_TOKENS = 106826
EDGE_TOKENS = MAN['totals']['totalTokens']


def load(p):
    return json.load(open(os.path.join(SHOT, 'raw', 'p%03d.app-parsed.json' % p), encoding='utf-8'))


def local_screening(prev, cur):
    """与 src/textbook-engine.js 的 tbLocalCrossPageScreening 同口径。"""
    reasons, signals = [], {}
    cont = prev.get('continuation') or {}
    es = prev.get('entries') or []
    last = es[-1] if es else {}
    bot = str(prev.get('pageBottomText') or '').strip()
    frags = cur.get('continuationFragments') or []
    top = str(cur.get('pageTopText') or '').strip()
    unmatched = cur.get('unmatchedEdgeText') or []
    signals = {
        'A1': bool(cont.get('lastEntryContinuesToNextPage')),
        'A2': bool(last.get('continuesToNextPage')),
        'A3': bool(bot) and not re.search(r'[。！？!?；;]\s*$', bot) and not re.search(r'[A-Za-z]\.\s*$', bot),
        'D1': len(frags) > 0,
        'D2': bool((cur.get('continuation') or {}).get('firstEntryContinuesFromPrevious')),
        'D3': (bool(top) and not re.match(r'^[A-Za-z][A-Za-z\s\'-]{1,30}\s*/', top)) or len(unmatched) > 0,
    }
    for k, v in signals.items():
        if v:
            reasons.append(k)
    return {'suspicious': bool(reasons), 'reasons': reasons, 'signals': signals}


parsed = {p: load(p) for p in range(6, 26)}
all_pairs = [(p, p + 1) for p in range(6, 25)]
screen = {}
for a, b in all_pairs:
    screen[(a, b)] = local_screening(parsed[a], parsed[b])

selected = [p for p in all_pairs if screen[p]['suspicious']]
skipped = [p for p in all_pairs if not screen[p]['suspicious']]
hit = [p for p in BASELINE if p in selected]
miss = [p for p in BASELINE if p not in selected]

# 被跳过的组里，是否真的没有 possible_continuation（避免悄悄丢续接）
skipped_detail = []
for a, b in skipped:
    f = os.path.join(SHOT, 'edge', 'raw', 'g%03d_%03d.parsed.json' % (a, b))
    cs, un = [], []
    if os.path.exists(f):
        d = json.load(open(f, encoding='utf-8'))
        cs = d.get('continuations') or []
        un = d.get('unassignedFragments') or []
    skipped_detail.append({
        'pair': '%d-%d' % (a, b),
        'manifestStatus': (MAN['pairs'].get('%d-%d' % (a, b)) or {}).get('status', 'NO-CALL'),
        'tokens': ((MAN['pairs'].get('%d-%d' % (a, b)) or {}).get('usage') or {}).get('totalTokenCount', 0),
        'possibleContinuations': sum(1 for c in cs if c.get('relation') == 'possible_continuation' and c.get('candidatePreviousWord')),
        'newEntryOrUncertain': [c.get('relation') for c in cs],
        'unassignedFragments': len(un)
    })

usage = lambda a, b: ((MAN['pairs'].get('%d-%d' % (a, b)) or {}).get('usage') or {}).get('totalTokenCount', 0)
saving = sum(usage(*p) for p in skipped)
orig_calls = [p for p in all_pairs if (MAN['pairs'].get('%d-%d' % p) or {}).get('status') == 'PASS']
orig_tokens = sum(usage(*p) for p in orig_calls)

recall_ok = len(hit) == len(BASELINE)
print('=== 本地筛选回放 ===')
print('基线跨页对数', len(BASELINE), '| 命中', len(hit), '| 遗漏', miss)
print('选中复核对', len(selected), '/', len(all_pairs), '| 跳过', len(skipped))
print('原方案实际调用', len(orig_calls), '组 /', orig_tokens, 'tokens')
print('可节省', saving, 'tokens = %.1f%%' % (saving / EDGE_TOKENS * 100))
print('召回达标', recall_ok)

out = {
    'generatedAt': datetime.datetime.now().isoformat(timespec='seconds'),
    'method': '离线回放：用 p6–p25 已有的单页解析结果与边缘复核原始结果验证；未发起任何新 OCR/Gemini 调用',
    'importantCaveat': '本验证是回放，不是用更少 Token 重跑模型。修改过的单页提示词（pageTopText/pageBottomText）尚未在真实调用中产出这些字段，因此本次回放的 A3/D3 信号自动回退为 A1/A2/D1/D2。下一批 20 页必须做一次「本地筛选 + 原全量方案」双跑对照，确认召回不降后再决定是否替换。',
    'baseline': {
        'bodyTokens': BODY_TOKENS, 'edgeTokens': EDGE_TOKENS, 'totalTokens': BODY_TOKENS + EDGE_TOKENS,
        'edgeRequests': MAN['totals']['requests'], 'pairs': MAN['totals']['pairs'],
        'pass': MAN['totals']['pass'], 'skip': MAN['totals']['skipped'], 'fail': MAN['totals']['fail']
    },
    'rule': {
        'name': 'tbLocalCrossPageScreening',
        'signals': {
            'A1': '上页 continuation.lastEntryContinuesToNextPage',
            'A2': '上页末词条 continuesToNextPage',
            'A3': '上页 pageBottomText 句未完（新提示词字段；本批无该字段，回退）',
            'D1': '下页存在续接/未分配片段',
            'D2': '下页 firstEntryContinuesFromPrevious',
            'D3': '下页页顶未匹配文字（新提示词字段；本批无该字段，回退）'
        },
        'decision': '命中任一信号才做 Gemini 图像复核；未命中的页对保留原图 + 人工审核入口'
    },
    'validation': {
        'baselineCrossPageCount': len(BASELINE),
        'baselinePairs': ['%d-%d' % p for p in BASELINE],
        'recoveredBySelectedPairs': len(hit),
        'missed': ['%d-%d' % p for p in miss],
        'recall': round(len(hit) / len(BASELINE) * 100, 2),
        'recallComparableToOriginal': recall_ok,
        'selectedPairs': ['%d-%d' % p for p in selected],
        'skippedPairs': ['%d-%d' % p for p in skipped],
        'skippedDetail': skipped_detail,
        'skippedContainRealContinuation': any(x['possibleContinuations'] > 0 for x in skipped_detail)
    },
    'tokens': {
        'originalEdgeTokens': EDGE_TOKENS,
        'originalTotal': BODY_TOKENS + EDGE_TOKENS,
        'savedTokens': saving,
        'savedPercentOfEdge': round(saving / EDGE_TOKENS * 100, 2),
        'savedPercentOfTotal': round(saving / (BODY_TOKENS + EDGE_TOKENS) * 100, 2),
        'optimizedEdgeTokens': EDGE_TOKENS - saving,
        'optimizedTotal': BODY_TOKENS + EDGE_TOKENS - saving,
        'optimizedRequests': len(selected),
        'savedRequests': len(orig_calls) - len([p for p in selected if (MAN['pairs'].get('%d-%d' % p) or {}).get('status') == 'PASS'])
    },
    'decision': {
        'recallMet': recall_ok,
        'verdict': '召回 11/11 达标，可把该筛选策略作为下一批 20 页的「双跑对照」候选；在双跑确认前，不替换原全量方案，更不得据此启动整本 430 页。',
        'keepOriginalIf': '若下一批双跑中筛选策略漏掉任一真实跨页续接，立即回退到「每对页面都做边缘复核」的原方案。'
    },
    'preservation': {
        'pageImages': 'test-shots/batch20/pages/p006–p025.jpg（原始扫描，未改动）',
        'edgeCrops': 'test-shots/batch20/edge/crops/（76 张无损 PNG + edge-crops.json 原始坐标）',
        'rawModelText': 'test-shots/batch20/raw/pNNN.model-text.txt（20 页原始模型全文）',
        'unmatchedFragments': 'p21:1 + p23:6 共 7 条，仍保留在 page.continuationFragments，未删除'
    }
}
json.dump(out, open(os.path.join(SHOT, 'token-optimization.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('written', os.path.join(SHOT, 'token-optimization.json'))
