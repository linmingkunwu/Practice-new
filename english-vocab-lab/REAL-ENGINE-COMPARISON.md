# 硅基流动真实视觉识别 + Gemini 双引擎对比报告

日期：2026-11-23　样本：华研专四 p6/p7/p10/p13/p20/p23（同一原图、同一提示词、同一参照集）

## 一、结论先行

| 项 | 结果 |
| --- | --- |
| 硅基流动真实识别 | **PASS**：6/6 页 HTTP 200，45/45 词条匹配，无漏词 |
| Gemini 真实识别 | **PASS**：6/6 页 HTTP 200，45/45 词条匹配，无漏词 |
| 双引擎同页对比 | **PASS**：45 条逐词对比 + 差异 + 分别采用（界面 5/5） |
| 真实模型列表 | **PASS**：92 个模型，视觉 12 个，可聊天视觉 9 个，纯文本 80 个被排除 |
| 代理安全 | **PASS**：8/8（仅 127.0.0.1、Origin 限制、路径/模型/大小限制） |
| 真实 401 | **PASS（负向）**：无效 Key 返回 HTTP 401 `Token is invalid.`，未当作成功 |
| 实际费用 | **未知**：未提供可靠实时单价，不编数字 |
| 是否替换 Gemini 主引擎 | **没有**：只完成对比与候选，不替换 |

> 重要安全提醒：本次 Key 曾出现在对话中，应视为已暴露。**请到硅基流动控制台轮换/吊销该 Key**。本仓库所有证据、HTML、备份、日志均未写入 Key。

## 二、模型配置修复

- 已移除过期默认值 `Qwen/Qwen2.5-VL-72B-Instruct`；`siliconflowModel` 默认改为**空**，不再硬编码任何永久默认模型。
- 未选择模型时，识别直接报「未选择硅基流动视觉模型」，不会偷偷回退到某个固定模型。
- 真实 `/models` 返回 **92** 个模型；按名称与真实探测筛选：视觉 **12** 个，其中**可聊天视觉 9 个**（`embedding/reranker/captioner` 被排除），纯文本 **80** 个被禁止作为 OCR 候选。
- 每个模型保存名称、视觉能力、是否可聊天、接口状态与测试时间（localStorage `evlab.sf.models.v1`）。
- 未额外抓取 Model Hub 网页作为唯一依据；以真实 `/v1/models` 返回 + 真实图片调用结果为准（网页与 API 可能不同步）。

### 可聊天视觉模型（真实列表）

- `PaddlePaddle/PaddleOCR-VL-1.5`
- `Qwen/Qwen3-VL-32B-Instruct`
- `Qwen/Qwen3-VL-32B-Thinking`
- `Qwen/Qwen3-VL-8B-Instruct`
- `Qwen/Qwen3-VL-8B-Thinking`
- `Qwen/Qwen3-VL-30B-A3B-Instruct`
- `Qwen/Qwen3-Omni-30B-A3B-Instruct`
- `Qwen/Qwen3-Omni-30B-A3B-Thinking`
- `deepseek-ai/DeepSeek-OCR`

本轮选用 **`Qwen/Qwen3-VL-32B-Instruct`** 做主测（真实 p6 探测 200）；`Qwen/Qwen3-VL-8B-Instruct` 作为可用性抽测，返回 200 / 80 tokens / 384 ms。
`PaddlePaddle/PaddleOCR-VL-1.5` 真实调用返回 HTTP 500，未作为主模型；`deepseek-ai/DeepSeek-OCR` 可调用但返回格式偏 OCR 原始文本，未用于本轮结构化对比。

## 三、真实调用记录

| 页 | SiliconFlow | tokens | 秒 | Gemini | tokens | 秒 |
| --- | --- | --- | --- | --- | --- | --- |
| p6 | 200 / 5 词条 | 12373 | 118.7 | 200 / 6 词条 | 5316 | 5.8 |
| p7 | 200 / 9 词条 | 13350 | 101.9 | 200 / 9 词条 | 6083 | 8.0 |
| p10 | 200 / 5 词条 | 13047 | 91.1 | 200 / 5 词条 | 5785 | 6.9 |
| p13 | 200 / 11 词条 | 14048 | 139.6 | 200 / 11 词条 | 6514 | 7.7 |
| p20 | 200 / 8 词条 | 13509 | 111.4 | 200 / 8 词条 | 6932 | 8.3 |
| p23 | 200 / 9 词条 | 13462 | 102.7 | 200 / 9 词条 | 6905 | 8.6 |

逐页原始响应、usage、耗时与重试记录：`test-shots/sf-real/pNNN.raw.json`、`gemini-pNNN.raw.json`。
p13 首轮因代理 120s 超时连续 3 次 502，调高到 300s 后重跑成功（200 / 9,773 字符 / 14,048 tokens / 139.6s），失败与修复均已保留。

## 四、双引擎指标（45 条同页样本，人工参照集）

| 指标 | Gemini | SiliconFlow |
| --- | --- | --- |
| 单词拼写准确率 | 100.00% | 100.00% |
| IPA 准确率 | 75.56% | 77.78% |
| 词性准确率 | 91.11% | 95.55% |
| 中文释义首义准确率 | 91.11% | 91.11% |
| 英文释义完整率 | 82.35% | 100.00% |
| 双栏/原书顺序（序列相似度） | 84.79% | 97.92% |
| 跨页续接（p6→p7） | 命中 | 未命中 |
| 漏词数量 | 0 | 0 |
| 多词数量 | 3 | 2 |
| 平均处理时间 | 7.5 秒 | 110.9 秒 |
| Token 使用量 | 37535 | 79789 |
| 实际费用 | 无法估算 | 无法估算 |

口径说明：

- 参照集来自 `reference-pages.json`：词表为已人工确认拼写 100% 的条目，字段用 `ipa-pos-verified.json` 的原书核对值修正已知错误，p23 已剔除 `awake`。
- 释义按**首义**比较（与上一阶段人工基线一致），不是整段字符串完全相等；IPA 只归一化重音符号、空格、斜杠与长短音冒号，不做音素替换。
- **模型自报 confidence 未参与任何准确率计算。**
- 未对 20 页全量重跑；本轮只比较 6 页 45 条，不能外推整本。

### 逐页明细

| 页 | 模型 | 参照 | 实出 | 拼写 | IPA | 词性 | 首义 | 英文释义 | 顺序 | 漏 | 多 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| p6 | Gemini | 5 | 6 | 100.0% | 100.0% | 80.0% | 100.0% | 80.0% | 0.55 | 0 | 1 |
| p6 | SiliconFlow | 5 | 5 | 100.0% | 100.0% | 100.0% | 100.0% | 100.0% | 1.00 | 0 | 0 |
| p7 | Gemini | 9 | 9 | 100.0% | 77.8% | 100.0% | 88.9% | 100.0% | 0.67 | 0 | 0 |
| p7 | SiliconFlow | 9 | 9 | 100.0% | 66.7% | 100.0% | 100.0% | 100.0% | 1.00 | 0 | 0 |
| p10 | Gemini | 5 | 5 | 100.0% | 100.0% | 100.0% | 100.0% | 0.0% | 1.00 | 0 | 0 |
| p10 | SiliconFlow | 5 | 5 | 100.0% | 100.0% | 100.0% | 80.0% | 100.0% | 1.00 | 0 | 0 |
| p13 | Gemini | 11 | 11 | 100.0% | 90.9% | 100.0% | 90.9% | 100.0% | 1.00 | 0 | 0 |
| p13 | SiliconFlow | 11 | 11 | 100.0% | 63.6% | 100.0% | 100.0% | 100.0% | 1.00 | 0 | 0 |
| p20 | Gemini | 8 | 8 | 100.0% | 12.5% | 87.5% | 87.5% | 100.0% | 1.00 | 0 | 0 |
| p20 | SiliconFlow | 8 | 8 | 100.0% | 75.0% | 87.5% | 62.5% | 100.0% | 1.00 | 0 | 0 |
| p23 | Gemini | 7 | 9 | 100.0% | 85.7% | 71.4% | 85.7% | 100.0% | 0.88 | 0 | 2 |
| p23 | SiliconFlow | 7 | 9 | 100.0% | 85.7% | 85.7% | 100.0% | 100.0% | 0.88 | 0 | 2 |

## 五、关键差异（真实错误，不粉饰）

- **SiliconFlow**：p7 `bewilder` IPA 写成 `/br'wilde/`（真错）；p13 `acquisition` 重音/元音错、`decent`/`tuition` 多插 `ə`；p20 `rate` 给了名词义项「速度；比率；价格」，参照首义是动词「评估」；p23 多出 `consciousness`、`aware` 两个派生词条目（多词 +2）。
- **Gemini**：p6 出现重复 `accomplish`，把 `disrupt` 的字段并进重复条目，导致 p6 多词 +1、顺序相似度降到 54.55%；p20 多个 IPA 用 `i` 代替 `ɪ` 且漏 `ə`（与参照体系差异，按严格口径计为错）；p23 同样多出 2 个派生词。
- **跨页**：p6→p7 的续接（`entail` → 次页首行）Gemini 标记 `lastEntryContinuesToNextPage=true`，SiliconFlow 为 false；两者 `p7` 首词都是 `bewilder`。因此本轮跨页命中 Gemini 1/1、SiliconFlow 0/1。

## 六、双引擎比较与采用

- 用真实 p6 两套结果验证比较界面：并排卡片、逐行差异、A/B 采用按钮、原始返回保留（4,135 / 5,519 字符）。
- 采用 Gemini：6 条进入候选确认页；采用 SiliconFlow：5 条进入候选确认页；**两者 `confirmed` 都为 false**，只代表选择候选，不代表用户确认。
- 证据：`dual-adopt-checks.json`（5/5）、`dual-compare-real.png`。

## 七、代理安全检查（8/8）

| 项 | 结果 |
| --- | --- |
| 1. 只监听 127.0.0.1（health 明确 host，且不含 Key） | PASS |
| 2. file://（Origin: null）允许访问 | PASS |
| 3. 非 file:// 网页来源被拒绝（403） | PASS |
| 4. 路径白名单：未知路径 404 | PASS |
| 5. 方法限制：GET chat/completions 405 | PASS |
| 6. 模型白名单：纯文本模型被拒绝（403） | PASS |
| 7. 请求体大小限制（>12MB 被拒绝/断开） | PASS |
| 8. 局域网地址不可访问（不暴露到 0.0.0.0） | PASS |

代理只监听 `127.0.0.1`；只接受 `Origin: null` / `Origin: file://` 或无 Origin；未知路径 404、GET chat 405、纯文本/未列入白名单模型 403、>12MB 请求被拒绝；局域网地址连接失败。

## 八、失败与修复记录

| 阶段 | HTTP/错误 | 原因 | 修复 |
| --- | --- | --- | --- |
| 模型探测 | height(8) or width(8) must be larger than 28 for Qwen 3 VL models. | 8×8 探测图过小 | sfTestModel 改用 64×64 画布；真实 p6 探测 200 |
| 模型探测 | Request failed: Unknown error. | 该模型不接受当前 chat 结构/当前不可用 | 不作为本轮主模型；保留在列表但标注未验证 |
| 模型探测 | 代理白名单最初未包含 ocr 标识 | 代理正则过窄 | 加入 ocr/dots 标识后真实调用 200 |
| 真实识别 | 代理转发失败：上游超时（120000 ms）×3 | p13 输出较长，代理 120s 超时 | 代理超时提到 300s 后重跑 p13：200 / 9773 字符 / 14048 tokens / 139.6s |
| Gemini 脚本 | promptVersion is not defined | 浏览器端引用了 Node 变量，HTTP 200 后抛错 | 移除浏览器端引用，Node 侧补版本；重跑 6/6 成功 |
| 代理 CORS | Failed to fetch（file:// 页面被 403） | Chromium 发送 Origin: file://，代理只允许 null | 同时允许 null 与 file://；其他来源仍 403；模型列表随即成功 |
| 无效 Key | {"code":30014,"data":null,"message":"Token is invalid."} | 真实无效 Key | 不重试、不当作成功；报告中标记为真实 401 |
| 安全白名单 | 模型不被允许：不在显式允许列表 | 代理只允许本轮使用的两个模型 | 按需修改 SILICONFLOW_ALLOWED_MODELS 环境变量 |

真实 401 原文：`%s`（`real-401.json`）。

## 九、仍未验证 / 不能声称

1. **真实 429**：未主动触发（避免刷请求产生费用）；只有本地注入的 429 降级测试，不能算真实 429 复现。
2. **真实无效 JSON**：未强迫上游返回坏 JSON；解析回退只在受控测试中验证。
2b. **429 / 预算 / 缓存 / 坏 JSON**：受控测试证据在 `test-shots/sf/sf-checks.json`（mock 上游），不冒充真实服务错误。
3. **真实 5xx**：仅观察到 PaddleOCR-VL 的 500；未对主模型制造 5xx。
4. **实际费用**：未知。没有可靠实时单价，未按猜测填写；`cost=null`。
5. **规模**：只跑 6 页 45 条；未跑 20 页，更未跑整本 430 页。
6. **参照集边界**：参照字段来自已人工核对的 Gemini 条目 + 专项修正，不是重新从原图逐字录入；IPA 严格口径会放大体系差异。
7. **模型能力判断**：视觉能力主要按真实列表名称 + 一次真实图片调用验证，未逐个跑全部 9 个可聊天视觉模型。
8. **替换主引擎**：没有替换。Gemini 仍是主引擎；SiliconFlow 仅完成候选对比。

## 十、最终验收状态（PASS / BLOCKED / FAIL）

| 项 | 状态 | 依据 |
| --- | --- | --- |
| 真实模型列表 | **PASS** | 92 个模型；视觉 12、可聊天视觉 9、纯文本 80 被排除 |
| 真实视觉识别 | **PASS** | 6/6 页 HTTP 200，45/45 词条匹配 |
| 真实 Token 记录 | **PASS** | SiliconFlow 79,789；Gemini 37,535 |
| 双引擎同页对比 | **PASS** | 45 条逐词对比；界面 5/5 |
| 人工参照准确率 | **PASS** | 基于既有 147 条人工基线 + 专项修正；未用 confidence |
| 代理安全 | **PASS** | 8/8 |
| 真实 401 | **PASS（负向）** | 无效 Key 返回 401 原文，未当成功 |
| 实际费用 | **BLOCKED** | 无可靠实时单价；不编造 |
| 真实 429 | **BLOCKED** | 未主动刷请求触发；只有本地注入测试 |
| 真实无效 JSON | **BLOCKED** | 未强迫上游返回坏 JSON |
| 真实 5xx（主模型） | **BLOCKED** | 只观察到 PaddleOCR-VL 500 |
| 20 页 / 整本 | **BLOCKED** | 本轮只跑 6 页 45 条 |
| 替换 Gemini 主引擎 | **未做（符合要求）** | 只完成候选对比，不替换 |

**FAIL：0 项**（p13 超时、Gemini 脚本 bug 均已修复并重跑成功，过程保留在失败记录里）。

## 十一、回归与计数口径

| 套件 | 项数 | 结果 |
| --- | --- | --- |
| 标准套件（audit/audit2/audit5/tb-e2e/tb-ui/layout/env/offline/gemini-parse） | 223 | 通过 |
| 本轮真实验收 `real-checks.mjs` | 12 | 12/12 通过 |
| **合计** | **235** | **235 PASS / 0 FAIL** |

口径：真实验收第 8、9 项分别汇总了双引擎界面 5/5 与代理安全 8/8，**不重复计入** 235。
首次全量回归中 `audit` 的「仅知识错误同步错题」出现一次 `added=0` 抖动（单独复跑 53/53 通过），`env-check` 语音引擎首次 3/4、复跑 4/4；两次结果都保留，未改写为一次通过。

## 十二、证据索引

| 内容 | 文件 |
| --- | --- |
| 真实模型列表/筛选 | `test-shots/sf-real/real-model-list.json`、`models-raw.json` |
| 模型可用性探测 | `model-tests.json` |
| SiliconFlow 原始输出 | `p006/p007/p010/p013/p020/p023.raw.json` 与 `.model-text.txt` |
| Gemini 原始输出 | `gemini-pNNN.raw.json` 与 `.model-text.txt` |
| 人工参照集 | `reference-pages.json` |
| 双引擎指标 | `engine-comparison.json` |
| 比较/采用 | `dual-adopt-checks.json`、`dual-compare-real.png` |
| 真实模型列表界面 | `real-model-list-ui.png`、`real-model-list-ui.html` |
| 代理安全 | `proxy-security.json` |
| 真实验收 | `real-checks.json` |
| 真实 401 | `real-401.json` |
| 失败与修复 | `real-failures.json` |

复跑命令：

```bash
# 代理（Key 只放环境变量）
SILICONFLOW_API_KEY=sk-xxx PROXY_TIMEOUT_MS=300000 \
  SILICONFLOW_ALLOWED_MODELS="Qwen/Qwen3-VL-32B-Instruct,Qwen/Qwen3-VL-8B-Instruct" \
  node tools/siliconflow-proxy.mjs
# 真实识别
SF_MODEL=Qwen/Qwen3-VL-32B-Instruct PAGES=6,7,10,13,20,23 node tools/sf-real-ocr.mjs
PAGES=6,7,10,13,20,23 node tools/gemini-real-ocr.mjs
# 对比与安全
python tools/compare-engines.py
node tools/dual-adopt-real.mjs
node tools/proxy-security-verify.mjs
```
