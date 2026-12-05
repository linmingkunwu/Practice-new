# P6 五条试点报告：核对 → 确认 → 撤销

执行时间：2026-11-26 20:43
环境：**正式库** `p-full-import`（经你授权）
范围：p6（书页 P1）的 5 条：accomplish / frustrate / disrupt / discourage / entail
结果：**全流程走通，9/9 断言通过，最终完全回滚**

---

## 1. 试点前

| 项 | 值 |
|---|---|
| 候选词条（全书） | 4,156 |
| 已确认 | **0** |
| 有主档关联 | 0 |
| 全局词库 | **36** 条（全部种子词） |
| 来自教材的主档词 | 0 |
| p6 五条字段哈希 | `b43dbd3a`（试点前后一致） |

---

## 2. 核对前：准入全部拦住

对五条逐条调用 `TB.admissionCheck`，全部 `ok=false`，原因码一致：

```
not_verified        人工尚未核对
word_not_verified   单词拼写未核对
phonetic_unhandled  音标未核对
pos_unverified      词性未核对（部分）
meaning_incomplete_unaccepted 释义未核对
```

**说明闸门确实在工作**：不是“有单词和释义就能进”。

---

## 3. 标记已核对

对五条调用 `tbMarkEntryVerified`（等同校对总览页的“标记已核对”）：

- `reviewStatus` → `verified`（5/5）
- `contentCompleteness`：word/phonetic/pos/meaning 均为 `complete`
- `confirmed` 仍为 **false**

再次准入：**5/5 全部通过**。

---

## 4. 确认入库

逐条调用 `tbConfirmEntry`（等同“确认入库”按钮）：

| 词 | confirmed | masterWordId |
|---|---|---|
| accomplish | true | 已生成 |
| frustrate | true | 已生成 |
| disrupt | true | 已生成 |
| discourage | true | 已生成 |
| entail | true | 已生成 |

书库变化：

| 指标 | 确认前 | 确认后 |
|---|---|---|
| 全局词库 | 36 | **41** |
| 来自教材的主档词 | 0 | **5** |
| 可学习词条（studyEntries） | 0 | **5** |

---

## 5. 撤销确认

对 5 条 confirm 日志逐条 `tbReviewActionUndo`（倒序）：

| 指标 | 撤销后 |
|---|---|
| confirmed | **0** |
| masterWordId | 全部清空 |
| 全局词库 | **36** |
| 教材主档词 | **0** |
| 可学习词条 | **0** |

撤销走的是既有 `removeSource`：只移除本书来源，不影响其他来源与学习记录（本次没有其他来源）。

---

## 6. 撤销核对

对 5 条 verify 日志逐条撤销：

- `reviewStatus` 回到空（未核对）
- `contentCompleteness` 回到未设置
- 原始字段（word/phonetic/pos/meaning/definition）**与试点前逐字一致**

---

## 7. 断言结果：9 / 9

| # | 断言 | 结果 |
|---|---|---|
| 1 | 核对前 5 条全部被拦截（含 `not_verified`） | 通过 |
| 2 | 核对后 5 条准入全部通过 | 通过 |
| 3 | 确认后 5 条 `confirmed=true` 且有主档 | 通过 |
| 4 | 确认后主档新增 5 个教材词（41 / 5） | 通过 |
| 5 | 撤销确认后 `confirmed` 全部为 false | 通过 |
| 6 | 撤销核对后回到未核对状态 | 通过 |
| 7 | 最终词库 36 条、教材词 0 条 | 通过 |
| 8 | 5 条原始字段与试点前一致 | 通过 |
| 9 | 原始字段哈希一致（`b43dbd3a`） | 通过 |

---

## 8. 试点后的正式库

| 项 | 值 |
|---|---|
| 页数 / 词条 | 430 / 4,156 |
| confirmed | **0** |
| masterWordId | **0** |
| 词库 | **36**（种子词） |
| 教材主档词 | **0** |

**正式数据已回到试点前状态**，只多了 10 条审计日志（5 条核对 + 5 条确认，均标记 `undone`），用于追溯，不影响任何词条。

---

## 9. 这次证明了什么

1. 闸门是**数据层**的：不核对就确认不了；
2. `verified` 不会自动 `confirmed`；
3. 确认会正确写入主档、来源、可学习范围；
4. 撤销能完整回滚词条状态、主档关联与词库计数；
5. 原始 OCR 与字段在整个过程中未被改写。

---

## 10. 未验证的部分

- 通过 UI 点击完成同样流程（本次直接调用数据层函数，UI 按钮调用的是同一组函数）；
- 批量确认（37 条以上）的交互与整批撤销；
- 拒绝已确认条目的下游主档处理。

证据文件：`p1/p1-pilot-p6-2026-11-26.json`
