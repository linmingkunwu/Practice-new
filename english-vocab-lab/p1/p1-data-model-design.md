# P1 词条完整性状态设计

日期：2026-11-26
范围：`HY新版专四词汇8000（整本导入）` · 430 页 / 4,156 条
原则：**只设计，不迁移正式数据**；字段全部可加性，旧数据不改写。

---

## 一、现有实现核查（先复用，再新增）

### 1.1 现有词条结构

`tbMakeEntry` 生成的核心字段：

| 类别 | 现有字段 |
|---|---|
| 身份与位置 | `id`、`bookId`、`pageNo`、`printedPage`、`order`、`originalOrder`、`column` |
| 原书内容 | `word`、`phonetic`、`pos`、`meaning`、`definition`、`example`、`exampleTranslation`、`mnemonic`、`derivatives` |
| 结构判定 | `nullFields`、`needsReview`、`confidence`、`modelConfidence`、`crossColumn*`、`continuesTo*`、`pageType` |
| 来源 | `provenance`、`modelConfidence`、`sourceText` |
| 校对 | `confirmed`、`reviewAction`、`reviewActionAt`、`reviewActionNote`、`fieldFixStatus`、`fieldFixSource`、`fieldFixNote` |
| 快照 | `originalFields`、`correctedFields`、`originalSnapshotAt` |
| 其他 | `notEntry`、`suspectHeadword`、`invalidMarked`、`excludedFromFormalBank`、`userVerified`、`verifiedAt`、`verifiedBy`、`masterWordId`、`ai`、`userEdited` |

### 1.2 已经存在、应当直接复用的能力

| 能力 | 现状 | 结论 |
|---|---|---|
| 人工动作 | `tbReviewActionApply`：accept / edit / reocr / link / invalid / skip | **复用**，扩两个动作即可 |
| 撤销 | 动作日志 `reviewaction:*` 存 `before`/`after`，`tbReviewActionUndo` 按快照恢复 | **复用**，需扩充快照键（见 §6.3） |
| 原始 OCR 保留 | `originalFields` 在首次修改时快照全部字段 | **复用**，不改 |
| 双轨音标 | `phoneticOriginalBook` + `phoneticIPA` + 各自 source/status | **复用**，这正是原书/AI 分离的范例 |
| AI 补充隔离 | `e.ai` 独立对象，UI 明确“不覆盖教材原文” | **复用**，扩展为按字段 |
| 词条状态 | 只有 `confirmed` 与 `reviewAction` | **不足**，需新增规范化状态 |
| 正式词库准入 | `confirmed && masterWordId && !invalidMarked && !notEntry` | **需加严**（见 §5） |

### 1.3 差距

1. **人工状态不统一**：`reviewAction`（6 值）+ `userVerified` + `invalidMarked` 三套并存，无法回答“这条到底核对到哪一步”。
2. **完整性只有一个总开关**：`fieldFixStatus` 表示“修过没有”，不表示“义项是否收全”。
3. **问题不成结构**：`needsReview` 是布尔，`fieldFixNote` 是自由文本，无法按类型统计或驱动 UI。
4. **字段级来源缺失**：只有整条 `provenance` 与 `ai`，没有“这一字段来自原书/AI/用户”的映射。
5. **UI 只有两种状态**：`已确认 / 待确认`，看不出“核对中 / 无法辨认 / 已拒绝”。

---

## 二、目标模型：四个独立维度

### A. 人工核对状态 `reviewStatus`

| 值 | 含义 | 触发方式 |
|---|---|---|
| `not_reviewed` | 尚未人工核对 | 默认 |
| `in_review` | 正在核对（编辑过但未完成） | 用户打开并保存、标记待重识别 |
| `verified` | 人工已核对完成 | **用户显式点击“核对完成”** |
| `unreadable` | 原书无法辨认 | 用户显式标记 |
| `rejected` | 确认不属于原书词条 | 用户显式标记（对应 `invalidMarked`） |

**关键约束**：打开页面、AI 检查、自动修复、批量清洗都**不能**把状态改为 `verified`。

### B. 内容完整性 `contentCompleteness`（按字段，不是一个布尔）

```js
contentCompleteness: {
  word:       { state, note, evidence, by, at },
  phonetic:   { state, note, evidence, by, at },
  pos:        { state, note, evidence, by, at },
  meaning:    { state, note, evidence, by, at },
  definition: { state, note, evidence, by, at },
  collocations:{ state, note, evidence, by, at },
  examples:   { state, note, evidence, by, at },
  continuation:{ state, note, evidence, by, at }
}
```

`state` 取值：

| 值 | 含义 |
|---|---|
| `unknown` | 尚未评估（默认） |
| `complete` | 原书要求的内容已完整收录 |
| `incomplete` | 确认缺少原书内容 |
| `not_applicable` | 原书这一项本来就没有（纯词表无例句、无英文释义等） |

**不设 `entryComplete` 布尔字段**。需要总览时由 8 个字段**派生**，避免“总开关通过、单项缺失”的掩盖。

### C. 用户正式确认 `confirmed`

保留现有语义，**不改**：

- 只能由用户在“确认词条”操作中置为 `true`；
- `accept`（接受修正）也明确保持 `confirmed=false`（现有代码已如此）；
- AI 补充、自动修复、页面浏览均不得触碰。

### D. 问题状态 `issues[]`

```js
issues: [{
  id, type, field, severity: 'blocking'|'major'|'minor',
  status: 'open'|'resolved'|'accepted'|'wontfix',
  note, evidence, createdAt, createdBy, resolvedAt
}]
```

问题类型（沿用你给的清单）：

`spelling_error`、`ipa_missing`、`ipa_mismatch`、`pos_incomplete`、`meaning_incomplete`、`definition_mismatch`、`example_incomplete`、`duplicate`、`hallucinated_entry`、`cross_page_uncertain`、`unreadable`、`other`。

`needsReview` 保留为**快速筛选布尔**（= 存在 `open` 的问题），但不作为权威数据。

---

## 三、原书 / AI / 用户三源分离

### 3.1 字段级来源

```js
fieldSources: {
  word: 'textbook',
  phonetic: 'textbook',
  pos: 'textbook',
  meaning: 'textbook',
  definition: 'ai_supplement',
  examples: 'ai_supplement'
}
```

取值：`textbook`（原书提取）、`ai_supplement`（AI 生成/补全）、`user_added`（用户录入）、`migrated`（历史修复迁移，附 `sourceNote`）。

### 3.2 AI 补充独立存放

```js
aiSupplements: {
  meaning: { value, model, at, accepted: false },
  examples: [{ en, zh, model, at }],
  collocations: [{ text, model, at }]
}
```

**硬规则**：

- `aiSupplements` 永不写入 `word/phonetic/pos/meaning/definition/example` 等原书字段；
- 用户“采纳”AI 建议时，走人工编辑动作，写入 `correctedFields` 并记录 `fieldSources[field]='user_added'`，同时保留 `aiSupplements` 原文；
- 双轨音标继续用 `phoneticOriginalBook` / `phoneticIPA`，二者互不覆盖（现有实现已验证）。

### 3.3 历史 64 条修复的归类

那 64 条是“把中文从 `definition` 搬回 `meaning`”，内容仍来自原书 OCR，不是 AI 生成：

- `fieldSources.meaning = 'textbook'`
- `sourceNote = 'repair:definition->meaning'`
- 原始值继续保存在 `originalFields`

---

## 四、完整性判断规则（不能只看空不空）

| 字段 | 判 `complete` 的条件 | 判 `not_applicable` 的条件 |
|---|---|---|
| word | 非空、无乱码、与原页词头一致 | — |
| phonetic | 原页该词头所有读音均已收录 | 原页无音标（如预习词表） |
| pos | 原页所有词性均已收录（多词性不能只取首个） | 原页无词性 |
| meaning | 原页所有义项序号均已覆盖 | 原页无中文释义 |
| definition | 原页有英文释义且已收录 | 纯词表页无英文释义 |
| collocations | 原页有搭配且已收录 | 原页无搭配 |
| examples | 原页有例句且已收录 | 纯词表页/无例句页 |
| continuation | 跨页/跨栏内容已合并或确认无 | — |

**判定主体**：

- AI 只能提出 `incomplete` 的**怀疑**（附证据：原页第几条第几项），不能置 `complete`；
- `complete` 与 `not_applicable` 需人工点击或人工确认 AI 建议；
- 缺字段但原书本来没有 → `not_applicable`，不是错误。

---

## 五、正式词库准入规则（先定规则，不执行）

一条词条进入正式词库，必须同时满足：

1. `confirmed === true`（仅用户操作可置）；
2. `masterWordId` 存在；
3. `reviewStatus === 'verified'`；
4. `reviewStatus !== 'rejected'` 且 `!invalidMarked`、`!notEntry`；
5. `contentCompleteness.word.state === 'complete'`；
6. `contentCompleteness.meaning.state === 'complete'`，或 `'accepted'`（用户明确接受不完整）；
7. `contentCompleteness.pos.state ∈ {complete}`（多词性必须收全）；
8. `contentCompleteness.phonetic.state ∈ {complete, not_applicable}`；
9. 无 `status='open'` 且 `severity='blocking'` 的问题；
10. 来源与页码可追溯（`pageNo`、`sourceFileId`、`pageType`）。

现有 `TB.studyEntries` 只做了 1/2/4 的一部分，需按上述加严（迁移阶段实施）。

---

## 六、界面设计（词条详情）

### 6.1 分区（自上而下）

1. **头部**：词头、`reviewStatus` 徽标、完整性摘要（如“释义不完整 · 词性不完整”）、页码（PDF 页 + 印刷页）。
2. **原书证据**：页面图缩略（可放大）、`ocrRaw` 折叠区、来源模型、识别时间。
3. **字段对照表**：每个字段三列——原书 OCR / AI 补充 / 人工修改；空值与 `not_applicable` 明确区分显示。
4. **完整性问题**：`issues` 列表，按严重度排序，每条可“标记已解决/接受”。
5. **修改历史**：动作日志（时间、动作、修改前、修改后、来源、备注、是否二次核对）。
6. **操作区**：确认正确 / 修改后确认 / 标记不完整 / 标记无法辨认 / 确认不属于原书 / 撤销上一步。

### 6.2 交互约束

- 任何状态变化必须由**显式点击**触发；滚动、展开、查看图片不改变状态。
- “确认词条”（`confirmed`）与“核对完成”（`verified`）是两个独立按钮，文案不得混用。
- 每次保存前展示 diff（修改前 → 修改后）。
- 所有操作写 `reviewaction:*` 日志，支持单步撤销；批量操作需整批快照。

### 6.3 必须先修的撤销缺口（测试实证）

原型测试发现：现有 `tbReviewActionApply` 的快照键列表**不包含** `reviewStatus`、`contentCompleteness`、`issues`、`fieldSources`。结果：执行编辑再撤销，字段恢复了，但新增状态残留（测试中 `reviewStatus` 仍为 `in_review`）。

**实现时必须把这四个键加入快照列表**，否则“可撤销”是假的。

---

## 七、兼容性设计

| 风险 | 处理 |
|---|---|
| 旧数据无新字段 | 全部设计为可选；读取时给默认值（`not_reviewed`、`unknown`），**不写库** |
| 旧字段语义冲突 | `reviewAction` 保留原值，仅派生 `reviewStatus`，不反向覆盖 |
| `confirmed` 被误置 | 所有新逻辑禁止写 `confirmed`；迁移脚本显式断言 0 |
| 原书内容被 AI 覆盖 | `aiSupplements` 独立对象；写入前断言原字段未变 |
| 双轨音标互相覆盖 | 继续走 `phoneticOriginalBook` / `phoneticIPA`，测试已验证互不影响 |
| 撤销不完整 | §6.3 扩充快照键 |
| 旧学习功能 | `studyEntries` 仍以 `confirmed` 为门槛，新字段不参与旧路径 |

---

## 八、结论

- 现有系统已具备 60% 以上的基础设施（动作日志、撤销、原始快照、双轨音标、AI 隔离），**不应重建**；
- 需要新增的只有四个可加性字段：`reviewStatus`、`contentCompleteness`、`issues`、`fieldSources`（外加 `aiSupplements` 扩展）；
- 最大的实现风险不是数据迁移，而是**撤销快照未覆盖新字段**，必须在写代码的第一天修掉。
