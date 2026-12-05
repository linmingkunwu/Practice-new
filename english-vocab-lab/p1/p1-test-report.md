# P1 兼容性与迁移安全测试报告

测试时间：2026-11-26
测试环境：独立配置 `p-restore-test`（由 P0 备份重建的“恢复验证”书）
正式环境 `p-full-import`：**全程未写入**
测试脚本：`tools/p1-model-test.mjs`、`tools/p1-integrity-check.mjs`

---

## 1. 测试基线

| 项 | 值 |
|---|---|
| 页面 | 430 |
| 词条 | 4,156 |
| `confirmed` | 0 |
| 64 条 `originalFields` | 64 |
| 430 页原始 OCR | 430/430 非空 |

---

## 2. 八项兼容性检查

| # | 检查项 | 结果 | 证据 |
|---|---|---|---|
| 1 | 旧数据能否正常读取 | **通过** | 430 页 / 4,156 条正常加载；`studyEntries` 可调用；`words` 36 条 |
| 2 | 旧字段是否保留 | **通过** | 4,156 条逐字段比对，`word/phonetic/pos/meaning/definition/example` **0 处差异** |
| 3 | 0 条 `confirmed` 是否保持不变 | **通过** | 迁移/原型写入后仍为 0 |
| 4 | 原始 OCR 是否仍可追溯 | **通过** | 430/430 非空；与备份逐页比对 **0 处不一致** |
| 5 | 原书音标是否不会被 IPA 覆盖 | **通过** | 写入 `phoneticIPA` 后，主字段 `phonetic` 不变；`phoneticOriginalBook` 与 `phoneticIPA` 同时保留 |
| 6 | AI 补充是否不会覆盖原书内容 | **通过** | 写入 `ai.meaning` 后，主字段 `meaning` 不变 |
| 7 | 修改和撤销是否完整 | **部分通过（有缺口）** | 字段可回滚；但新增状态字段未进快照，撤销后残留 |
| 8 | 旧版学习功能是否不受影响 | **通过** | `confirmed=0` → `studyEntries=0`，正式词库仍为空；统计正常 |

---

## 3. 原型字段测试（单条，p6 accomplish）

| 测试 | 结果 |
|---|---|
| 追加 `reviewStatus/contentCompleteness/issues/fieldSources` | 旧字段全部不变；计数仍 430/4,156 |
| `confirmed` | 仍为 `false` |
| AI 补充隔离 | 原 `meaning` 不变，AI 建议独立存放 |
| 双轨音标 | 主 `phonetic` 不变；原书标音有来源标记；IPA 状态 `pending` |
| 撤销 | `meaning` 恢复；**`reviewStatus`、`contentCompleteness`、`issues` 未回滚** |
| 测试条目复位 | 已按备份原值还原 |

---

## 4. 撤销缺口（必须修）

`tbReviewActionApply` 的 `before` 快照键列表不包含：

- `reviewStatus`
- `contentCompleteness`
- `issues`
- `fieldSources`
- `aiSupplements`

实测：执行 `edit` 后撤销，`meaning` 恢复，但 `reviewStatus` 仍为 `in_review`，`contentCompleteness`、`issues` 也保留。

**影响**：如果不修，用户撤销一次编辑后，界面仍会显示“核对中/不完整”，与真实数据不一致——属于“假撤销”。

**修复**：把这 5 个键加入 `keys` 数组即可（设计文档 §6.3）。修复后需重跑本测试的第 7 项。

---

## 5. 全量对照结果

| 项目 | 结果 |
|---|---|
| 逐条比对 | 4,156 / 4,156 |
| 六字段差异 | **0** |
| 原始 OCR 差异 | **0**（430 页） |
| `confirmed` | 0 |
| `originalFields` | 64 |
| 样本音标 | accomplish `/əˈkʌmplɪʃ/`、slash `/slæʃ/`、yawn `/jɔːn/` 均与备份一致 |

---

## 6. 结论

1. **数据模型可加性成立**：新增字段不会破坏旧数据，也不会改变旧字段。
2. **三源分离成立**：原书音标 / 规范 IPA、原书字段 / AI 补充均互不覆盖。
3. **正式库未受影响**：本轮所有写入都发生在 `p-restore-test`。
4. **一个必须先修的代码缺口**：撤销快照键。
5. **可以进入 P1-A 代码改造**，但迁移正式数据仍需你批准。

---

## 7. 未覆盖的部分

- UI 五态徽标与筛选尚未实现（本轮只做数据模型与兼容性）。
- 内容完整性的人工判定未做（`complete` 只能由人确认，AI 不代劳）。
- 批量迁移的幂等与断点续跑只做了设计，未在 4,156 条上实跑。
