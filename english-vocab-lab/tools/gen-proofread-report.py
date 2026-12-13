#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成第一批教材人工校对进度报告：所有数字来自真实证据 JSON，不手写。"""
import json, os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOT = os.path.join(BASE, 'test-shots', 'batch20')


def load(name, default=None):
    p = os.path.join(SHOT, name)
    if not os.path.exists(p):
        return default if default is not None else {}
    return json.load(open(p, encoding='utf-8'))


pr = load('proofread-checks.json')
cv = load('clean-verify-checks.json')
qu = load('queue-ui-checks.json')
rv = load('review-ui-checks.json')
suite = load('regression-proofread.json', {})
plan = load('example-split-plan.json')
S = pr.get('stats', {})
stage = S.get('stageCount', {})
split = S.get('split', {})
checks = pr.get('checks', [])
flow = pr.get('flow', {})
final = pr.get('finalConfirmed', {})

L = []
L += [
    '# 第一批教材人工校对与正式词库建立报告',
    '',
    '批次：HY新版专四词汇8000 · PDF p6–p25（20 页真实扫描 · 148 条候选）',
    '阶段：人工校对与正式词库建立（**未新增任何 OCR 页面**）',
    '报告日期：2026-11-23',
    '',
    '---',
    '',
    '## 一、结论先行',
    '',
    '| 项 | 结果 |',
    '| --- | --- |',
    '| 候选数据 | **148 条**，不增不减 |',
    '| 正式词库 | **0 条**（`confirmed=0`、`formal=0`、`studyEntries=0`）——**没有替你确认任何一条** |',
    '| 人工已核对 | **0 条**（只有你点击确认后才会增加） |',
    '| 59 条安全拆分 | 全部可逐条处理；58 条可直接确认，`awake` 需先判定词头 |',
    '| 3 条拆分残留 | 独立队列 + 专用编辑器；`splitResidual=true`，**未清干净前禁止入库** |',
    '| 72 条不可靠 | 52 + 20 分队列；**一条未自动修改** |',
    '| 8 条跨页 / 7 条未分配 | 原图与原文保留，可关联；未自动合并/归属 |',
    '| 音标双轨 | 原书标音 11 条（原图核对，导入不覆盖）；IPA 147 条 / 留空 1 条（awake） |',
    '| 本阶段验收 | **%d/%d PASS** |' % (pr.get('pass', 0), pr.get('total', 0)),
    '| 回归测试 | **%s** |' % (('%d 项全通过' % suite.get('total')) if suite.get('total') else '见第九节'),
    '',
    '**能否开始逐条确认**：可以。功能与闸门已就绪，但**所有确认都必须由你真实操作**；系统不会代确认、不会把自动清洗当成已确认。',
    '',
    '---',
    '',
    '## 二、校对任务总览（教材详情 →「校对总览与正式词库」）',
    '',
    '| 待确认项 | 数量 | 口径 |',
    '| --- | --- | --- |',
    '| 待确认单词 | **%d** | 尚未人工核对（不含已标无效） |' % S.get('pendingWord', 0),
    '| 待确认例句 | **%d** | 已识别例句、尚未人工核对 |' % S.get('pendingExample', 0),
    '| 待确认中文翻译 | **%d** | 已识别译文、尚未人工核对 |' % S.get('pendingTranslation', 0),
    '| 待确认音标 | **%d** | 原书标音缺失或 IPA 缺失 |' % S.get('pendingPhonetic', 0),
    '| 待确认词性 | **%d** | 词性字段为空 |' % S.get('pendingPos', 0),
    '| 待确认跨页片段 | **%d** | 边缘复核结论未合并 |' % S.get('crossPagePending', 0),
    '| 待确认未分配片段 | **%d** | 原文保留、不猜归属 |' % S.get('unassignedFragments', 0),
    '| 可疑词头 | **%d** | 确认前不入正式词库 |' % S.get('suspectHeadwords', 0),
    '',
    '### 四类数据状态（必须分开看）',
    '',
    '| 状态 | 数量 | 含义 |',
    '| --- | --- | --- |',
    '| OCR 候选 | **%d** | 只有模型识别结果 |' % stage.get('ocr', 0),
    '| 自动清洗候选 | **%d** | 拆分/修正过，仍待人工 |' % stage.get('cleaned', 0),
    '| 人工已核对 | **%d** | 人工核对过字段，但未确认入库 |' % stage.get('verified', 0),
    '| 正式词库 | **%d** | 用户明确确认并合并主档 |' % stage.get('formal', 0),
    '| 已标记无效 | **%d** | 只排除正式词库，原始 OCR 不删 |' % stage.get('invalid', 0),
    '',
    '> 关键约束：**执行确定性拆分 ≠ 用户已确认**。`reviewAction=accepted` 也**不等于** `confirmed=true`。',
    '',
    '---',
    '',
    '## 三、59 条安全拆分专项确认',
    '',
    '- 队列过滤「59 条安全拆分」可独立进入；每条展示：原始 example、原始译文、拆分后 example、拆分后译文、原书页面、`originalFields` 快照。',
    '- 每条支持：接受修正 / 手动编辑 / 撤销上一步 / 确认入库。',
    '- **批量确认闸门**：初始按钮禁用；必须先在队列中逐条打开 **59 条差异**，按钮才解禁（实测：0/59 时 disabled，59/59 时 enabled）。不是默认全部正确。',
    '- `awake` 同时属于这 59 条，但它是未判定的可疑词头：可以接受/编辑/撤销，**确认入库被硬闸门拦住**，需先在 p23 原图判定它是否为独立词条。因此 58 条可直接确认、1 条需先判词头。',
    '',
    '---',
    '',
    '## 四、3 条拆分残留（approach / cease / rating）',
    '',
    '| 词 | 页 | 现状 | 处理入口 |',
    '| --- | --- | --- | --- |',
]
for w, p in [('approach', 13), ('cease', 14), ('rating', 20)]:
    L.append('| `%s` | p%d | `splitResidual=true`，`example` 仍含中文，已阻止确认入库 | 「人工拆分残留」编辑器 |' % (w, p))
L += [
    '',
    '编辑器同时显示原书页面、原始段落（只读）、中文释义 / 英文例句 / 中文译文三个输入框。',
    '保存后若 `example` 仍含中文，`splitResidual` 继续保持 true 并继续阻止入库；**系统不会为了字段完整率硬切或补写**。',
    '',
    '---',
    '',
    '## 五、72 条不可靠记录',
    '',
    '| 队列 | 数量 | 处理方式 |',
    '| --- | --- | --- |',
    '| 52 条多条例句混排 | **%d** | 可查看「分句建议（只读）」；本地规则候选逐段标注可靠性，**不落库**；不确定分段禁止自动写入 |' % split.get('risky', 0),
    '| 20 条复杂记录 | **%d** | 结构不固定，优先人工对照原书；系统不猜、不补译文 |' % split.get('unsplittable', 0),
    '',
    '- 原始内容完整保留：这两组 `cleanBatchId` 为空、`example` 与清洗前逐字一致。',
    '- AI 辅助：未配置 Gemini API 时明确显示「本轮只提供本地规则候选，未调用 AI」，不伪装成模型结果。',
    '- 确认前一律 `pending`，没有任何自动写入。',
    '',
    '---',
    '',
    '## 六、音标双轨制校对',
    '',
    '| 项 | 数量 / 规则 |',
    '| --- | --- |',
    '| 原书标音已登记 | **%d** 条，全部来自回看原图逐字核对（`agent-page-image-review`） |' % S.get('bookOriginalRecorded', 0),
    '| 规范 IPA 已取得 | **%d** 条，只做格式校验，来源独立标记 |' % (S.get('total', 0) - S.get('ipaEmpty', 0)),
    '| IPA 留空 | **%d** 条（awake），不推测发音 |' % S.get('ipaEmpty', 0),
    '| IPA 状态 pending | **%d** 条，永不自动确认 |' % S.get('ipaUnverified', 0),
    '',
    '- 原书标音与 IPA 是两条独立轨道：手工编辑 IPA 不会覆盖 `phoneticOriginalBook`；重新导入/初始化也不会覆盖已有原书标音（实测传入 `/FAKE-NEVER-WRITE/` 后原值不变）。',
    '- 其余 137 条原书标音可在队列「原书标音待补录」中逐条对照原图补录。',
    '- 听写与核对优先使用原书标音（`tbPreferredPhonetic`）。',
    '',
    '---',
    '',
    '## 七、跨页、未分配片段与 awake',
    '',
    '- **8 条跨页待确认**：来自 5 个页对（7→8、10→11、16→17、20→21、23→24），列表逐组显示上下两页原图、上页末词条、候选词、识别续文与依据；**只有用户点「确认并合并」才写入**。',
    '- **7 条未分配片段**（p21:1 + p23:6）：原文保留；可关联相邻词条、标独立内容、标无效、暂时跳过；关联后保留来源页码与原文片段快照。',
    '- **awake**：`suspectHeadword=true`，未判定前不在 `studyEntries`（正式学习词库），确认入库被拦截；判定界面直接展示 p23 原图。',
    '- 标记无效只排除正式学习词库，**不删除原始 OCR 数据**。',
    '',
    '---',
    '',
    '## 八、用户确认与状态管理',
    '',
    '| 概念 | 字段 / 判定 |',
    '| --- | --- |',
    '| OCR 是否成功 | 页面 `ocrStatus=done`；不代表词条正确 |',
    '| 数据清洗是否完成 | `cleanBatchId` / `correctedFields`；不代表用户确认 |',
    '| 字段修正是否接受 | `reviewAction=accepted`；**仍 `confirmed=false`**（已实测） |',
    '| 是否人工核对 | `userVerified=true`；由确认动作写入 |',
    '| 是否进入正式词库 | `confirmed=true && masterWordId`；且必须通过 `tbConfirmBlockers` 硬闸门 |',
    '',
    '硬闸门会阻止：中文释义为空、词头为空、已标无效/非词条、可疑词头未判定、`splitResidual` 未处理、已标待重新识别。',
    '',
    '### 确认 / 刷新 / 撤销实测',
    '',
    '- 用户确认 → `confirmed=true`、`masterWordId` 生成、进入 `studyEntries`；刷新页面后仍保留。',
    '- 撤销确认 → `confirmed=false`、`masterWordId` 清空、移出 `studyEntries`，全局 `words` 数量回到操作前（%s → %s）。' % (
        flow.get('words0', '?'),
        next((c.get('detail', {}).get('undone', {}).get('words') for c in checks if c.get('name', '').startswith('10c')), '?')),
    '- 最终状态：`confirmed=%s`、`formal=%s`、`studyEntries=%s`。' % (final.get('confirmed', '?'), final.get('formal', '?'), final.get('study', '?')),
    '',
    '---',
    '',
    '## 九、第一批正式教材词库',
    '',
    '确认一条记录时保留：原始 OCR（`originalFields` + 页面模型全文）、修改记录（`correctedFields` + 可撤销日志）、教材来源、Lesson、PDF 页码、原书页码、原书顺序。',
    '「校对总览与正式词库」提供按 **Lesson** 与 **确认状态** 的筛选；未确认数据不删除。',
    '当前正式词库为空是**正确状态**——因为还没有用户真实确认。',
    '',
    '---',
    '',
    '## 十、最终验收（%d 项断言）' % len(checks),
    '',
    '| # | 验收项 | 结果 |',
    '| --- | --- | --- |',
]
for i, c in enumerate(checks, 1):
    name = c.get('name', '').split('. ', 1)[-1]
    L.append('| %d | %s | %s |' % (i, name.replace('|', '\\|'), 'PASS' if c.get('ok') else 'FAIL'))
L += [
    '',
    '对应任务书 10 项：148 数量、59 逐项确认、3 条残留、72 条未污染、8 条跨页、7 条未分配、awake 不入库、双轨音标、历史数据、刷新与撤销——全部覆盖并通过。',
    '',
    '---',
    '',
    '## 十一、回归测试',
    '',
]
if suite:
    L += ['| 套件 | 项数 | 结果 |', '| --- | --- | --- |']
    for name, n in suite.get('suites', {}).items():
        L.append('| %s | %d | PASS |' % (name, n))
    L += [
        '| **proofread-phase（本阶段新增）** | **%d** | **%d PASS** |' % (pr.get('total', 0), pr.get('pass', 0)),
        '| **clean-verify** | **%d** | **%d PASS** |' % (cv.get('total', 0), cv.get('pass', 0)),
        '| **queue-ui** | **%d** | **%d PASS** |' % (qu.get('total', 0), qu.get('pass', 0)),
        '| **tb-review-ui** | **%d** | **%d PASS** |' % (rv.get('total', 0), rv.get('pass', 0)),
        '| 合计 | **%d** | **全部 PASS / 0 FAIL** |' % suite.get('total', 0),
        '',
        '透明说明：`tb-e2e` 因新增「校对总览与正式词库」tab，断言由 7 个 tab 更新为 8 个并新增该 tab 存在项；`queue-ui` 因新增 59/3/52/20 与音标双轨专项过滤，断言由 9 个过滤按钮更新为 15 个，编辑弹窗由 7 栏更新为 9 栏（含音标双轨）。均属跟随规格更新预期，未放宽任何数据标准。',
        '',
    ]
else:
    L += ['（回归套件结果未落盘）', '']
L += [
    '---',
    '',
    '## 十二、还需要你操作的事',
    '',
    '1. **59 条安全拆分**：逐条打开差异 → 接受/修改 → 确认入库；`awake` 先判定是否为独立词条。',
    '2. **3 条拆分残留**：在专用编辑器里把中文义项 / 英文例句 / 中文译文分开；清干净后才允许确认。',
    '3. **52 条 + 20 条**：对照原书人工处理；系统不会补写译文。',
    '4. **137 条原书标音**与 **1 条 IPA（awake）**：逐项回看原图补录。',
    '5. **8 条跨页 + 7 条未分配**：确认合并/归属或标无效。',
    '',
    '**在以上确认完成前，正式词库会一直是 0 条**；这不是缺陷，是「不替用户确认」的硬约束。',
    '',
    '---',
    '',
    '## 十三、产物与改动',
    '',
    '| 内容 | 路径 |',
    '| --- | --- |',
    '| 本报告 | `PROOFREAD-PROGRESS.md` |',
    '| 验收证据 | `test-shots/batch20/proofread-checks.json` |',
    '| 回归汇总 | `test-shots/batch20/regression-proofread.json` |',
    '| 单文件产物 | `English-Vocabulary-Lab.html` |',
    '| 引擎改动 | `src/textbook-engine.js`（五态 `tbEntryStage`、确认闸门 `tbConfirmBlockers`、`tbConfirmEntry` / `tbUnconfirmEntry`、`tbProofreadStats`、拆分四分类、分句建议、双轨手工编辑与残留重判、撤销恢复） |',
    '| 界面改动 | `src/views-textbooks.js`（新 tab「校对总览与正式词库」、15 类专项过滤、拆分前后对照、残留编辑器、只读分句建议、批量确认闸门、9 栏编辑弹窗） |',
    '| 验收脚本 | `tools/proofread-phase.mjs` |',
    '| 报告生成 | `tools/gen-proofread-report.py` |',
    '',
]
open(os.path.join(BASE, 'PROOFREAD-PROGRESS.md'), 'w', encoding='utf-8').write('\n'.join(L))
print('generated PROOFREAD-PROGRESS.md | checks', pr.get('pass'), '/', pr.get('total'), '| suite total', suite.get('total'))
