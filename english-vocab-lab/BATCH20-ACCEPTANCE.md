# Gemini 连续 20 页真实教材压力测试与批量导入验收报告

- 对象：`E:/Git/english-vocab-lab` / `English-Vocabulary-Lab.html`
- 教材：`D:/qqdownloads/HY新版专四词汇8000.pdf`（430 页，206.2 MB，扫描件）
- 批次：连续 PDF 第 6–25 页（书内第 1–20 页），共 20 页
- 模型：`gemini-3.5-flash-lite`（Google Generative Language API v1beta）
- 验收时间：2026-11-23
- 产物：2,511,059 字节，SHA-256 `62ba42a0526daf1c1e4d60dd2d7526a0f1baeb1ecd0adc2daa707ec95d711ca5`（含 p23 无词头片段修复后重建）

## 结论先行

| 项目 | 结果 |
|---|---|
| 真实页面 | 20 页，全部真实调用 Gemini，**20 成功 / 0 失败** |
| 真实词条 | 模型输出 148 条；人工核对后真实词条 **147 条**，误识别 1 条（`awake`） |
| 人工核对量 | **147/147 全量核对**（超过要求的 100 条） |
| 单词拼写 | **100.0%（147/147）** |
| IPA 音标（严格逐字符） | **97.96%（144/147）**，真实错误 3 条 |
| 词性 | **98.64%（145/147）**，错误 2 条 |
| 中文释义对应 | **99.32%（146/147）**，错误 1 条 |
| 英文释义字段完整率 | **53.06%（78/147）**（另有 9 条英文释义/例句混入中文释义字段） |
| 双栏顺序 | **100.0%（147/147）** |
| 跨页续接 | 真实存在 **11 处**；检测 11/11，内容保留并正确挂接 **4/11**，误合并 **0**，重复建条 **0** |
| 页内跨栏续接 | 真实存在 **4 处**，全部正确并回左栏词条（4/4） |
| 漏词 / 重复词条 | **0 / 0** |
| Lesson 归属 | **100.0%（147/147）**；Lesson 1/2 边界用真实页眉交叉确认 |
| 实际入库 | 148 条写入 IndexedDB；`confirmed=false` 148/148、`provenance=gemini` 148/148 |

**判定：本批次整体质量达到上一轮水平（拼写持平、音标更好、词性/释义各多 1–2 条真实错误），并且首次用真实样本验证了跨页续接、页内跨栏续接和 Lesson 边界。可以进入下一阶段的分批扩大；但必须先解决「页首续接文本被模型漏输出」的问题（11 处中 7 处内容丢失），因此仍不得直接启动整本 430 页识别。**

补充（收尾复核）：复核阶段发现并修复了另一处**内容静默丢失**——p23 有 6 条、p21 有 1 条模型输出为 `word=null` 的释义分段，修复前被「无词头」逻辑整条丢弃且不计入任何统计。修复后这 **7 条原样保留为 `unassigned` 片段**（不建词条、不猜测归属、强制人工校对），全批 `noWordSkipped=0`，即再无静默丢弃的文本。

---

## 一、测试范围与真实调用

- 页面来源：用 `pypdf` 直接读取 PDF 内嵌的 DCTDecode 主扫描 JPEG，**无损**写出 p6–p25（不重采样、不重编码），并记录每页 SHA-256。20 张图哈希全部唯一。
- 与上一阶段一致性：新抽取的 p6/p10/p20 与上一阶段 PDF.js 渲染图像素平均差仅 **0.19/255**（仅 JPEG 重编码差异），确认是同一页面内容。
- 未处理其余 410 页：脚本只打开 p6–p25，未读取其他页图像。
- 真实调用通道：无头 Chrome 内 `Runtime.evaluate` 调用应用自身 `tbGeminiPage()`，走浏览器网络栈；Node/curl 经本机受限代理访问 Google 一直 502，故不使用。
- **认证方式整改**：API Key 只通过 `x-goog-api-key` 请求头传递，URL 中已无 `?key=`（5 处调用点全部整改；抓包验证请求体/URL/请求头，4/4 通过）。
- 模型名可配置：`SETTINGS.geminiModel` 设置页可改，脚本用 `MODEL` 环境变量覆盖。

## 二、逐页识别记录

| PDF 页 | 书内页 | 判定类型 | 词条 | 原始条数 | 过滤 | 续接片段 | 尝试 | 重试 | 耗时 | 总 tokens |
|---|---|---|---|---|---|---|---|---|---|---|
| 6 | 1 | vocabulary_lesson | 5 | 6 | 0 | 0 | 2 | 1 | 7.8 s | 4,776 |
| 7 | 2 | vocabulary_lesson | 9 | 9 | 0 | 0 | 2 | 1 | 9.2 s | 5,642 |
| 8 | 3 | vocabulary_lesson | 9 | 9 | 0 | 0 | 3 | 2 | 12.5 s | 5,517 |
| 9 | 4 | vocabulary_lesson | 8 | 8 | 0 | 0 | 2 | 1 | 7.3 s | 5,284 |
| 10 | 5 | vocabulary_lesson | 5 | 5 | 0 | 0 | 2 | 1 | 8.0 s | 5,034 |
| 11 | 6 | vocabulary_lesson | 12 | 13 | 1 | 1 | 2 | 1 | 9.6 s | 6,280 |
| 12 | 7 | vocabulary_lesson | 11 | 11 | 0 | 0 | 2 | 1 | 8.6 s | 5,920 |
| 13 | 8 | vocabulary_lesson | 11 | 12 | 1 | 1 | 2 | 1 | 19.3 s | 6,076 |
| 14 | 9 | vocabulary_lesson | 10 | 11 | 1 | 1 | 2 | 1 | 10.7 s | 5,778 |
| 15 | 10 | vocabulary_lesson | 10 | 11 | 1 | 1 | 2 | 1 | 8.5 s | 5,882 |
| 16 | 11 | vocabulary_lesson | 6 | 7 | 1 | 1 | 2 | 1 | 7.3 s | 5,119 |
| 17 | 12 | **exam_exercise** | 0 | 0 | 0 | 0 | 2 | 1 | 4.3 s | 3,366 |
| 18 | 13 | **exam_exercise** | 0 | 0 | 0 | 0 | 2 | 1 | 3.8 s | 3,354 |
| 19 | 14 | vocabulary_lesson | 5 | 5 | 0 | 0 | 2 | 1 | 6.2 s | 4,812 |
| 20 | 15 | vocabulary_lesson | 8 | 9 | 0 | 0 | 2 | 1 | 7.5 s | 5,482 |
| 21 | 16 | vocabulary_lesson | 8 | 10 | 2 | 2 | 2 | 1 | 8.1 s | 5,741 |
| 22 | 17 | vocabulary_lesson | 7 | 8 | 1 | 1 | 2 | 1 | 7.7 s | 5,414 |
| 23 | 18 | vocabulary_lesson | 8 | 14 | 6 | 6 | 2 | 1 | 9.1 s | 6,272 |
| 24 | 19 | vocabulary_lesson | 9 | 9 | 0 | 0 | 2 | 1 | 8.1 s | 5,701 |
| 25 | 20 | vocabulary_lesson | 7 | 8 | 1 | 1 | 2 | 1 | 7.7 s | 5,376 |

- p17/p18 经人工看图确认是「典型考题精练」选择题页，判 `exam_exercise`、0 词条**正确**，不是漏识别。
- 「过滤」列为 `rejected` 总数，只含两类，**都不是识别结果被扔掉**：①带续接标记的片段（会挂接到上页/左栏词条）；②`unassigned` 无词头片段（原样保留、不建词条、待人工归属）。
- p23 原始 14 条 = 8 条词条 + 6 条 `word=null` 的释义分段。这 6 条没有续接标记、是无头文本：**修复前被当作"无词头"整条丢弃**（`noWordSkipped=6`，且不进入任何统计），修复后保留为 6 条 `unassigned` 片段（`noWordSkipped=0`）。8 条词条中 1 条 `awake` 为误识别。
- p21 原始 10 条 = 8 条词条 + 1 条页首续接片段（`different`） + 1 条 `unassigned` 无词头片段。

## 三、全部词条清单

- `test-shots/batch20/entries.csv`：148 行，字段含 PDF 页、书内页、页面类型、左右栏、原书顺序、词条、音标、词性、中文释义、英文释义、置信度、是否待确认。
- `test-shots/batch20/entries.md`：按页分组的可读表格。

## 四、人工核对结果（10 项指标）

统计脚本：`tools/batch20_score.py`；基线：`test-shots/batch20/ground-truth-batch20.json`；输出：`test-shots/batch20/score-report.json`。

| # | 指标 | 结果 | 分子/分母 |
|---|---|---|---|
| 1 | 英语单词拼写准确率 | 100.0% | 147/147 |
| 2 | IPA 音标准确率（严格） | 97.96% | 144/147 |
| 3 | 词性准确率 | 98.64% | 145/147 |
| 4 | 中文释义对应准确率 | 99.32% | 146/147 |
| 5 | 英文释义完整率（definition 字段） | 53.06% | 78/147 |
| 6 | 双栏顺序准确率 | 100.0% | 147/147 |
| 7 | 跨页合并准确率（内容保留并挂接） | 36.36% | 4/11 |
| 7b | 页内跨栏合并准确率 | 100.0% | 4/4 |
| 8 | 漏词数量 | 0 | — |
| 9 | 重复词条数量 | 0 | — |
| 10 | Lesson 归属准确率 | 100.0% | 147/147 |

说明：
- 模型 `confidence` 只作待校对排序，**未参与任何准确率计算**。
- 英文释义完整率偏低主要是原书体例：p19/p21/p25 等页大量词条只有中文释义+英文例句，本身没有独立英文释义；模型对确有英文释义的页（p6/p10/p12/p24）保留较好。但确有 9 条把英文释义/例句塞进了 `chineseMeaning`（字段错位），见第五节。

## 五、错误详情

### 5.1 IPA 真实错误（3 条）

| 页 | 词 | 教材 | 模型 | 性质 |
|---|---|---|---|---|
| 13 | essential | `/ɪˈsenʃəl/` | `/Iˈsenʃəl/` | 大写 I 代替 ɪ |
| 20 | moreover | `/mɔːrˈəʊvə/` | `/mɔːrˈəʊvə(r)/` | r 归属音节错、多出可选 (r)（与上一轮同一缺陷复现） |
| 24 | irritate | `/ˈɪrɪteɪt/` | `/ˈɪriteɪt/` | 第二个 ɪ 写成 i |

### 5.2 词性错误（2 条）

| 页 | 词 | 教材 | 模型 |
|---|---|---|---|
| 7 | refrain | vt. | vi. |
| 23 | conscious | a. | （空） |

### 5.3 中文释义错误（1 条）

| 页 | 词 | 教材 | 模型 |
|---|---|---|---|
| 23 | conscious | 意识到的 | 意识到别的（病句） |

### 5.4 误识别 / 多词（1 条）

- p23 `awake`：来自 `conscious` 第②义项英文释义 "awake and able to understand what is happening around you 神志清醒的"，被模型当成独立词条（无音标、无词性）。已标记待人工删除。

### 5.5 释义字段污染与截断

- 英文释义/例句混入 `chineseMeaning` 共 9 条：p11 `relieve`、p12 `recovery/regain/revive/achievement`、p14 `halt`、p21 `associate/calculate/distinction`。
- p12 `revive` 还被塞入上一栏 `regain` 的续接文字「失难复得。②返回(某地),重回 regain the shore 重回岸边」。
- p21 `distinction` 中文释义在 `② the separation of people or things into` 处截断（后半句在 p22 页首）。
- p19 `reject` 音标字段写成「/rɪˈdʒekt/ vt. /rɪˈdʒekt/ n.」，混入词性（书中排版如此，但字段不规范）。

## 六、Lesson 与目录映射

- 目录来源：PDF p4/p5 已识别的真实目录，共抽出 **36 个 Lesson + 4 个 Part + 3 个附录**，见 `test-shots/batch20/lesson-mapping.json`。
- 偏移：**PDF = 书内 + 5**。不是靠单页推断——20 页的页脚页码逐页核对，p6=1、p7=2 … p16=11、p17=12、p18=13、p19=14、p25=20 全部成立。
- 边界交叉验证：
  - **Lesson 1**：p6 页眉真实印有「Lesson 1」，起始书内 1（PDF 6）；p17/p18 为「典型考题精练」练习页，属 Lesson 1 末尾；p19 页眉变为「Lesson 2」。因此 Lesson 1 = PDF 6–18（书内 1–13）。
  - **Lesson 2**：p19 页眉真实印有「Lesson 2」，起始书内 14（PDF 19），与目录一致；**结束页未处理，留空待人工确认，不虚构**。
  - 其余 Lesson 3–36：仅按「书内页 +5」给出待核验的 PDF 起始页，全部标记 `pending-body-check`，没有用正文核验，也没有写结束页。

## 七、跨页续接与跨栏续接（真实样本）

本批 20 页连续页面中**确实存在跨页续接，不是伪造案例**。

### 7.1 跨页续接 11 处

| 从 → 到 | 上页末词条 | 下页页首续文 | 模型是否保留续文 | 是否挂接 |
|---|---|---|---|---|
| 6→7 | entail | 工程建设需要大规模移民。 | 否 | 待确认 |
| 8→9 | bonus | way to motivate the workers. 从某种程度上来说… | 否 | 待确认 |
| 9→10 | resign | the low salary. 因为工资太低，我辞职了。 | 否 | 待确认 |
| 11→12 | rehearsal | Juliet is currently in rehearsal. 我们的新版《罗密欧与朱丽叶》… | 否 | 待确认 |
| 13→14 | essential | n. ①[常 pl.]要素，要点 The essentials of grammar… | **是** | **已合并** |
| 14→15 | owing | owing to the bad weather. 航班由于天气不好而搁浅了。 | 否 | 待确认 |
| 15→16 | smuggle | prohibited because it will make countries suffer losses… | **是** | **已合并** |
| 19→20 | infinite | may do infinite harm to students. 终日沉迷于电脑游戏… | 否 | 待确认 |
| 21→22 | distinction | different groups 区分,区别对待… | **是** | **已合并** |
| 22→23 | distinguish | 的那些物体吗? | 否 | 待确认 |
| 24→25 | apply | up to your face. 你不必在脸上涂那么多化妆品。 | **是** | **已合并** |

- 真实存在 11 处；系统对 11 处都产生了待确认或已挂接记录，**误合并 0 处**，**因片段重复建条 0 处**。
- 4 处已挂接：合并后保留 `crossPagePages=[上页,下页]`、`crossPageSegments`（两段原文快照）、`crossPageFragment`，并强制 `needsReview=true`、`confirmed=false`。
- 7 处未挂接的原因在上游：模型在下一页**根本没有输出页首续接文本**，不是解析器丢弃（已逐条在 `pNNN.model-text.txt` 中搜索确认）。这类内容需要人工补录，或下一阶段改提示词强制输出。

### 7.2 页内跨栏续接 4 处（全部修复）

| 页 | 左栏末词条 | 右栏顶部续文 |
|---|---|---|
| 11 | objection | to the plan. 请提出你反对这个计划的理由。 |
| 13 | respectable | ②fairly good 相当不错的 Her exam results were respectable… |
| 15 | feast | ①(~on) 尽情地吃 The children feasted on chicken and coconuts… |
| 21 | comparative | 语言做一个比较研究吧。 // Now I'm living in comparative comfort… |

4 处均已并回左栏词条，`crossColumnContinued=true`、`needsReview=true`，并保留片段原文。

## 八、Token 消耗与成本

| 项 | 值 |
|---|---|
| 总请求数（HTTP attempts） | 41 |
| 其中成功请求 | 20 |
| 重试/额外尝试 | 21 |
| 输入 tokens | 65,200 |
| 输出 tokens | 41,626 |
| 总 tokens | 106,826 |
| 平均 tokens/页 | 5,341 |
| 平均墙钟耗时/页（含图像注入） | 8.57 s |
| 最长单页 | 19.28 s（p13） |
| 20 页墙钟总耗时 | 171.3 s |
| 费用 | **未给出** |

- **为什么是 41 次请求**：本批数据采集时，`gemini-3.5-flash-lite` 每页都先吃一次 `thinkingConfig` 的 400 拒绝再回退，20 页各多 1 次；另 p8 多 1 次（3 次尝试）。该缺陷已修复（见第十一节），**修复后同类批次预期约 21–22 次请求**。
- 费用：未获取该账号计费档位与 `gemini-3.5-flash-lite` 的官方现行单价，按规则**不编造金额**；可按 `106,826 tokens` 乘官方单价复算。20 页约 10.7 万 tokens，线性外推 430 页约 230 万 tokens，但跨页/练习页比例会变化，仅供参考。

## 九、批量处理稳定性

| 场景 | 实测结果 |
|---|---|
| 串行执行（并发=1） | 20 页顺序执行，页间 1 s 间隔，未触发 429 |
| 主动暂停 | `PAUSE_AFTER=6` 跑完 6 页后正常退出，manifest 保留 7 页 PASS |
| 断点续传 | 第二次运行只处理剩余 13 页；manifest 时间戳证明 p6–p12 仍为首次运行时间（05:11–05:12），未被重新提交 |
| 不重复提交已成功页 | 续传日志逐页 `SKIP`，p6–p12 的 `attempts`/`at` 未变化 |
| 浏览器刷新/新进程 | 每次运行都是新 Chrome 实例（`run-suite` 临时 profile），续传仍成功，等价于刷新后继续 |
| 失败记录 | 失败会写 `pNNN.error.txt` 与 manifest `status=FAIL`，不影响其他页 |
| 429 限流 | 本批未自然触发；本地注入真实 429 响应，分类为「额度/限流」并重试后失败，提示正确 |
| 5xx | 本批未自然触发；注入 503，分类为「服务端错误」并重试 |
| 超时 | 注入挂起请求，按配置 20 s 超时并重试，最终报「请求超时」 |
| 页面处理失败 | 用不存在的模型名触发**真实 HTTP 404**，错误被识别为模型不支持，未产生 PASS |

- 失败探针证据：`test-shots/batch20/failure-probe.json`（注明 429/503/超时为本地注入的错误分支测试，不产生识别结果，不参与质量统计）。

## 十、数据入库

`tools/batch20-store.mjs` 在应用内创建教材、写入 2 个 Lesson 目录，再逐页调用 `tbSavePageEntries()` 写入 IndexedDB，并真实执行跨页合并 `tbResolveCrossPage()`，最后读回校验。

| 校验项 | 结果 |
|---|---|
| 词条总数与解析总数一致 | 148/148 |
| `confirmed=false` | 148/148（不因模型返回完整 JSON 就自动通过） |
| `provenance=gemini` | 148/148 |
| 每条有 PDF 页码 / 原书页码 / 左右栏 / 原书顺序 | 全部通过 |
| 每条有 Lesson / Part 归属 | 全部通过 |
| p6–p18 归 Lesson 1、p19–p25 归 Lesson 2 | 全部通过 |
| 20 页原始 OCR 全文 | 20/20 保存（`geminiRawFull` / `ocrRaw`） |
| 重复词统计 | `duplicateWords=0` |
| 低置信度/待校对 | 32 条 |
| p23 无词头释义分段 | 6 条原样保存为 `page.continuationFragments`，未误建词条（p23 词条数仍为 8） |

读回明细：`test-shots/batch20/store-readback.json`；校验汇总：`store-checks.json`（**14/14 PASS**）。

其中新增一条针对本轮修复的字段级校验：**p23 的 6 条无词头释义分段以 `page.continuationFragments` 原样入库，且 p23 词条数仍为 8（未因片段误建词条）**，读回值 `{fragsInStore:6, entriesInStore:8, unassigned:6, sourceEntries:8}`。

## 十一、本轮发现并修复的真实缺陷

| 编号 | 缺陷（真实证据） | 修复 | 验证 |
|---|---|---|---|
| B01 | API Key 同时放在 URL `?key=` 与请求头，违反本轮要求，且会进入代理日志/历史 | 5 处调用点全部改为只发 `x-goog-api-key` | 抓包：URL 无 key、请求头有 key，4/4 |
| B02 | 去重只按英文 word 全局合并，可能误删不同页/不同 Lesson/不同教材的同名词 | `tbMergeDuplicateEntries` 增加上下文作用域：页/课程/教材任一明确冲突即不合并，各自保留 | 单测：不同页不同 Lesson 同词保留 2 条 |
| B03 | 页首续接片段被词头过滤器整条丢弃（p25 `up to your face`、p22 `different`、p16 `word=null`） | 被判定非词头但带续接标记的项保留为 `continuationFragments`，不建词条、不丢失 | p25/p22/p16 片段保留并挂接 |
| B04 | 页内跨栏续接（右栏顶部）没有并回左栏词条，例句缺一截 | 解析后把右栏顶部续接片段并回本页左栏末词条 | p11/p13/p15/p21 四处例句补全 |
| B05 | 每页都先发一次带 `thinkingConfig` 的请求、吃 400 再回退，20 页浪费 20 次请求 | 按模型记忆「不接受 thinkingConfig」，后续页直接不发 | 注入测试：未登记时带、登记后不带，4/4 |
| B06 | 跨页合并只记 `crossPageMergedFrom` 一个页码，没有保留全部相关页码与两段原文 | 增加 `crossPagePages`、`crossPageSegments`、`crossPageConflicts`，合并前快照两段 | 入库读回可见 |
| B07 | `word=null` 且无续接标记的释义分段被当作"无词头"整条丢弃，且不计入任何统计（p23 6 条、p21 1 条），属于**内容静默丢失** | 只要条目含释义/例句文本就保留为 `continuationFragments`；无续接标记的标 `unassigned=true`，不建词条、不挂接、交人工；新增 `unassignedFragmentCount`、`noWordSkipped` 落盘 | 单测 case7 三项断言；重解析 p23 `fragments=6 / unassigned=6 / noWordSkipped=0`；入库 14/14 含专项校验 |

回归：audit 53 + audit2 18 + audit5 8 + tb-e2e 34 + tb-ui 20 + layout 60 + env-check 4 + offline-pdf 1 + 解析单测 22 = **220 项，219 通过 / 1 失败**。唯一失败项是 `env-check` 的「英语语音可用」：无头 Chrome（`--headless=new` + 临时 profile）`speechSynthesis.getVoices()` 返回 0，属**测试环境无 TTS 语音引擎**，不是应用逻辑缺陷；其余 3 项（页面启动、IndexedDB v2、刷新持久化）均通过。该项在有语音引擎的桌面浏览器中应可用，但本机当前环境无法验证，故如实计为失败，不改名放过。

## 十二、未解决问题 / BLOCKED

| 项 | 状态 | 说明 |
|---|---|---|
| 7 处跨页续接文本丢失 | **未解决** | 模型在下一页未输出续接文本，需人工补录或改提示词强制输出；不能靠解析器恢复 |
| 7 条 `unassigned` 无词头释义分段 | 待人工归属 | p23 6 条 + p21 1 条。已原样保留、不再丢失，但模型未给出词头，解析器**不做猜测**；需人工归并到对应词条或确认为独立义项 |
| p23 `awake` 误识别 | 未解决 | 单词级误判，已标待人工，需更强的「释义内英文词不是词头」规则 |
| IPA 3 条、词性 2 条、释义 1 条 | 未解决 | 本批真实错误，已逐条记录，不做数字美化 |
| 英文释义字段错位 9 条 | 未解决 | 英文被塞进 `chineseMeaning`，需后处理或提示词再约束 |
| 整本 430 页 | **未执行** | 本轮明确只做 20 页，禁止直接启动整本 |
| Lesson 3–36 边界 | 待人工确认 | 仅有目录页码与 +5 假设，未用正文核验，未写结束页 |
| 429 自然触发 | 未复现 | 本批未自然触发，仅做注入测试；不能宣称「已抗住真实限流」 |
| 实际 API 费用 | 未知 | 无官方单价与计费档位，不编造 |
| 206 MB 整本 ZIP 下载 | NOT TESTED | 与上一轮相同，未实下载 |
| Firefox / Safari / 真机 | NOT TESTED | 无对应环境 |

## 十三、复核方式

```bash
cd E:/Git/english-vocab-lab
bash build.sh                                                      # 重建单文件（含 B01–B07 修复）
python tools/batch20-extract.py                                    # 无损抽取 p6–p25 主扫描图
SUITE_TIMEOUT_MS=120000 node tools/run-suite.mjs gemini-parse-test # 22 项解析单测
SUITE_TIMEOUT_MS=180000 node tools/run-suite.mjs batch20-reparse   # 用已落盘原始返回重解析（不发 API）
SUITE_TIMEOUT_MS=180000 node tools/run-suite.mjs batch20-store     # 入库 + 跨页 + 读回校验
python tools/batch20_score.py                                      # 重算 10 项指标（读 store-readback）
```

真实调用（需用户自备有效 Key，会消耗额度）：

```bash
MODEL=gemini-3.5-flash-lite PAGES=6-25 TIMEOUT=150000 GAP_MS=1000 \
  node tools/run-suite.mjs batch20-run
```

证据目录 `test-shots/batch20/`：

- `pages/` —— 20 页原始扫描 JPEG + `extract-meta.json`（尺寸、SHA-256）
- `raw/pNNN.response.json` / `.model-text.txt` —— 原始模型返回
- `raw/pNNN.app-parsed.json` —— 解析后的结构化词条
- `manifest.json` —— 每页状态、token、耗时、尝试次数、图像哈希
- `reparse-report.json` —— 本地重解析变化、`unassigned` 片段分布（p21:1 / p23:6）、`silentSkipTotal=0`
- `score-report.json` / `ground-truth-batch20.json` —— 指标与人工基线
- `store-readback.json` / `store-checks.json` —— 入库读回与校验
- `lesson-mapping.json` —— 36 Lesson 待确认映射
- `failure-probe.json` / `thinking-verify.json` —— 失败路径与认证/参数验证
- `entries.csv` / `entries.md` —— 全部词条清单

**在整本 430 页完成识别并逐课人工确认之前，不得宣称整本华研教材已通过 OCR 准确性验收。**
