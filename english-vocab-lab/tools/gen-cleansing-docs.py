#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成数据清洗阶段的全部交付文档（从真实证据 JSON 读取，不虚构数值）。"""
import json, os, datetime

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = os.path.join(BASE, 'test-shots', 'batch20')


def load(name, default=None):
    p = os.path.join(SHOT, name)
    if not os.path.exists(p):
        return default if default is not None else {}
    return json.load(open(p, encoding='utf-8'))


plan = load('example-split-plan.json')
clean = load('cleaning-readback.json')
verify = load('clean-verify-checks.json')
queue = load('queue-ui-checks.json')
token = load('token-optimization.json')
readback = load('rectify-readback.json')
gt = load('ground-truth-batch20.json')

entries = clean.get('entries', [])
by_id = {e['id']: e for e in entries}

# ---------- 62 条候选拆分清单 ----------
lines = [
    '# 62 条候选例句拆分清单',
    '',
    '来源：`example-split-plan.json`（确定性规则，与 `tools/example-split-plan.py` 一致）。',
    '状态：**全部 pending，等待用户确认**。原始 OCR 保存在 `originalFields`，可整批撤销/恢复。',
    '',
    '规则：按 ` // ` 分段 → 每段首个中文字符处切分 → 中文侧不得再含 ≥3 个英文词；',
    '只写 `example` 与 `exampleTranslation`，`word/phonetic/pos/meaning/definition` 一律不动。',
    '',
    '| # | 页 | 单词 | 拆分前 example | 拆分后 example | 拆分后 exampleTranslation |',
    '|---|---|---|---|---|---|',
]
for i, r in enumerate(plan.get('safe62', []), 1):
    q = lambda s: (s or '').replace('|', '\\|').replace('\n', ' ')[:150]
    mark = ' ⚠️' if r.get('residualAfterSplit') else ''
    lines.append('| %d | %s | %s%s | %s | %s | %s |' % (
        i, r['pageNo'], q(r['word']), mark, q(r['before']['example']), q(r['after']['example']), q(r['after']['exampleTranslation'])))
lines += ['', '合计 %d 条。前后对照逐条保存在 `example-split-plan.json` 的 `diff62` 与 `cleaning-batch.json`。' % len(plan.get('safe62', [])), '']
res = plan.get('residual3', [])
if res:
    lines += ['### ⚠️ 需人工复核的 3 条（来自上述 62 条）', '',
              '以下 3 条原书把「中文义项 + 英文例句 + 中文译文」写在同一段且**以中文开头**，',
              '确定性规则无法安全切开，拆分后 `example` 仍残留中文。已标 `splitResidual=true`、',
              '`fieldFixStatus=pending`、`needsReview=true`，**没有静默算作完成**，请对照原页人工清理：', '',
              '| 页 | 词 | 拆分后 example 残留 |', '|---|---|---|']
    for x in res:
        lines.append('| %s | %s | %s |' % (x['pageNo'], x['word'], (x['afterExample'] or '').replace('|', '\\|')[:180]))
    lines.append('')
open(os.path.join(SHOT, 'split-62-list.md'), 'w', encoding='utf-8').write('\n'.join(lines))

# ---------- 72 条人工处理清单 ----------
m = plan.get('manual72', [])
ml = [
    '# 72 条人工处理清单（不自动处理）',
    '',
    '其中 **52 条拆分不可靠**（中文段仍含英文，机械拆分会把第二条例句塞进译文），',
    '**20 条无法拆分**（结构更乱）。本阶段对这两组**一条都没有自动修改**，请对照原书页面人工处理。',
    '',
    '| # | 页 | 单词 | 类别 | 原因 | 当前 example（截断） |',
    '|---|---|---|---|---|---|',
]
for i, r in enumerate(m, 1):
    q = lambda s: (s or '').replace('|', '\\|').replace('\n', ' ')[:110]
    ml.append('| %d | %s | %s | %s | %s | %s |' % (
        i, r['pageNo'], q(r['word']), '拆分不可靠' if r['reason'] == 'risky' else '无法拆分',
        q(r['note']), q(r['before']['example'])))
ml += ['', '合计 %d 条 = 52 + 20。' % len(m), '',
       '处理入口：教材详情 →「人工校对队列」→ 按「例句译文混合」过滤 → 手动编辑 / 暂时跳过 / 标记无效。', '']
res = plan.get('residual3', [])
if res:
    ml += ['## 另外 3 条：来自 62 条拆分、但拆分不彻底', '',
           '这 3 条不在上面的 72 条里，而是「已按确定性规则拆分、但 `example` 仍残留中文」的情况。',
           '原因是原书把「中文义项 + 英文例句 + 中文译文」写在同一段且以中文开头，规则无法安全切开。',
           '已标 `splitResidual=true` 且保持 `pending`，需要人工对照原页清理：', '',
           '| 页 | 词 |', '|---|---|']
    for x in res:
        ml.append('| %s | %s |' % (x['pageNo'], x['word']))
    ml.append('')
open(os.path.join(SHOT, 'manual-72-list.md'), 'w', encoding='utf-8').write('\n'.join(ml))

# ---------- 音标双轨制修改记录 ----------
book_ph = [e for e in entries if e.get('phoneticOriginalBook')]
ipa_empty = [e for e in entries if not e.get('phoneticIPA')]
pl = [
    '# 音标双轨制修改记录',
    '',
    '## 数据结构',
    '',
    '| 字段 | 含义 | 写入规则 |',
    '|---|---|---|',
    '| `phonetic` | 模型单页识别的原始音标值 | 永不覆盖；修正值另存 `correctedFields` / `originalFields` |',
    '| `phoneticOriginalBook` | 教材印刷的原始标音 | **仅来自回看原书页面裁切图逐字核对**；未核对者留空；已有值只补空不覆盖 |',
    '| `phoneticOriginalBookSource` | 原书标音来源标记 | `{by:"agent-page-image-review", crop, at}` |',
    '| `phoneticIPA` | 规范化 IPA | 只做格式校验（至少一个 `/.../` 段、无大写拉丁字母、段外只允许词性缩写）；**不做任何转写** |',
    '| `phoneticIPAVariants` | 多读音的全部 IPA 段 | 从字段中机械提取，不推测 |',
    '| `phoneticIPASource` | IPA 独立来源 | `gemini-ocr` / `agent-page-verification` / `manual`；不可靠时为空 |',
    '| `phoneticIPAMethod` | 取得方式 | `format-validated-only-no-transliteration` 或 `left-empty-unreliable` |',
    '| `phoneticIPAStatus` | 确认状态 | 恒为 `pending`，永不自动确认 |',
    '',
    '## 约束落实',
    '',
    '1. 原书音标不允许被自动覆盖：`tbInitPhoneticTracks` 用 `existingBook || bookPh`，已有非空值不改写。',
    '2. IPA 有独立来源标记：`phoneticIPASource` 与 `phoneticIPAMethod` 必填；来源为 `gemini-ocr` 时明确表示「模型输出，仅校验格式，未逐字符核对」。',
    '3. 无法可靠转换时留空：`tbValidateIPA` 判不可靠 → `phoneticIPA=""`、`phoneticIPASource=""`。',
    '4. 不得凭空推测发音：没有任何函数生成新的音标字符串，只复制/校验已有字符串。',
    '5. 用户可查看两种标音：队列页右侧「音标双轨」区块同时列出原书标音、规范 IPA 与本次优先使用值。',
    '6. 听写与原书核对优先原书标音：`tbPreferredPhonetic` 先取 `phoneticOriginalBook`，缺失才退回 IPA 并在题干标注来源标签。',
    '',
    '## 本批落盘统计',
    '',
    '- 词条总数：%d' % len(entries),
    '- 已登记原书标音（回看原图核对）：**%d 条**' % len(book_ph),
    '- 取得规范 IPA：%d 条' % (len(entries) - len(ipa_empty)),
    '- IPA 留空待人工补录：**%d 条**' % len(ipa_empty),
    '',
    '### 已登记原书标音的 11 条',
    '',
    '| 页 | 词 | 原书标音 | 来源裁切图 | 规范 IPA |',
    '|---|---|---|---|---|',
]
for e in book_ph:
    src = e.get('phoneticOriginalBookSource') or {}
    q = lambda s: (s or '').replace('|', '\\|')
    pl.append('| %s | %s | `%s` | %s | `%s` |' % (
        e['pageNo'], q(e['word']), q(e['phoneticOriginalBook']), q(src.get('crop', '')), q(e.get('phoneticIPA', ''))))
pl += ['', '### IPA 留空待人工补录的词条', '', ', '.join('`%s`(p%s)' % (e['word'], e['pageNo']) for e in ipa_empty) or '（无）', '',
       '> 注意：这批教材本身用旧式标音（`\'` 作重音、`i` 代表 ɪ、不标词尾 `(r)`）。',
       '> 「规范 IPA」只是把模型已输出的 IPA 做格式校验后登记，**不是把原书标音转换成 IPA**，也**没有逐字符与原书核对**。',
       '> 除上表 11 条外，其余词条的原书标音字段为空，需要人工对照页面补录，不得由系统推测。', '']
open(os.path.join(BASE, 'PHONETIC-DUAL-TRACK.md'), 'w', encoding='utf-8').write('\n'.join(pl))

# ---------- 跨页待审核清单 ----------
pl2 = [
    '# 跨页待审核清单',
    '',
    '来源：`rectify-readback.json` 的 `edgeApplied[].pendingItems` 与 `page.edgeReview.parsed.continuations`。',
    '状态：**8 条全部未合并**，等待用户比对上下两页原图后确认。确认动作在「人工校对队列 → 跨页续接待确认」。',
    '',
]
pairs = {}
for x in readback.get('edgeApplied', []):
    if x.get('pending'):
        pairs[(x['from'], x['to'])] = x.get('pendingItems') or []
pl2 += ['| # | 页对 | 上页末词条 | relation | 候选词 | 续文（截断） | 依据 |', '|---|---|---|---|---|---|---|']
i = 0
for (a, b), items in sorted(pairs.items()):
    for c in items:
        i += 1
        q = lambda s: (s or '').replace('|', '\\|').replace('\n', ' ')[:100]
        pl2.append('| %d | %d→%d | %s | %s | %s | %s | %s |' % (
            i, a, b, q(readback['edgeApplied'] and next((x.get('tailWord') for x in readback['edgeApplied'] if x['from'] == a and x['to'] == b), '')),
            q(c.get('relation')), q(c.get('candidatePreviousWord') or '（无）'), q(c.get('text')), q(c.get('evidence'))))
pl2 += ['', '合计 %d 条。' % i, '',
        '另有 **7 条未分配释义片段**（p21 1 条、p23 6 条）继续保留，不自动猜测归属。',
        '边缘裁切原图与坐标：`edge/crops/`、`edge/edge-crops.json`；原始页面图：`pages/pNNN.jpg`。', '']
open(os.path.join(SHOT, 'cross-page-pending-list.md'), 'w', encoding='utf-8').write('\n'.join(pl2))

print('generated: split-62-list.md / manual-72-list.md / PHONETIC-DUAL-TRACK.md / cross-page-pending-list.md')
print('pending rows', i, '| bookPhonetic', len(book_ph), '| ipaEmpty', len(ipa_empty))
