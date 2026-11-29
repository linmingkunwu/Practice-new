# English Vocabulary Lab：真实教材数据清洗、字段规范化与人工校对准备报告

批次：HY新版专四词汇8000 · PDF p6–p25（20 页真实扫描，148 条词条）
报告日期：2026-11-23
前置：上一阶段《跨页释义完整性专项整改》已完成，回归 235/235 通过。
本阶段范围：**不新增页面 OCR、不处理整本 430 页、不做大规模重构**。

---

## 一、结论先行

| 项 | 结果 |
| --- | --- |
| 词条总数 | **148**（不增不减），`confirmed=false` **148/148** |
| 62 条确定性例句拆分 | **62/62 已按规则写入**：59 条干净拆完；**3 条 `example` 残留中文**，标 `splitResidual=true` 转人工，未静默算完成。全部 `status=pending`，原始快照完整，逐条前后对照已落盘 |
| 52 + 20 条不可靠记录 | **72/72 一条未动**（校验通过） |
| 未分配释义片段 | **7 条**（p21:1 + p23:6）保留 |
| 跨页待确认结果 | **8 条**独立列表，未合并 |
| 音标双轨 | 原书标音 **11 条**（仅来自原图逐字核对）、规范 IPA **147 条**、留空 **1 条**（awake） |
| 原书页面图 | 20 页缩略图 + 20 页原图写入 IndexedDB，队列页可直接对照 |
| `awake` | `suspectHeadword=true` 保持、未删除、**未进入正式词库** |
| 历史错题 / 学习记录 | **零写入**（清洗只碰 textbooks / bookpages / bookimages / bookentries / meta） |
| 最终 10 项校验 | **15/15 PASS**（含新增 4b「3 条拆分残留如实标记」、刷新持久化、单步撤销、整批撤销与恢复） |
| 回归测试 | **265 项全通过**（标准套件 222 + 清洗校验 15 + 队列 UI 14 + 校对页 UI 14） |
| 用户确认 | **仍为 0**，没有任何一条被自动标记为用户已确认 |

**能否进入下一批连续 20 页**：可以，但必须带第七节的三个前置条件；**整本 430 页依然禁止启动**。

---

## 二、数据安全原则如何落实

| 原则 | 落实方式 |
| --- | --- |
| 1. 原始 OCR 永久保留 | 每条被改词条写入 `originalFields`（7 字段快照）；20 页 `geminiRawFull` 原始模型全文仍在 `raw/pNNN.model-text.txt`；页面 `ocrRaw` 保留 |
| 2. 不覆盖原始识别结果 | 所有写入走 `tbApplyFieldFix` / `tbCleanBatchApply`，修正值另存 `correctedFields`，主字段同步但原始永不丢 |
| 3. 不编造内容 | 确定性拆分只搬运已有英文/中文；IPA 只做格式校验不做转写；无法可靠取得时留空（awake 的 `phoneticIPA=''`）；**3 条拆不干净的只标记、不猜着补** |
| 4. 不自动标记用户已确认 | 所有清洗 `status=pending`，`confirmed=false`；「接受修正」也只写 `reviewAction='accepted'`，不碰 `confirmed` |
| 5. 保留修改前后差异 | `cleaning-batch.json` 每条有 `before`/`after`；`meta` 里 `cleanbatch:example-split-62-v1` 与 `reviewaction:*` 均含完整前后快照 |
| 6. 批量操作可撤销/恢复 | `tbCleanBatchUndo` / `tbCleanBatchRedo`；实测撤销 62 条 → 恢复 62 条，回到清洗后状态；撤销会一并清除 `splitResidual` 标记 |
| 7. 不破坏顺序/页码/Lesson | 校验 8：Lesson 1 = p6–p18（96 条）、Lesson 2 = p19–p25（52 条），栏位→原书序非递减，0 异常 |

便携版正式候选词库：`test-shots/batch20/candidate-bank-p6-p25.json`（308,847 字节，SHA-256 `4306f5fc36804eae342a1d169ac64048c80b4eaf3f610142364753d0c61328d4`），含全部 148 条字段、原始快照、双轨音标、`splitResidual` 诚实标记与页面结构，可用于导出/导入/恢复。

---

## 三、62 条确定性例句拆分

规则（`tools/example-split-plan.py` 与 `src/textbook-engine.js` 的 `tbStrictExampleSplit` 完全一致）：

1. 按 ` // ` 分段；
2. 每段在**首个中文字符**处切分，英文侧必须含 ≥3 个连续字母；
3. 中文侧若仍含 ≥3 个英文词 → 判「拆分不可靠」，不写入；
4. 只写 `example` 与 `exampleTranslation`；`word / phonetic / pos / meaning / definition` 一律不动。

分类结果：**134 条命中文英混排 → 62 可靠 / 52 不可靠 / 20 无法拆分**。本次只处理 62 条。

- `example` ← 英文原句（不混入其他例句）
- `exampleTranslation` ← 对应中文译文
- 逐条二次校验：写入前再跑一次确定性规则，与计划值不一致就跳过并留痕（本次 0 条跳过）
- `originalFields` 快照：**70 条被改词条全部有快照**（62 拆分 + 上一阶段 6 条 IPA/释义修正等）
- 每条 `fieldFixStatus='pending'`、`confirmed=false`

清单：`test-shots/batch20/split-62-list.md`、`split-62-list.json`、`example-split-plan.json`（含 `diff62` 逐条前后对照与 `residual3`）、`cleaning-batch.json`。

示例（p6 accomplish）：

| | example | exampleTranslation |
| --- | --- | --- |
| 前 | `Are you content to be a person who will never accomplish anything? 你甘心做一个人永远一事无成人吗？` | （空） |
| 后 | `Are you content to be a person who will never accomplish anything?` | `你甘心做一个人永远一事无成人吗？` |

### ⚠️ 62 条里有 3 条没拆干净（如实标记，未静默通过）

`approach`(p13)、`cease`(p14)、`rating`(p20) 的原书把「中文义项 + 英文例句 + 中文译文」写在同一段**且以中文开头**，确定性规则无法安全切开，拆分后 `example` 仍残留中文。例如 `approach` 的 `example` 尾部仍有 `①靠近,临近 the approach of night 夜幕降临 ②途径,方法…`。

处理方式（不编造、不硬切、不隐瞒）：

- 引擎 `tbCleanBatchApply` 写入后校验 `tbHasCjk(e.example)`，命中即 `splitResidual=true`、`needsReview=true`、`splitResidualNote` 写明原因，状态仍为 `pending`；
- 拆分计划 `example-split-plan.json` 增加 `residualAfterSplit` / `residual3` / `totals.residualInSafe=3`；
- 新增校验 **4b**：计划 3 条与库内 `splitResidual` 3 条一一对应且全为 `pending`，否则 FAIL；
- `split-62-list.md` 给这 3 行加 `⚠️` 并单列「需人工复核」段落，`manual-72-list.md` 追加「另外 3 条：来自 62 条拆分、但拆分不彻底」；
- 便携候选词库导出白名单补齐 `splitResidual` / `splitResidualNote`，避免导出后丢失该标记（本次修复前导出词库里这 3 条标记曾为 0）。

**结论口径**：62 条全部按规则写入且可撤销，但只有 **59 条算干净拆完**，3 条明确转人工，等用户对照原页清理。

**72 条人工处理清单**：`test-shots/batch20/manual-72-list.md`、`manual-72-list.json`。52 条是「中文段仍含英文」（如 frustrate、discourage、restrain），机械拆分会把第二条例句塞进译文；20 条结构更乱。全部保持原样，入口在队列页「例句译文混合」过滤 → 手动编辑 / 跳过 / 标记无效。

---

## 四、人工校对队列（新界面）

教材详情新增「**人工校对队列**」tab（共 7 个 tab）。

**8 类问题过滤**（按钮上直接显示条数）：英文释义缺失 / 中文释义异常 / 英文例句与中文译文混合 / 音标异常 / 词性缺失 / 跨页续接待确认 / 未分配释义片段 / 可疑词头。默认「全部」160 条待校对条目（同一条目可命中多类）。

**每条布局**：左侧原书 PDF 页面图（缩略图即时显示，异步换成 1000px 原图；跨页条目左右并排显示上页与下页两张原图）；右侧结构化词条内容，含 7 字段、音标双轨区块、修正前后对照、原始 OCR 提示、状态徽章。

**6 类用户动作**（全部写入可撤销操作日志）：

| 动作 | 效果 |
| --- | --- |
| 接受修正 | `reviewAction='accepted'`，**confirmed 仍为 false** |
| 手动编辑 | 7 字段弹窗，写入 `tbReviewActionApply(...,'edit')`，含前后快照 |
| 重新识别 | 标 `needsReOcr=true`，本阶段**不发起任何 OCR 调用** |
| 关联其他词条 | 只列相邻页候选，追加原文不覆盖 |
| 标记无效 | `invalidMarked=true`、排除正式词库，**原文保留、不删除** |
| 暂时跳过 | `reviewAction='skipped'` |

另有「撤销上一步」「查看操作日志（可撤销）」「整批撤销/恢复」。实测：接受修正 → 刷新页面仍在 → 撤销恢复到操作前；整批撤销 62 条 → 恢复 62 条，数据回到清洗后状态。

UI 冒烟：14/14 PASS（9 个过滤按钮、四张统计卡、11 张页面图加载、双轨字段、awake 特判、8 组两页原图对比、编辑弹窗 7 字段、日志弹窗、整批撤销/恢复）。

---

## 五、音标双轨制

详见 `PHONETIC-DUAL-TRACK.md`。要点：

| 字段 | 规则 |
| --- | --- |
| `phoneticOriginalBook` | **仅来自回看原书页面裁切图逐字核对的 11 条**；其余 137 条留空；已有值只补空不覆盖 |
| `phoneticOriginalBookSource` | `{by:'agent-page-image-review', crop, at}`，11 条齐全 |
| `phoneticIPA` | 只做格式校验（≥1 个 `/.../` 段、无大写拉丁、段外只允许词性缩写），**不做任何转写**；147 条取得 |
| `phoneticIPASource` | `gemini-ocr` / `agent-page-verification`；不可靠时为空 |
| `phoneticIPAVariants` | 多读音条目机械提取全部 IPA 段，不推测 |
| `phoneticIPAStatus` | 恒为 `pending` |

`awake` 无可信音标 → `phoneticIPA` 留空待人工补录，**没有推测发音**。

`tbPreferredPhonetic` 优先取原书标音；缺失才退回 IPA 并在听写题干标注来源标签。`TB.studyEntries` 额外排除可疑词头 / 非词条 / 无效标记，保证 `awake` 确认前不进正式词库。

> 重要边界：这批教材用旧式标音（`'` 作重音、`i` 代表 ɪ、不标词尾 `(r)`）。「规范 IPA」只是登记模型已输出的 IPA，**不是把原书标音转换过来，也没有逐字符与原书核对**。除 11 条外都需要人工对照页面补录。

---

## 六、特殊词条与待确认清单

- **`awake`（p23）**：队列页专门区块展示 p23 原图，保持 `suspectHeadword=true`，两个按钮「确认是独立词条 / 标记为非词条（不删除）」。确认前不删除、不进正式词库。
- **7 条未分配片段**：p21 1 条、p23 6 条保留；队列页可关联相邻词条、标记独立内容、标记无效、跳过；**不自动猜测归属**。
- **8 条跨页待确认**：`test-shots/batch20/cross-page-pending-list.md`。来自 5 个页对（7→8、10→11、16→17、20→21、23→24），其中 2 条 `possible_continuation`、5 条 `new_entry`、1 条 `uncertain`。「跨页与未分配校对」tab 新增独立列表，逐组并排显示两页原图、上页末词条、候选词、识别续文与依据；**只有点「确认并合并」才写入词条**。

---

## 七、跨页 API 成本优化：回放验证

### 7.1 做了什么

1. **单页提示词增第四步**：要求额外输出 `pageTopText` / `pageBottomText` / `unmatchedEdgeText`（页顶、页底、未匹配边缘文字的逐字抄录），并明确「页顶续文即使判断不出归属也必须抄下来，不得因无词头丢弃」。`tbParseOcrJson` 已解析这三个字段；旧数据缺字段时回填 `null`/`[]`，规则自动降级。
2. **结构化保存未匹配内容**：`page.unmatchedEdgeText` + 既有 `continuationFragments`（7 条 unassigned 仍在）。
3. **本地筛选规则** `tbLocalCrossPageScreening`：只用单页识别结果判断
   - A1/A2 上页自报页尾续接或末词条续接标志
   - A3 上页 `pageBottomText` 句未完（新字段）
   - D1 下页存在续接/未分配片段
   - D2 下页 `firstEntryContinuesFromPrevious`
   - D3 下页页顶未匹配文字（新字段）
4. **只对疑似页对做 Gemini 图像复核**；未命中的页对保留原图与人工审核入口。
5. **原图与边缘片段全部保留**：`pages/*.jpg`（原始扫描）、`edge/crops/*.png`（76 张无损裁切 + 原始坐标）、`raw/*.model-text.txt`（20 页模型全文）。

### 7.2 用当前 20 页验证召回

| 策略 | 11 处基线跨页命中 | 选中页对 | 结论 |
| --- | --- | --- | --- |
| 原方案（每对都复核） | 11/11 | 17 组实际调用 | 基准 |
| 只看上页自报标志（A） | **9/11** ❌ 漏 14→15 owing、19→20 infinite | 9 组 | **不可用**，会掉召回 |
| A ∪ D（本次采用） | **11/11** ✅ | **14 组** | 达标 |

被跳过的 5 组是 7→8、16→17、17→18、18→19、23→24。逐一核对其边缘复核原始输出：`possible_continuation` 且带候选词的为 **0**，全是 `new_entry` / `uncertain` 或练习页标题，因此**没有丢掉真实跨页续接**。23→24 的 1 条 `uncertain` 派生词行仍留在人工审核清单里。

### 7.3 优化前后 Token 对比

| | 原方案 | 优化后（回放估算） |
| --- | --- | --- |
| 正文识别 tokens | 106,826 | 106,826（不变） |
| 边缘复核 tokens | 108,045 | **89,055** |
| 合计 | 214,871 | **195,881** |
| 边缘复核请求 | 18 次（17 PASS + 2 SKIP + 1 重试） | **14 组** |
| 节省 | — | **18,990 tokens = 边缘 17.58% / 总量 8.84%，少 3 次调用** |

### 7.4 必须说清的限制

**这是离线回放，不是用更少 Token 重跑一遍模型。** 本阶段禁止新增页面 OCR，因此新提示词要求的 `pageTopText`/`pageBottomText` 尚未在真实调用中产出，回放时 A3/D3 自动回退为 A1/A2/D1/D2。

**决策**：召回 11/11 达标，允许把该筛选策略作为**下一批 20 页的「双跑对照」候选**（本地筛选 + 原全量方案同时跑，比对召回）；在双跑确认前**不替换原全量方案**，更不得据此启动整本 430 页。若下一批双跑中漏掉任一真实跨页续接，**立即回退到每对页面都复核的原方案**。

---

## 八、最终 10 项测试与回归

### 8.1 最终 10 项校验（`clean-verify-checks.json`，15/15 PASS）

| # | 项 | 结果 |
| --- | --- | --- |
| 1 | 148 条数量校验 | 148 / 148，不增不减 |
| 2 | 7 条未分配片段 | 7（p21:1 + p23:6） |
| 3 | 8 条待确认边缘结果 | 8（列表数 = pending 总数，5 个页对） |
| 4 | 62 条候选拆分 | 62/62，example/译文/释义/状态全部符合，0 异常 |
| 4b | 3 条拆分残留如实标记 | 计划与库内均为 `approach`/`cease`/`rating`，`splitResidual=true` 且 `pending`，未静默通过 |
| 5 | 52+20 不可靠记录 | 72/72 未自动修改 |
| 6 | 原始 OCR 快照 | 70 条被改词条全有快照，62 条原始 example 未变，20 页模型全文在 |
| 7 | 双轨音标 | 148 条有状态；原书标音 11 且 11 有原图来源；1 条 IPA 留空且无来源标记 |
| 8 | Lesson 与原书顺序 | Lesson 1:96 / Lesson 2:52，0 顺序异常 |
| 9 | 历史错题与学习记录 | 清洗未写入 words/phrases/groups/mistakes/assignments/homework/sessions；前后快照一致（words 36 / phrases 24 / groups 5 / 其余 0） |
| 10 | 保存与撤销 | 10a 操作刷新后仍在、10b 单步撤销恢复、10c 整批撤销 62 条并恢复 62 条 |

附加：20 页原图入库、无未捕获运行时异常。

### 8.2 完整回归（265 项 / 0 失败）

| 套件 | 项数 | 结果 |
| --- | --- | --- |
| audit | 53 | 53 PASS |
| audit2 | 18 | 18 PASS |
| audit5 | 8 | 8 PASS |
| tb-e2e | 36 | 36 PASS |
| tb-ui | 20 | 20 PASS |
| layout | 60 | 60 PASS |
| env-check | 4 | 4 PASS |
| offline-pdf | 1 | 1 PASS |
| gemini-parse-test | 22 | 22 PASS |
| **clean-verify（本阶段新增）** | **15** | **15 PASS** |
| **queue-ui（本阶段新增）** | **14** | **14 PASS** |
| **tb-review-ui（复核）** | **14** | **14 PASS** |
| 合计 | **265** | **265 PASS / 0 FAIL** |

说明：

- 标准 9 个套件用独立临时 profile 跑（`run-suite.mjs`），`tb-e2e 36/36`、`tb-ui 20/20` 已单独取完整汇总行确认；`clean-verify` / `queue-ui` / `tb-review-ui` 全部在**同一次、同一份全新 profile（`p-clean-final4`）** 的真实清洗数据上实跑。
- 流水线 `run-clean-pipeline.mjs` 串行执行「整改重建 → 清洗 → 最终校验 → 队列 UI 冒烟」，从零建库，不复用上次成功运行的 IndexedDB。
- **对测试的改动（透明说明）**：`tb-e2e` 原来硬编码「tab 数 = 5」，本阶段新增「人工校对队列」后变为 7。已改为断言 7，并新增两条 tab 存在断言（review / queue）。`clean-verify` 新增 **4b**（诚实标记校验），项数由 14 → 15。这两处都是**跟随规格更新/补强预期，不是放宽标准**；其余套件未改断言、未改基线、未改人工核对数据。

---

## 九、尚未解决 / 需要你决定

1. **用户确认数仍为 0**：148 条全部 `confirmed=false`，62 条拆分 `pending`，所有动作都是我在准备候选，没有替你确认任何一条。
2. **8 条跨页待确认 + 7 条未分配片段**仍待人工判断；队列页已提供原图对照与动作，但需要你操作。
3. **72 条不可靠例句**与 **137 条原书标音未录入**需要人工对照页面补录，系统不会推测。
4. **62 条里的 3 条拆分残留**（`approach`/`cease`/`rating`）已标 `splitResidual` 并保持 `pending`，需人工对照原页清理；系统不会为了「字段完整率」硬切或补写。
5. **音标口径**需产品决策：规范 IPA（当前）还是严格照原书旧式标音；若改，需同步调整 `tbPreferredPhonetic` 与听写展示。
6. **字段分离债务**：清洗后仍有 75 条命中「例句译文混合」（62 条已拆但状态未确认、72 条未处理、部分重叠），队列页已可过滤。
7. **成本优化只是回放**：新提示词的页顶/页底字段尚未在真实调用中产出，下一批必须双跑对照。

### 进入下一批 20 页的前置条件

1. 先处理 8 条跨页待确认与 7 条未分配片段，确认合并/归属动作在真实数据上无误；
2. 定下音标口径、72 条例句与 3 条拆分残留的人工处理节奏；
3. 下一批采用「本地筛选 + 原全量边缘复核」双跑，用真实调用验证召回不降。

**整本 430 页依然禁止启动。** 本轮只验证了 20 页、148 词条；更大规模版面（练习页、附录、索引）下跨页策略是否稳定，没有任何证据。

---

## 十、产物索引

| 内容 | 路径 |
| --- | --- |
| 主报告 | `DATA-CLEANSING-REPORT.md`（本文件） |
| 62 条候选拆分清单（含 3 条 ⚠️） | `test-shots/batch20/split-62-list.md` / `.json` |
| 62+72 拆分计划、前后对照、`residual3` | `test-shots/batch20/example-split-plan.json` |
| 72 条人工处理清单（含「另外 3 条」） | `test-shots/batch20/manual-72-list.md` / `.json` |
| 清洗批次（含逐条 before/after） | `test-shots/batch20/cleaning-batch.json` |
| 清洗后完整读回 | `test-shots/batch20/cleaning-readback.json` |
| 便携正式候选词库（含 `splitResidual`） | `test-shots/batch20/candidate-bank-p6-p25.json` |
| 音标双轨制修改记录 | `PHONETIC-DUAL-TRACK.md` |
| 跨页待审核清单 | `test-shots/batch20/cross-page-pending-list.md` |
| Token 优化对比与回放验证 | `test-shots/batch20/token-optimization.json` |
| 最终 10 项校验结果（15/15） | `test-shots/batch20/clean-verify-checks.json` |
| 队列 UI 冒烟结果 | `test-shots/batch20/queue-ui-checks.json` |
| 校对页 UI 冒烟结果 | `test-shots/batch20/review-ui-checks.json` |
| 历史数据前后快照 | `test-shots/batch20/history-before.json` |
| 本阶段新增/改动脚本 | `tools/example-split-plan.py`（`residual3`）、`tools/batch20-clean.mjs`（导出白名单补 `splitResidual`）、`tools/clean-verify.mjs`（4b）、`tools/queue-ui.mjs`、`tools/cross-page-screening.py`、`tools/gen-cleansing-docs.py`（⚠️ 段落）、`tools/run-clean-pipeline.mjs`（全新 profile） |
| 源码改动 | `src/textbook-engine.js`（提示词第四步、解析新字段、确定性拆分、`splitResidual` 诚实标记、批量撤销/恢复、动作日志、双轨音标、本地跨页筛选、边缘待确认列表）、`src/textbook-core.js`（正式词库排除未确认词头）、`src/views-textbooks.js`（队列 tab + 队列界面 + 跨页独立列表）、`src/views-dictation.js`（优先原书标音）、`tools/batch20-rectify.mjs`（稳定键兼容 / NO_CLOSE）、`tools/tb-e2e.mjs`（tab 断言） |
| 单文件产物 | `English-Vocabulary-Lab.html` 2,604,037 字节 / 13,053 行，SHA-256 `2b0625eab10a0558958091bdc276be0d82b48a375f5bff45206ef87b45917f4b` |
