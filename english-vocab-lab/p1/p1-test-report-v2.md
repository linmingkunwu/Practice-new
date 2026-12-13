# P1 第二轮自动化测试报告

测试时间：2026-11-26 20:15
环境：独立 Chrome 配置 `p-restore-test`（由 P0 备份重建）
正式配置 `p-full-import`：**未写入**
脚本：`tools/p1-design-tests.mjs`
原始结果：`backup/p1-design-tests-2026-11-26.json`

---

## 1. 测试范围

11 个场景、17 条断言，覆盖你列出的全部要求：

1. 打开详情不改状态
2. 人工核对与正式确认独立
3. 修改已核对字段后重新核对
4. 原书无英文释义 → `not_applicable`
5. 多义项漏识 → `incomplete` 阻断
6. 接受不完整 ≠ 完整
7. AI 补充不覆盖原书
8. 拒绝词条不删原文与 OCR
9. 撤销后历史完整、新字段回滚
10. 批量确认不越过准入
11. 测试前后 4,156 条不变

---

## 2. 结果：17 / 17 通过

| 用例 | 结果 | 关键证据 |
|---|---|---|
| T1 打开详情不改状态 | 通过 | 条目 JSON 前后完全一致 |
| T2a `verified` 不自动 `confirmed` | 通过 | `reviewStatus=verified`，`confirmed=false` |
| T2b 显式确认才置 `confirmed` | 通过 | 仅 confirm 动作后为 true |
| T2c 撤销确认 | 通过 | 恢复 `confirmed=false` |
| T3 修改已核对字段 | 通过 | 回到 `in_review`，`verifiedAt=0` |
| T4 原书无英文释义 | 通过 | `definition=not_applicable` 后准入 `reasons=[]` |
| T5 多义项漏识 | 通过 | 返回 `meaning_incomplete_unaccepted` |
| T6a 接受不完整放行 | 通过 | `reasons=[]` |
| T6b 接受不改变完整性 | 通过 | 仍为 `incomplete` |
| T6c 问题记录保留 | 通过 | `issues[0].status='accepted'` |
| T7 AI 不覆盖原书 | 通过 | 原 `meaning` 不变，AI 独立存放 |
| T8 拒绝不删原文/OCR | 通过 | 词条仍在，`ocrRaw` 长度不变 |
| T9a 撤销恢复字段与状态 | 通过 | 字段回滚，`reviewStatus=verified` |
| T9b 撤销保留审计 | 通过 | 日志 `undone=true`，before/after 均存在 |
| T9c 原始 OCR 快照未动 | 通过 | `originalFields` 状态一致 |
| T10 批量确认 | 通过 | 3 条中仅 1 条可确认，另 2 条带原因 |
| T11 数据不变 | 通过 | 见 §4 |

---

## 3. 批量确认实测明细（T10）

| 词条 | 准入原因 |
|---|---|
| accomplish | `[]`（可确认） |
| tune | `meaning_incomplete_unaccepted` |
| abandon | `rejected_entry`、`not_verified`、`word_not_verified`、`phonetic_unhandled`、`pos_unverified`、`meaning_incomplete_unaccepted` |

结果：`可确认 1 / 不可确认 2`，符合预期。

---

## 4. 数据一致性（测试前后）

| 指标 | 测试前 | 测试后 |
|---|---|---|
| 页面数 | 430 | 430 |
| 词条数 | 4,156 | 4,156 |
| `confirmed` | 0 | 0 |
| 核心字段哈希 | `cdc08132` | `cdc08132` |
| OCR 总字符数 | 3,751,481 | 3,751,481 |

每条测试结束后都按备份 JSON 复位，哈希与字符数完全一致。

---

## 5. 与原始备份的全量对照（另一脚本）

`tools/p1-integrity-check.mjs`：

- 4,156 条逐条比对 `word/phonetic/pos/meaning/definition/example` → **0 处差异**；
- 430 页 `ocrRaw` 逐页比对 → **0 处不一致**；
- `confirmed=0`、`originalFields=64` 保持不变。

---

## 6. 必须带进实现的两个结论

1. **撤销快照必须包含新字段**（`reviewStatus/review/contentCompleteness/issues/fieldSources/sourceType/aiSupplements`）。本轮原型已按此实现并通过 T9；正式代码尚未修改。
2. **准入必须是数据层函数**：测试中的 `admission()` 为独立函数，批量确认与单个确认都调用它，不依赖 UI 置灰。

---

## 7. 测试环境说明

- 测试书为 P0 备份重建的副本，非正式库；
- 测试写入仅限该副本，且已复位；
- 未调用任何 OCR / AI 接口；
- 测试中 `confirmed=true` 仅用于验证撤销，主档使用占位 `test-master`，不产生真实词库记录。

---

## 8. 尚未验证

- 正式库上的迁移（需批准）；
- UI 五态徽标、批量对话框、问题面板的实际渲染（本轮只做数据层与规则）；
- 4,156 条全量迁移的耗时与中断恢复（方案已写，未实跑）。
