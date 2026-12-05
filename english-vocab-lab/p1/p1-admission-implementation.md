# P1 准入规则实现说明（数据层）

日期：2026-11-26
范围：把准入从“设计/按钮”落到数据层，并堵住两个绕过入口。
未迁移任何正式数据；正式库仍为 430 页 / 4,156 条 / `confirmed=0`。

---

## 1. 新增/修改的代码

| 位置 | 变更 |
|---|---|
| `src/textbook-engine.js` → `p1DeriveReviewStatus(e)` | 旧字段推导：rejected / verified / in_review / not_reviewed；只在缺 `reviewStatus` 时使用 |
| `src/textbook-engine.js` → `p1AdmissionCheck(entry, book)` | **唯一准入判定**，返回 `{ok, reasons:[{code,field,message}]}`，只读 |
| `src/textbook-engine.js` → `tbConfirmBlockers(e)` | 改为调用准入，返回中文消息数组（兼容旧 UI） |
| `src/textbook-engine.js` → `tbConfirmEntry` | 先跑准入；失败抛 `ADMISSION_BLOCKED` 并带 `reasons`；不再只查单词/释义 |
| `src/textbook-core.js` → `TB.admissionCheck` | 对外只读包装，供 UI 预检 |
| `src/textbook-core.js` → `TB.confirmEntries` | **不再直接 merge**；逐条调用 `tbConfirmEntry`，返回 `{merged, skipped, blocked[]}` |
| `src/views-textbooks.js` → 批量确认 | 先分组统计“可确认/不可确认”，二次确认；写入仍由数据层复查 |
| `src/views-textbooks.js` → 词条编辑弹窗 | 勾选“确认并合并”不再直接写 `confirmed`，改走 `tbConfirmEntry`；被拦时提示原因 |
| `src/textbook-engine.js` → `tbMarkEntryVerified` | 写入 `reviewStatus=verified` 与四个核心字段的完整性；缺内容的字段标 `incomplete` |
| `src/textbook-engine.js` → `tbReviewActionApply` | 快照键补齐新字段；编辑/接受/重识别后 `reviewStatus` 回到 `in_review`，字段完整性回 `unknown`，已解决问题重新打开 |

---

## 2. 准入规则（代码即规则）

| 代码 | 含义 |
|---|---|
| `rejected_entry` | 已标记不属于原书 |
| `not_verified` | 人工未核对完成 |
| `no_traceable_page` | 缺页码 |
| `word_empty` / `meaning_empty` | 词头/释义为空 |
| `word_not_verified` | 单词拼写未核对 |
| `phonetic_unhandled` | 音标未核对且未标 `not_applicable` |
| `pos_unverified` | 词性未核对且未标 `not_applicable` |
| `meaning_incomplete_unaccepted` | 释义未核对，或不完整且未被接受 |
| `blocking_issue_open` | 存在未解决的 blocking 问题 |
| `not_entry` / `suspect_headword` | 非词条/可疑词头未判定 |
| `split_residual` / `needs_reocr` | 例句残留 / 待重识别 |

不检查：AI 补充是否存在、英文释义/例句是否非空（原书没有即 `not_applicable`）。

---

## 3. 堵住的两个绕过点

1. **批量确认**：原 `TB.confirmEntries` 直接 `mergeEntryToMaster`，完全不查闸门。现在逐条 `tbConfirmEntry`。
2. **词条编辑弹窗**：原来复选框直接 `e.confirmed = checked` 再 merge。现在保存后调用 `tbConfirmEntry`，失败则提示原因并保持未确认。

---

## 4. 真实代码回归测试（独立配置）

`tools/p1-admission-test.mjs`，11 条断言全部通过：

| 断言 | 结果 |
|---|---|
| A1 未核对条目被拦截（`not_verified`） | 通过 |
| A2 拦截时 `confirmed` 未写入 | 通过 |
| B1 标记已核对后准入通过 | 通过 |
| B2 确认后 `confirmed=true` 且有主档 | 通过 |
| B3 撤销确认恢复 `confirmed=false` 并解绑 | 通过 |
| C1 批量 3 条只放行 1 条 | 通过 |
| C2 被拒绝条目未被确认 | 通过 |
| F1 编辑已核对条目 → `in_review` + 完整性 `unknown` | 通过 |
| F2 编辑后准入重新拦截 | 通过 |
| F3 撤销编辑恢复 `verified` + `complete` | 通过 |
| E 测试前后 4,156 条、哈希一致 | 通过 |

数据一致性：测试前后 `entries=4156`、`confirmed=0`、哈希 `5588677` 不变。

---

## 5. 行为变化（必须知道）

1. **现在无法直接确认任何 OCR 词条**：必须先“标记已核对”。
   正式库 4,156 条目前的 `reviewStatus` 都是推导值 `not_reviewed`，准入会全部拦截——这是设计预期。
2. “标记已核对”按钮已有（校对总览页），点击后：
   - 四个核心字段有内容 → 记为 `complete`；
   - 缺音标/词性/释义 → 记为 `incomplete`，仍会被准入拦住，直到人工补齐或明确标 `not_applicable`。
3. 批量确认会先显示“可确认/不可确认 + 原因”，不再闷头合并。

---

## 6. 尚未完成

- UI 五态徽标、问题面板、逐字段完整性操作（目前只有“标记已核对”这一粗粒度入口）；
- `reviewStatus` 的正式迁移（本轮不写正式数据）；
- 批量确认的“整批撤销”入口；
- 拒绝已确认条目时的下游主档检查（现有 `tbUnconfirmEntry` 已处理，但批量拒绝未接）。

---

## 7. 产物

- 构建：`English-Vocabulary-Lab.html` 2,747,602 字节，SHA-256 `5d4ec302…6071a9f`
- 测试脚本：`tools/p1-admission-test.mjs`
- 测试结果：`backup/p1-admission-test-2026-11-26.json`
