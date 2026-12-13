# 正式入库准入规则（v2）

实现要求：**独立的数据层函数** `p1AdmissionCheck(entry, book)`，返回 `{ ok, reasons[] }`。
前端按钮置灰只是展示，**不得作为唯一闸门**；真正的确认动作必须再次调用该函数。

---

## 1. 规则清单

| # | 规则 | 代码 | 判定依据 |
|---|---|---|---|
| 1 | 词条未被拒绝 | `rejected_entry` | `reviewStatus==='rejected'` 或 `invalidMarked` |
| 2 | 人工状态为已核对 | `not_verified` | `reviewStatus==='verified'` |
| 3 | 页码与来源可追溯 | `no_traceable_page` | `pageNo>0` 且页面有 `sourceFileId` |
| 4 | 单词拼写已核对 | `word_not_verified` | `contentCompleteness.word.state==='complete'` |
| 5 | 原书音标已处理 | `phonetic_unhandled` | `state ∈ {complete, not_applicable}` |
| 6 | 原书词性已核对 | `pos_unverified` | `state ∈ {complete, not_applicable}` |
| 7 | 原书释义已核对或缺口被接受 | `meaning_incomplete_unaccepted` | `complete`，或 `incomplete` 且存在同字段 `accepted` 问题 |
| 8 | 无未解决的阻断问题 | `blocking_issue_open` | 不存在 `status='open' && severity='blocking'` |
| 9 | 用户显式确认 | `not_confirmed` | 仅用于确认后的复核，不作为确认前阻断 |
| 10 | 未重复入库 | `already_confirmed` | `confirmed===true` 时批量跳过 |

**不检查项**：

- 不要求存在 AI 补充（没有 AI 补充不构成不完整）；
- 不要求英文释义/例句非空（原书没有则为 `not_applicable`）；
- 不要求音标是标准 IPA（原书标音即可，规范 IPA 可后补）。

---

## 2. 返回示例

```json
{
  "ok": false,
  "reasons": [
    { "code": "not_verified", "field": "reviewStatus", "message": "人工尚未核对完成" },
    { "code": "meaning_incomplete_unaccepted", "field": "meaning", "message": "释义不完整且未被接受" }
  ]
}
```

批量确认必须展示：`选中 N / 可确认 X / 不可确认 Y`，并可展开每条原因。

---

## 3. `verified` 与 `confirmed` 的关系

- `verified` 只表示“人已经核对过”；
- `confirmed` 只表示“用户明确同意入库”；
- 代码中**不得存在** `reviewStatus==='verified' → confirmed=true` 的赋值；
- 批量确认只对准入通过的条目生效，且需要二次确认对话框。

---

## 4. 测试用例（与自动化测试编号对应）

| 用例 | 场景 | 期望 |
|---|---|---|
| T2a | 条目 verified，字段完整 | `confirmed` 仍为 false；准入 `ok` |
| T2b | 显式确认 | `confirmed=true`，`masterWordId` 写入 |
| T2c | 撤销确认 | `confirmed=false`，主档来源移除 |
| T4 | 原书无英文释义 | `definition=not_applicable` 时准入通过 |
| T5 | 多义项漏识、问题 open | 返回 `meaning_incomplete_unaccepted` |
| T6 | 接受不完整 | 准入通过，但 `meaning` 仍为 `incomplete`，问题保留 `accepted` |
| T10 | 三条批量（合格/缺义项/已拒绝） | 仅 1 条可确认，另 2 条带原因 |

---

## 5. 实现位置

| 层 | 位置 | 说明 |
|---|---|---|
| 数据层 | `p1AdmissionCheck`（新函数，放 textbook-engine） | 唯一权威判定 |
| 动作层 | `p1ConfirmEntry` | 先调准入，再写 `confirmed/masterWordId`，写 `p1action:confirm` |
| 批量层 | `p1BatchConfirm` | 逐条准入、分组、二次确认、逐条日志 |
| UI | 按钮状态 + 原因列表 | 只做展示，不代替数据层 |

---

## 6. 边界

- 准入失败不得修改任何字段；
- 准入只读，不得触发 OCR/AI 调用；
- 拒绝条目不得因“字段齐全”而被放行；
- 已确认条目再次确认应返回 `already_confirmed` 并跳过，不重复写主档。
