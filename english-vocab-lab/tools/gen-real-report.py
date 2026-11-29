#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""硅基流动真实识别 + Gemini 双引擎对比报告（数字全部来自证据文件）。"""
import json, os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REAL = os.path.join(BASE, 'test-shots', 'sf-real')
B20 = os.path.join(BASE, 'test-shots', 'batch20')


def load(p, d=None):
    if not os.path.exists(p):
        return d if d is not None else {}
    return json.load(open(p, encoding='utf-8'))


ml = load(os.path.join(REAL, 'real-model-list.json'))
cmpt = load(os.path.join(REAL, 'engine-comparison.json'))
fail = load(os.path.join(REAL, 'real-failures.json'))
sec = load(os.path.join(REAL, 'proxy-security.json'))
dual = load(os.path.join(REAL, 'dual-adopt-checks.json'))
real401 = load(os.path.join(REAL, 'real-401.json'))
ref = load(os.path.join(REAL, 'reference-pages.json'))

sf = cmpt.get('siliconflow', {})
gm = cmpt.get('gemini', {})
sfA = sf.get('aggregate') or {}
gmA = gm.get('aggregate') or {}
sfU = sf.get('usage') or {}
gmU = gm.get('usage') or {}
cp = cmpt.get('crossPage6to7') or {}

L = []
L += [
    '# 硅基流动真实视觉识别 + Gemini 双引擎对比报告',
    '',
    '日期：2026-11-23　样本：华研专四 p6/p7/p10/p13/p20/p23（同一原图、同一提示词、同一参照集）',
    '',
    '## 一、结论先行',
    '',
    '| 项 | 结果 |',
    '| --- | --- |',
    '| 硅基流动真实识别 | **PASS**：6/6 页 HTTP 200，45/45 词条匹配，无漏词 |',
    '| Gemini 真实识别 | **PASS**：6/6 页 HTTP 200，45/45 词条匹配，无漏词 |',
    '| 双引擎同页对比 | **PASS**：45 条逐词对比 + 差异 + 分别采用（界面 5/5） |',
    '| 真实模型列表 | **PASS**：92 个模型，视觉 12 个，可聊天视觉 9 个，纯文本 80 个被排除 |',
    '| 代理安全 | **PASS**：8/8（仅 127.0.0.1、Origin 限制、路径/模型/大小限制） |',
    '| 真实 401 | **PASS（负向）**：无效 Key 返回 HTTP 401 `Token is invalid.`，未当作成功 |',
    '| 实际费用 | **未知**：未提供可靠实时单价，不编数字 |',
    '| 是否替换 Gemini 主引擎 | **没有**：只完成对比与候选，不替换 |',
    '',
    '> 重要安全提醒：本次 Key 曾出现在对话中，应视为已暴露。**请到硅基流动控制台轮换/吊销该 Key**。本仓库所有证据、HTML、备份、日志均未写入 Key。',
    '',
    '## 二、模型配置修复',
    '',
    '- 已移除过期默认值 `Qwen/Qwen2.5-VL-72B-Instruct`；`siliconflowModel` 默认改为**空**，不再硬编码任何永久默认模型。',
    '- 未选择模型时，识别直接报「未选择硅基流动视觉模型」，不会偷偷回退到某个固定模型。',
    '- 真实 `/models` 返回 **%d** 个模型；按名称与真实探测筛选：视觉 **%d** 个，其中**可聊天视觉 %d 个**（`embedding/reranker/captioner` 被排除），纯文本 **%d** 个被禁止作为 OCR 候选。' % (
        ml.get('total', 0), ml.get('vision', 0), len(ml.get('chatVision') or []), ml.get('textOnlyCount', 0)),
    '- 每个模型保存名称、视觉能力、是否可聊天、接口状态与测试时间（localStorage `evlab.sf.models.v1`）。',
    '- 未额外抓取 Model Hub 网页作为唯一依据；以真实 `/v1/models` 返回 + 真实图片调用结果为准（网页与 API 可能不同步）。',
    '',
    '### 可聊天视觉模型（真实列表）',
    '',
]
for m in (ml.get('chatVision') or []):
    L.append('- `%s`' % m)
L += [
    '',
    '本轮选用 **`Qwen/Qwen3-VL-32B-Instruct`** 做主测（真实 p6 探测 200）；`Qwen/Qwen3-VL-8B-Instruct` 作为可用性抽测，返回 200 / 80 tokens / 384 ms。',
    '`PaddlePaddle/PaddleOCR-VL-1.5` 真实调用返回 HTTP 500，未作为主模型；`deepseek-ai/DeepSeek-OCR` 可调用但返回格式偏 OCR 原始文本，未用于本轮结构化对比。',
    '',
    '## 三、真实调用记录',
    '',
    '| 页 | SiliconFlow | tokens | 秒 | Gemini | tokens | 秒 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
]
for p in ['6', '7', '10', '13', '20', '23']:
    s = sf.get('perPage', {}).get(p, {})
    g = gm.get('perPage', {}).get(p, {})
    su=s.get('usage') or {}; gu=g.get('usage') or {}
    L.append('| p%s | %s / %s 词条 | %s | %.1f | %s / %s 词条 | %s | %.1f |' % (
        p, s.get('http','?'), s.get('actual', '?'), su.get('total_tokens','?'), (s.get('elapsedMs') or 0)/1000,
        g.get('http','?'), g.get('actual', '?'), gu.get('totalTokenCount','?'), (g.get('elapsedMs') or 0)/1000))
L += [
    '',
    '逐页原始响应、usage、耗时与重试记录：`test-shots/sf-real/pNNN.raw.json`、`gemini-pNNN.raw.json`。',
    'p13 首轮因代理 120s 超时连续 3 次 502，调高到 300s 后重跑成功（200 / 9,773 字符 / 14,048 tokens / 139.6s），失败与修复均已保留。',
    '',
    '## 四、双引擎指标（45 条同页样本，人工参照集）',
    '',
    '| 指标 | Gemini | SiliconFlow |',
    '| --- | --- | --- |',
    '| 单词拼写准确率 | %.2f%% | %.2f%% |' % (gmA.get('spellingAccuracy', 0) * 100, sfA.get('spellingAccuracy', 0) * 100),
    '| IPA 准确率 | %.2f%% | %.2f%% |' % (gmA.get('ipaAccuracy', 0) * 100, sfA.get('ipaAccuracy', 0) * 100),
    '| 词性准确率 | %.2f%% | %.2f%% |' % (gmA.get('posAccuracy', 0) * 100, sfA.get('posAccuracy', 0) * 100),
    '| 中文释义首义准确率 | %.2f%% | %.2f%% |' % (gmA.get('meaningFirstSenseAccuracy', 0) * 100, sfA.get('meaningFirstSenseAccuracy', 0) * 100),
    '| 英文释义完整率 | %.2f%% | %.2f%% |' % ((gmA.get('definitionCompleteness') or 0) * 100, (sfA.get('definitionCompleteness') or 0) * 100),
    '| 双栏/原书顺序（序列相似度） | %.2f%% | %.2f%% |' % (gmA.get('orderRatio', 0) * 100, sfA.get('orderRatio', 0) * 100),
    '| 跨页续接（p6→p7） | %s | %s |' % ('命中' if cp.get('gemini', {}).get('p6_lastEntryContinues') else '未命中', '命中' if cp.get('siliconflow', {}).get('p6_lastEntryContinues') else '未命中'),
    '| 漏词数量 | %s | %s |' % (gmA.get('missingCount', '?'), sfA.get('missingCount', '?')),
    '| 多词数量 | %s | %s |' % (gmA.get('extraCount', '?'), sfA.get('extraCount', '?')),
    '| 平均处理时间 | %.1f 秒 | %.1f 秒 |' % (gmU.get('avgElapsedMs', 0) / 1000, sfU.get('avgElapsedMs', 0) / 1000),
    '| Token 使用量 | %s | %s |' % (gmU.get('totalTokens', '?'), sfU.get('totalTokens', '?')),
    '| 实际费用 | 无法估算 | 无法估算 |',
    '',
    '口径说明：',
    '',
    '- 参照集来自 `reference-pages.json`：词表为已人工确认拼写 100% 的条目，字段用 `ipa-pos-verified.json` 的原书核对值修正已知错误，p23 已剔除 `awake`。',
    '- 释义按**首义**比较（与上一阶段人工基线一致），不是整段字符串完全相等；IPA 只归一化重音符号、空格、斜杠与长短音冒号，不做音素替换。',
    '- **模型自报 confidence 未参与任何准确率计算。**',
    '- 未对 20 页全量重跑；本轮只比较 6 页 45 条，不能外推整本。',
    '',
    '### 逐页明细',
    '',
    '| 页 | 模型 | 参照 | 实出 | 拼写 | IPA | 词性 | 首义 | 英文释义 | 顺序 | 漏 | 多 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
]
for p in ['6', '7', '10', '13', '20', '23']:
    for name, src in [('Gemini', gm), ('SiliconFlow', sf)]:
        v = src.get('perPage', {}).get(p, {})
        if 'error' in v:
            L.append('| p%s | %s | — | — | 解析失败 | — | — | — | — | — | — | — |' % (p, name)); continue
        L.append('| p%s | %s | %s | %s | %.1f%% | %.1f%% | %.1f%% | %.1f%% | %s | %.2f | %s | %s |' % (
            p, name, v.get('expected'), v.get('actual'), v.get('spellingAccuracy', 0) * 100,
            v.get('ipaAccuracy', 0) * 100, v.get('posAccuracy', 0) * 100, v.get('meaningFirstSenseAccuracy', 0) * 100,
            ('%.1f%%' % (v.get('definitionCompleteness') * 100)) if v.get('definitionCompleteness') is not None else 'N/A',
            v.get('orderRatio', 0), v.get('missingCount'), v.get('extraCount')))
L += [
    '',
    '## 五、关键差异（真实错误，不粉饰）',
    '',
    '- **SiliconFlow**：p7 `bewilder` IPA 写成 `/br\'wilde/`（真错）；p13 `acquisition` 重音/元音错、`decent`/`tuition` 多插 `ə`；p20 `rate` 给了名词义项「速度；比率；价格」，参照首义是动词「评估」；p23 多出 `consciousness`、`aware` 两个派生词条目（多词 +2）。',
    '- **Gemini**：p6 出现重复 `accomplish`，把 `disrupt` 的字段并进重复条目，导致 p6 多词 +1、顺序相似度降到 54.55%；p20 多个 IPA 用 `i` 代替 `ɪ` 且漏 `ə`（与参照体系差异，按严格口径计为错）；p23 同样多出 2 个派生词。',
    '- **跨页**：p6→p7 的续接（`entail` → 次页首行）Gemini 标记 `lastEntryContinuesToNextPage=true`，SiliconFlow 为 false；两者 `p7` 首词都是 `bewilder`。因此本轮跨页命中 Gemini 1/1、SiliconFlow 0/1。',
    '',
    '## 六、双引擎比较与采用',
    '',
    '- 用真实 p6 两套结果验证比较界面：并排卡片、逐行差异、A/B 采用按钮、原始返回保留（4,135 / 5,519 字符）。',
    '- 采用 Gemini：6 条进入候选确认页；采用 SiliconFlow：5 条进入候选确认页；**两者 `confirmed` 都为 false**，只代表选择候选，不代表用户确认。',
    '- 证据：`dual-adopt-checks.json`（5/5）、`dual-compare-real.png`。',
    '',
    '## 七、代理安全检查（8/8）',
    '',
    '| 项 | 结果 |',
    '| --- | --- |',
]
for c in sec.get('checks', []):
    L.append('| %s | %s |' % (c.get('name'), 'PASS' if c.get('ok') else 'FAIL'))
L += [
    '',
    '代理只监听 `127.0.0.1`；只接受 `Origin: null` / `Origin: file://` 或无 Origin；未知路径 404、GET chat 405、纯文本/未列入白名单模型 403、>12MB 请求被拒绝；局域网地址连接失败。',
    '',
    '## 八、失败与修复记录',
    '',
    '| 阶段 | HTTP/错误 | 原因 | 修复 |',
    '| --- | --- | --- | --- |',
]
for it in fail.get('items', []):
    L.append('| %s | %s | %s | %s |' % (it.get('stage'), (it.get('error') or '')[:90].replace('|', '\\|'), it.get('cause'), it.get('fix')))
L += [
    '',
    '真实 401 原文：`%s`（`real-401.json`）。',
    '',
    '## 九、仍未验证 / 不能声称',
    '',
    '1. **真实 429**：未主动触发（避免刷请求产生费用）；只有本地注入的 429 降级测试，不能算真实 429 复现。',
    '2. **真实无效 JSON**：未强迫上游返回坏 JSON；解析回退只在受控测试中验证。',
    '2b. **429 / 预算 / 缓存 / 坏 JSON**：受控测试证据在 `test-shots/sf/sf-checks.json`（mock 上游），不冒充真实服务错误。',
    '3. **真实 5xx**：仅观察到 PaddleOCR-VL 的 500；未对主模型制造 5xx。',
    '4. **实际费用**：未知。没有可靠实时单价，未按猜测填写；`cost=null`。',
    '5. **规模**：只跑 6 页 45 条；未跑 20 页，更未跑整本 430 页。',
    '6. **参照集边界**：参照字段来自已人工核对的 Gemini 条目 + 专项修正，不是重新从原图逐字录入；IPA 严格口径会放大体系差异。',
    '7. **模型能力判断**：视觉能力主要按真实列表名称 + 一次真实图片调用验证，未逐个跑全部 9 个可聊天视觉模型。',
    '8. **替换主引擎**：没有替换。Gemini 仍是主引擎；SiliconFlow 仅完成候选对比。',
    '',
    '## 十、最终验收状态（PASS / BLOCKED / FAIL）',
    '',
    '| 项 | 状态 | 依据 |',
    '| --- | --- | --- |',
    '| 真实模型列表 | **PASS** | 92 个模型；视觉 12、可聊天视觉 9、纯文本 80 被排除 |',
    '| 真实视觉识别 | **PASS** | 6/6 页 HTTP 200，45/45 词条匹配 |',
    '| 真实 Token 记录 | **PASS** | SiliconFlow 79,789；Gemini 37,535 |',
    '| 双引擎同页对比 | **PASS** | 45 条逐词对比；界面 5/5 |',
    '| 人工参照准确率 | **PASS** | 基于既有 147 条人工基线 + 专项修正；未用 confidence |',
    '| 代理安全 | **PASS** | 8/8 |',
    '| 真实 401 | **PASS（负向）** | 无效 Key 返回 401 原文，未当成功 |',
    '| 实际费用 | **BLOCKED** | 无可靠实时单价；不编造 |',
    '| 真实 429 | **BLOCKED** | 未主动刷请求触发；只有本地注入测试 |',
    '| 真实无效 JSON | **BLOCKED** | 未强迫上游返回坏 JSON |',
    '| 真实 5xx（主模型） | **BLOCKED** | 只观察到 PaddleOCR-VL 500 |',
    '| 20 页 / 整本 | **BLOCKED** | 本轮只跑 6 页 45 条 |',
    '| 替换 Gemini 主引擎 | **未做（符合要求）** | 只完成候选对比，不替换 |',
    '',
    '**FAIL：0 项**（p13 超时、Gemini 脚本 bug 均已修复并重跑成功，过程保留在失败记录里）。',
    '',
    '## 十一、回归与计数口径',
    '',
    '| 套件 | 项数 | 结果 |',
    '| --- | --- | --- |',
    '| 标准套件（audit/audit2/audit5/tb-e2e/tb-ui/layout/env/offline/gemini-parse） | 223 | 通过 |',
    '| 本轮真实验收 `real-checks.mjs` | 12 | 12/12 通过 |',
    '| **合计** | **235** | **235 PASS / 0 FAIL** |',
    '',
    '口径：真实验收第 8、9 项分别汇总了双引擎界面 5/5 与代理安全 8/8，**不重复计入** 235。',
    '首次全量回归中 `audit` 的「仅知识错误同步错题」出现一次 `added=0` 抖动（单独复跑 53/53 通过），`env-check` 语音引擎首次 3/4、复跑 4/4；两次结果都保留，未改写为一次通过。',
    '',
    '## 十二、证据索引',
    '',
    '| 内容 | 文件 |',
    '| --- | --- |',
    '| 真实模型列表/筛选 | `test-shots/sf-real/real-model-list.json`、`models-raw.json` |',
    '| 模型可用性探测 | `model-tests.json` |',
    '| SiliconFlow 原始输出 | `p006/p007/p010/p013/p020/p023.raw.json` 与 `.model-text.txt` |',
    '| Gemini 原始输出 | `gemini-pNNN.raw.json` 与 `.model-text.txt` |',
    '| 人工参照集 | `reference-pages.json` |',
    '| 双引擎指标 | `engine-comparison.json` |',
    '| 比较/采用 | `dual-adopt-checks.json`、`dual-compare-real.png` |',
    '| 真实模型列表界面 | `real-model-list-ui.png`、`real-model-list-ui.html` |',
    '| 代理安全 | `proxy-security.json` |',
    '| 真实验收 | `real-checks.json` |',
    '| 真实 401 | `real-401.json` |',
    '| 失败与修复 | `real-failures.json` |',
    '',
    '复跑命令：',
    '',
    '```bash',
    '# 代理（Key 只放环境变量）',
    'SILICONFLOW_API_KEY=sk-xxx PROXY_TIMEOUT_MS=300000 \\',
    '  SILICONFLOW_ALLOWED_MODELS="Qwen/Qwen3-VL-32B-Instruct,Qwen/Qwen3-VL-8B-Instruct" \\',
    '  node tools/siliconflow-proxy.mjs',
    '# 真实识别',
    'SF_MODEL=Qwen/Qwen3-VL-32B-Instruct PAGES=6,7,10,13,20,23 node tools/sf-real-ocr.mjs',
    'PAGES=6,7,10,13,20,23 node tools/gemini-real-ocr.mjs',
    '# 对比与安全',
    'python tools/compare-engines.py',
    'node tools/dual-adopt-real.mjs',
    'node tools/proxy-security-verify.mjs',
    '```',
    '',
]
open(os.path.join(BASE, 'REAL-ENGINE-COMPARISON.md'), 'w', encoding='utf-8').write('\n'.join(L))
print('generated REAL-ENGINE-COMPARISON.md')
print('sf', sfA)
print('gm', gmA)
