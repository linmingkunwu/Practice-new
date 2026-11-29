#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
音标/词性专项核对：按原书列坐标裁出目标词条所在区域（无损、原始像素坐标）。
目的：让核对者看到「原书页面上的真实排版形态」，而不是依赖模型输出自证。
裁切带以该词条在本栏词条序列中的相对位置估算纵向中心，带高 1100px，
上下各留余量，命中失败可回退整栏图。
"""
import json, os, sys
from PIL import Image

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = os.path.join(BASE, 'test-shots', 'batch20')
OUT = os.path.join(SHOT, 'ipa-pos-crops')
BAND_H = 1100
os.makedirs(OUT, exist_ok=True)

page_meta = json.load(open(os.path.join(SHOT, 'edge', 'edge-crops.json'), encoding='utf-8'))['pages']
readback = json.load(open(os.path.join(SHOT, 'rectify-readback.json'), encoding='utf-8'))
entries = readback['entries']

TARGETS = [
    (7, 'refrain'), (9, 'uncover'), (11, 'license/-ence'), (13, 'essential'),
    (13, 'acquire'), (19, 'reject'), (20, 'moreover'), (21, 'associate'),
    (22, 'separate'), (23, 'conscious'), (24, 'irritate'),
]

# 每页每栏的词条序列，用于估算纵向位置
by_col = {}
for e in entries:
    by_col.setdefault((e['pageNo'], e.get('column') or 'left'), []).append(e)
for k in by_col:
    by_col[k].sort(key=lambda x: x.get('order') or 0)

report = []
for page_no, word in TARGETS:
    target = next((e for e in entries if e['pageNo'] == page_no and e['word'] == word), None)
    if target is None:
        report.append({'page': page_no, 'word': word, 'error': 'entry-not-found'})
        continue
    col = target.get('column') or 'left'
    meta = page_meta.get(str(page_no))
    if not meta:
        report.append({'page': page_no, 'word': word, 'error': 'page-meta-missing'})
        continue
    x0, x1 = meta['cols'][col]
    top, bottom = meta['contentTop'], meta['contentBottom']
    seq = by_col.get((page_no, col), [])
    idx = next((i for i, e in enumerate(seq) if e['id'] == target['id']), 0)
    frac = (idx + 0.5) / max(1, len(seq))
    est_y = int(top + frac * (bottom - top))
    y0 = max(top, est_y - BAND_H // 2)
    y1 = min(bottom, y0 + BAND_H)
    y0 = max(top, y1 - BAND_H)
    src = os.path.join(SHOT, 'pages', 'p%03d.jpg' % page_no)
    im = Image.open(src)
    box = (x0, y0, x1, y1)
    crop = im.crop(box)
    name = 'p%03d_%s_%s.png' % (page_no, col, word.replace('/', '_'))
    out = os.path.join(OUT, name)
    crop.save(out, 'PNG')
    report.append({
        'page': page_no, 'word': word, 'column': col,
        'colSeqIndex': idx, 'colSeqLen': len(seq), 'frac': round(frac, 4),
        'box': list(box), 'size': list(crop.size), 'file': name,
        'modelPhonetic': target.get('phonetic') or '', 'modelPos': target.get('pos') or '',
        'modelMeaning': target.get('meaning') or '',
    })

json.dump({'bandHeight': BAND_H, 'note': '坐标为原始扫描图像素坐标；裁切图为无损 PNG。', 'items': report},
          open(os.path.join(OUT, 'crops.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('crops =', len([r for r in report if 'file' in r]))
for r in report:
    print(' ', r['page'], r['word'], r.get('column'), r.get('box'), r.get('size'), r.get('file') or r.get('error'))
