# PROOFREAD-PROGRESS.md 独立复核报告

复核对象：`PROOFREAD-PROGRESS.md`（2026-11-23，第一批教材人工校对与正式词库建立）
复核方式：不采信报告结论，独立复跑验收与回归套件、从原始数据重算全部数字、核对构建产物与源码一致性、逐项对照任务书
复核日期：2026-11-23
结论：**报告的核心结论可复现，未发现造假、占位或把未完成算成完成的情况**；发现 1 个可复现性缺陷（P2）与 5 处断言/措辞强度问题（P3），均不影响「本阶段验收通过」这一结论。

---

## 一、先给结论（三档置信度）

| 结论 | 置信度 | 依据 |
| --- | --- | --- |
| 19/19 验收断言可独立复现 | **高（已复跑）** | 在基线副本上复跑 `proofread-phase`，19 PASS / 0 FAIL |
| 285 项回归可独立复现 | **高（已复跑）** | 13 个套件全部 exit=0，逐套件计数求和 = 285 |
| 报告里的每个数字都与原始数据一致 | **高（已重算）** | 不调用 `tbProofreadStats`，直接从 entry 字段重算，逐项吻合 |
| 交付的 HTML 与源码一致（非陈旧构建） | **高（哈希比对）** | 从 `src/` 重建，SHA256 与 `English-Vocabulary-Lab.html` 完全相同 |
| 本阶段确实没有替用户确认任何一条 | **高（已核）** | `confirmed=0`、`formal=0`、`studyEntries=0`；测试里的确认均在测后撤销 |
| 8 条跨页「确认并合并」的写入结果 | **中（代码路径已核，未实际点写入）** | 代码里只有点击处理器会减 `pending` 并合并；测试只验证了列表、两页原图与按钮存在 |
| 真实用户长期使用后的正式词库形态 | **不确定，需你定** | 所有确认流程都是「自测→立即撤销」，最终刻意回到 0 条 |

---

## 二、验收复跑（19 项）

在 `p-clean-final6` 的**副本**上复跑（原始 profile 未改动）：

```
PROOFREAD SUMMARY passed 19 failed 0 total 19
```

19 项逐条 PASS，与 `test-shots/batch20/proofread-checks.json` 记录一致，包括：

- 148 条不增不减；59 条安全拆分（`cleanBatchId=example-split-62-v1`、`fieldFixStatus=pending`、均有 `originalFields`）；58 条可直接确认、`awake` 被拦。
- 3 条残留（approach / cease / rating）`splitResidual=true` 且确认按钮禁用。
- 52 + 20 未被污染（无 `cleanBatchId`、`example` 与基线逐字一致）。
- 8 条跨页（7-8 / 10-11 / 16-17 / 20-21 / 23-24，pending 合计 8）；7 条未分配（p21:1 + p23:6）。
- `awake` 不在 `studyEntries`；11 条原书标音来源均为 `agent-page-image-review`；传入 `/FAKE-NEVER-WRITE/` 后原值不变。
- 历史数据 store 级完全一致：words 36 / phrases 24 / groups 5 / mistakes 0 / assignments 0 / homework 0 / sessions 0。
- `reviewAction=accepted` 不产生 `confirmed`；`userVerified` 是独立状态且可撤销；确认→刷新仍在；撤销→words 回到 36。
- 校对总览 8 张统计卡；批量确认初始 disabled，59 条差异逐条打开后解禁且文案为「可入库 58 条（1 条待判词头）」。
- 4 个专项队列分别可进入：残留 3（3 个编辑入口、3 个禁用确认）/ 不可靠 52（52 个建议入口）/ 复杂 20 / 安全 59（58 个可确认）。

---

## 三、回归复跑（285 项）

| 套件 | 报告值 | 复跑值 | 结果 |
| --- | --- | --- | --- |
| audit | 53 | 53 / 53 | exit 0 |
| audit2 | 18 | 18 / 18 | exit 0 |
| audit5 | 8 | 8 / 8 | exit 0 |
| tb-e2e | 37 | 37 / 37 | exit 0 |
| tb-ui | 20 | 20 / 20 | exit 0 |
| layout | 60 | 60 / 60 | exit 0 |
| env-check | 4 | 4 / 4 | exit 0 |
| offline-pdf | 1 | 1 PASS | exit 0 |
| gemini-parse-test | 22 | 22 / 22 | exit 0 |
| clean-verify | 15 | 15 / 15 | exit 0 |
| queue-ui | 14 | 14 / 14 | exit 0 |
| tb-review-ui | 14 | 14 / 14 | exit 0 |
| proofread-phase | 19 | 19 / 19 | exit 0 |

标准套件合计 223，本阶段套件合计 62，**总计 285，与报告一致**。

---

## 四、数字独立重算

不调用应用自身的统计函数，直接从 IndexedDB 的原始 entry / page 字段重算：

| 指标 | 报告 | 重算 | 结论 |
| --- | --- | --- | --- |
| 候选总数 | 148 | 148 | ✓ |
| 五态分布 | 78/70/0/0/0 | 78/70/0/0/0 | ✓ |
| 待确认单词 | 148 | 148 | ✓ |
| 待确认例句 | 142 | 142 | ✓ |
| 待确认中文翻译 | 66 | 66 | ✓ |
| 待确认音标 | 137 | 137 | ✓ |
| 待确认词性 | 2 | 2 | ✓ |
| 跨页待确认 | 8 | 8 | ✓ |
| 未分配片段 | p21:1 + p23:6 | 1 + 6 | ✓ |
| 可疑词头 | 1 | 1（awake） | ✓ |
| 拆分四分类 | 59/3/52/20 | 59/3/52/20 | ✓ |
| 原书标音已登记 | 11 | 11 | ✓ |
| 规范 IPA | 147 有 / 1 空 | 147 / 1（awake） | ✓ |
| IPA pending | 148 | 148 | ✓ |
| confirmed / verified | 0 / 0 | 0 / 0 | ✓ |
| 清洗批次 | 62 = 59 + 3 | 62 | ✓ |
| Lesson 归属 | 未在报告写死 | Lesson 1: 96 + Lesson 2: 52 = 148 | ✓ |

另有独立来源交叉验证：

- `candidate-bank-p6-p25.json` 实际 148 条。
- `example-split-plan.json` 实际 safe62=62、residual3=3、risky52=52、unsplittable20=20。
- 原书顺序/页码覆盖率：`lessonId`、`pageNo`、`printedPage`、`originalOrder`、`column` 均 148/148，且 `pageNo|column|originalOrder` 无重复键。
- 3 条残留的 `example` 至今仍含中文（未静默通过）。
- 20 页均有模型全文 `geminiRawFull`（例：p6 4557 字符、p7 7033、p8 6872）。

---

## 五、构建一致性

用 `src/` 按 `build.sh` 重建到临时目录：

```
rebuilt : D493BA70793D1CC1E9C5FDFD34C7E79DEE83B571DD91919B961B3F03A09C4603
shipped : D493BA70793D1CC1E9C5FDFD34C7E79DEE83B571DD91919B961B3F03A09C4603
```

**字节级一致**：交付的 2.6 MB HTML 就是当前源码的构建结果，不存在「源码改了但产物没重建」。报告「引擎改动/界面改动」列出的文件与产物对得上。

---

## 六、任务书覆盖核查

任务书：ChatGPT 对话中「English Vocabulary Lab：第一批教材数据人工校对与正式词库建立」。

| 任务书要求 | 结论 | 证据 |
| --- | --- | --- |
| 一、校对任务总览：8 项待确认 + 四类状态分开 | PASS | 8 张统计卡；5 个状态分布真实渲染；四类状态口径与代码一致 |
| 二、59 条专项确认（原始/拆分后/快照/pending） | PASS（结构性） | 每条含拆分前后对照与快照；闸门 0/59→59/59；58 条可确认 |
| 三、3 条残留专用编辑器 | PASS | 实测弹窗含 3 个输入框（释义/例句/译文）+ 原图 5 张，且原图逐条可看 |
| 四、72 条不可靠记录不自动修改 | PASS | 52 + 20 分类正确、`example` 未改、无清洗批次；52 条建议弹窗只读展示，写入需二次确认 |
| 五、音标双轨制 | PASS | 11 条原书标音来源可溯；导入不覆盖（假值测试）；手工编辑不写原书轨道 |
| 六、8 跨页 / 7 未分配 / awake | PASS（跨页写入为部分） | 列表/两页原图/续文/确认按钮齐备；未分配 7 条保留；awake 拦截 |
| 七、状态管理：accepted ≠ confirmed | PASS | 五态机 + `tbConfirmBlockers`；`userVerified` 独立且可撤销 |
| 八、正式词库与撤销 | PASS | 确认后主档含 sources（book/edition/part/lesson/页码/顺序/时间）；撤销后 words 回到 36 |
| 九、按教材/Lesson/确认状态筛选 | PASS | 三个下拉：教材、全部 Lesson/Lesson 1/Lesson 2、6 个状态（含正式词库） |
| 最终验收 10 项 | 9 项 PASS，1 项部分 | 第 5 项「8 条跨页可正确关联」只验证到可操作层，未实际执行合并写入 |

### 一个补充发现

「分句建议（只读）」弹窗里有一个 **「采用建议并写入（可撤销）」** 按钮（不确定分段时禁用）。所以严格说，弹窗不是纯只读：**打开时不写**、**写入需再确认一次**。报告写的「不落库 / 不自动修改」成立，但「只读」这个词容易被理解成完全没有写入路径。

---

## 七、发现的问题

### P2 — 验收依赖一个未记录的 Chrome profile（可复现性缺陷）

- 报告没有写明基线数据在哪个 profile / 如何重建；仓库里有 6 个近似 profile（`p-clean`、`p-clean-final2..6`）。
- 实测：对 `p-clean-final`（上次会话遗留的无头实例所用 profile）复跑 `proofread-phase` 得到 **15/19**，因为该 profile 只应用了 16 条清洗、残留 0 条；换成 `p-clean-final6` 才是 **19/19**。
- 影响：任何人拿错 profile 重跑，会得到「4 项 FAIL」的相反结论。
- 建议：报告里写明基线 profile 名，或补一个「从 `candidate-bank` 重建基线」的种子脚本（`batch20-rectify` + `batch20-clean` 已有，写明参数与顺序即可）。

### P3 — 断言与措辞强度

1. 第 11 项断言名是「8 项统计 + 5 个状态分布」，实际断言 `stageCards >= 1`；我实测 5 个状态确实都渲染，但断言本身弱于名字。
2. 第 15 项名字是「三个专项队列」，实际断言四个队列（3/52/20/59）。
3. 「59 条逐条确认」是结构性验证（字段、差异、按钮、闸门 59/59），没有对 59 条逐一点「接受」——风险低，但与字面「逐条」有差距。
4. 「285 项」是测试条数，其中 `proofread-phase` 19 项与 `clean-verify`/`queue-ui` 部分覆盖重叠，不等于 285 个独立检查点。
5. 「8 条跨页确认并合并」未实际点击写入：代码里 `pending` 只在点击处理器中递减、合并带 `source:'manual-edge-confirm'`，逻辑正确，但缺一次真实合并后的数据核对。

---

## 八、不敢打包票的部分

- **正式词库的真实长期形态**：所有确认动作都在测试里自测后撤销，最终刻意回到 `confirmed=0`。这符合「不替用户确认」的约束，但也意味着「用户真正确认后的数据形态」只有一次性自测证据。
- **52 条建议的写入闸门**：只抽查了 1 条（apply 按钮 disabled）；未逐条检查 52 条的 `canApply`。
- **真实 Gemini 调用**：本阶段按报告口径未调用；「未配置时提示未调用 AI」只做了代码与文案核对，没有在 UI 里实际断开 Key 复现该提示。
- **跨页合并后的词条文本质量**：未执行写入，无法判断合并后 `example/translation` 是否逐字等于原书。

---

## 九、复跑方法（本次实际执行）

```powershell
# 1) 标准回归（每套件用全新临时 profile）
cd E:\Git\english-vocab-lab
node tools/run-suite.mjs audit audit2 audit5 tb-e2e tb-ui layout env-check offline-pdf gemini-parse-test

# 2) 本阶段套件：复制 p-clean-final6 后，在副本上跑（原始 profile 不动）
#    每套件一份独立副本，端口 9570-9573，CDP_PORT 传入
node <verify-copy>/clean-verify.mjs
node <verify-copy>/queue-ui.mjs
node <verify-copy>/tb-review-ui.mjs
node <verify-copy>/proofread-phase.mjs
```

说明：本次复核的输出重定向到 `E:\Temp\evl-verify\`，**未覆盖** `test-shots/batch20/` 下任何证据文件；`proofread-checks.json`、`regression-proofread.json` 保持原样。

环境备注：复核时发现并关闭了一个上次会话遗留的无头 Chrome（`--remote-debugging-port=9530`，profile `p-clean-final`），它当时处于清洗只应用了 16 条的中途状态。

---

## 十、最终判断

**报告的主要结论成立**：19/19 与 285 均可复现，所有数字与原始数据吻合，构建产物与源码一致，且确实没有任何一条被系统替用户确认。除 P2 的 profile 依赖外，其余问题都属于「断言写得比实际验证强一点」和措辞精度，不是功能缺陷。

如果要提高这份报告的可信度，优先做两件事：

1. 在报告里写清基线 profile / 重建步骤（P2）。
2. 补一次「跨页确认并合并」的真实写入核对，并把第 11、15 项断言改成与名称匹配的强度（P3）。
