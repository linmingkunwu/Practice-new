# P1 迁移计划（本轮不执行）

原则：**先设计、先测试、不写正式数据**。所有字段可加性；任何阶段失败都能回到 P0 备份。

---

## 0. 阶段总览

| 阶段 | 内容 | 是否写正式数据 | 状态 |
|---|---|---|---|
| P0 | 完整备份 + 双重恢复验证 | 否 | **已完成** |
| P1-A | 代码支持新字段（只读派生） | 否 | 待实施 |
| P1-B | 正式库只读试算，产出差异报告 | 否 | 待实施 |
| P1-C | 独立测试配置全量试迁移 | 否（只写测试副本） | 已做原型验证 |
| P1-D | 正式库迁移（需你批准） | **是** | 未开始 |
| P1-E | 迁移后验收与冻结检查 | 只读 | 未开始 |

---

## 1. P1-A：代码改造（不碰数据）

### 1.1 新增字段（全部可选）

- `reviewStatus`：`not_reviewed | in_review | verified | unreadable | rejected`
- `contentCompleteness`：8 个字段各自 `{state, note, evidence, by, at}`
- `issues[]`：结构化问题
- `fieldSources`：字段级来源
- `aiSupplements`：按字段的 AI 建议（扩展现有 `ai`）
- 书籍级 `stateSchemaVersion: 2`

### 1.2 读取默认值（不落库）

```js
function p1ReviewStatus(e) {
  if (e.reviewStatus) return e.reviewStatus;
  if (e.invalidMarked || e.excludedFromFormalBank) return 'rejected';
  if (e.userVerified) return 'verified';
  if (e.reviewAction && e.reviewAction !== 'none') return 'in_review';
  return 'not_reviewed';
}
```

### 1.3 必须同时修的三个点

1. **撤销快照键扩充**：`tbReviewActionApply` 的 `keys` 加入 `reviewStatus`、`contentCompleteness`、`issues`、`fieldSources`、`aiSupplements`、`stateSchemaVersion`。不修则撤销不完整（已在测试中复现）。
2. **准入加严**：`TB.studyEntries` 增加 `reviewStatus==='verified'` 与完整性条件；`confirmed` 逻辑不动。
3. **UI 状态徽标**：`tbEntryStatus` 从两态扩展为五态；列表筛选增加 `in_review/verified/unreadable/rejected`。

### 1.4 验收（不写正式库）

- 430 页 / 4,156 条读取正常；
- 0 条 `confirmed` 变化；
- 430 页 `ocrRaw` 仍可打开；
- 任何字段不因派生逻辑被写回。

---

## 2. P1-B：正式库只读试算

对 4,156 条**只计算不写入**，输出：

- `p1-dryrun.csv`：每条的建议 `reviewStatus`、完整性初判（仅 `unknown` 与“疑似 incomplete”）、建议 `issues`；
- 统计：各状态数量、按页型/模型分布；
- 与审计异常清单（98 条）对照，确保 p209 abandon 等被标为 `hallucinated_entry`。

验收：脚本无 `DB.put('bookentries')` 调用；输出条数与库一致。

---

## 3. P1-C：测试配置全量试迁移

在 `p-restore-test`（已由备份重建）执行：

1. 为 4,156 条写入默认 `reviewStatus`（派生）与 `contentCompleteness=unknown`；
2. 将 98 条审计异常转成 `issues`；
3. 写迁移日志（`p1migration:*`），记录 before/after 与批次号。

验收断言：

| 断言 | 期望 |
|---|---|
| 页面数 | 430 |
| 词条数 | 4,156 |
| `confirmed` | 0 |
| `originalFields` | 64 |
| `ocrRaw` 非空 | 430 |
| `phonetic` 主字段 | 与迁移前逐条一致 |
| 撤销 | 单条编辑可完整回滚（含新字段） |

---

## 4. P1-D：正式库迁移（需批准）

### 4.1 前置

- P1-A/B/C 全部通过；
- 重新做一次 P0 备份（迁移前快照），并记录 ZIP 哈希；
- 迁移脚本具备 `--dry-run` 与 `--limit N`。

### 4.2 执行顺序

1. 迁移前备份（新时间戳）；
2. 只处理缺失字段的条目（`reviewStatus` 不存在才写），**幂等**；
3. 每 200 条一批，写批次日志；
4. 每批后断言：`entries` 计数不变、`confirmed` 仍为 0、抽样 `ocrRaw` 未变；
5. 全部完成后统计并输出报告。

### 4.3 禁止

- 不修改 `word/phonetic/pos/meaning/definition/example`；
- 不修改 `confirmed`；
- 不删除 `originalFields`；
- 不用 AI 结果覆盖任何原书字段；
- 不在迁移中触发 OCR 或模型调用。

---

## 5. 回滚方案

| 层级 | 手段 |
|---|---|
| 单条 | `reviewaction:*` 快照撤销（需先补全新字段键） |
| 批次 | `p1migration:*` 批次日志，按 before 批量恢复 |
| 全库 | 解压 P0 ZIP，用 `tools/restore-rebuild-test.mjs` 重建到新配置 |
| 最终 | 保留迁移前 ZIP，不覆盖 |

---

## 6. 风险清单

| 风险 | 影响 | 对策 |
|---|---|---|
| 撤销快照缺新字段（已实证） | 撤销后状态残留 | P1-A 第 1 项先修 |
| 迁移脚本误写 `confirmed` | 污染正式词库 | 脚本内断言 + 迁移后复核 0 |
| 派生状态被误当人工核对 | 虚假 `verified` | 派生只允许 `in_review`，绝不派生 `verified` |
| 完整性初判被当结论 | 误判 `complete` | AI 只允许提出 `incomplete` 怀疑 |
| 批量写中断 | 部分条目有字段、部分没有 | 幂等 + 批次日志 + 断点续跑 |
| UI 与数据不一致 | 显示错状态 | 读取统一走 `p1ReviewStatus(e)` |

---

## 7. 本轮结论

- 迁移方案已定，但**未执行任何正式数据写入**；
- 测试配置已证明字段可加、旧数据可读、双轨音标与 AI 隔离有效；
- 唯一必须先修的代码缺口是**撤销快照键**；
- 等你批准后，从 P1-A 开始。
