# P1 词条数据结构定义（v2）

适用：`bookentries` 词条记录（IndexedDB）
原则：**全部为可加性字段**；旧字段不改语义；未写入时读取默认值，不因读取而落库。

---

## 1. 完整结构

```ts
type ReviewStatus = 'not_reviewed' | 'in_review' | 'verified' | 'unreadable' | 'rejected';
type CompletenessState = 'unknown' | 'complete' | 'incomplete' | 'not_applicable';
type IssueStatus = 'open' | 'resolved' | 'accepted';
type SourceType = 'textbook' | 'ai_supplement' | 'user_added' | 'mixed';

interface Entry {
  /* ---------- 既有字段（保持不变） ---------- */
  id: string;
  bookId: string;
  pageNo: number;
  printedPage?: number | null;
  order: number;
  word: string;
  phonetic: string;
  pos: string;
  meaning: string;
  definition: string;
  example: string;
  exampleTranslation?: string;
  mnemonic?: string;
  derivatives?: string;
  provenance: string;          // gemini / siliconflow / text / manual ...
  confidence: number;
  needsReview: boolean;
  confirmed: boolean;          // 仅用户显式确认
  masterWordId: string;
  originalFields?: Record<string, string>;   // 首次修改前快照，不可变
  correctedFields?: Record<string, string>;  // 人工修订值
  userEdited?: boolean;
  fieldFixStatus?: string;
  fieldFixNote?: string;
  fieldFixSource?: string;
  invalidMarked?: boolean;
  notEntry?: boolean;
  suspectHeadword?: boolean;
  headwordVerdict?: string;
  userVerified?: boolean;
  verifiedAt?: number;
  verifiedBy?: string;
  phoneticOriginalBook?: string;
  phoneticIPA?: string;
  phoneticIPAStatus?: 'pending' | 'verified';
  ai?: Record<string, any>;

  /* ---------- v2 新增（全部可选） ---------- */
  schemaVersion?: 2;

  reviewStatus?: ReviewStatus;          // 人工核对状态（独立维度）
  review?: {
    startedAt: number;
    verifiedAt: number;
    verifiedBy: string;
    unreadableAt: number;
    rejectedAt: number;
    lastAction?: string;
    lastActionAt?: number;
    reverifyRequired?: boolean;         // 已核对字段被修改后为 true
  };

  contentCompleteness?: {
    word?: FieldCompleteness;
    phonetic?: FieldCompleteness;
    pos?: FieldCompleteness;
    meaning?: FieldCompleteness;
    definition?: FieldCompleteness;
    collocations?: FieldCompleteness;
    examples?: FieldCompleteness;
    continuation?: FieldCompleteness;
  };

  issues?: Issue[];

  sourceType?: SourceType;
  fieldSources?: Record<FieldName, 'textbook' | 'ai_supplement' | 'user_added' | 'migrated'>;

  aiSupplements?: {
    meaning?: { value: string; model: string; at: number; accepted: boolean };
    definition?: { value: string; model: string; at: number; accepted: boolean };
    examples?: Array<{ en: string; zh?: string; model: string; at: number }>;
    collocations?: Array<{ text: string; model: string; at: number }>;
  };
}

interface FieldCompleteness {
  state: CompletenessState;
  note?: string;
  evidence?: string;      // 原页第几条义项/哪一栏
  by?: string;            // user / ai-suggested / migration
  at?: number;
}

interface Issue {
  issueId: string;
  issueType:
    | 'spelling_error' | 'ipa_missing' | 'ipa_mismatch'
    | 'pos_incomplete' | 'meaning_incomplete' | 'definition_mismatch'
    | 'example_incomplete' | 'duplicate' | 'hallucinated_entry'
    | 'cross_page_uncertain' | 'unreadable' | 'other';
  field: FieldName;
  status: IssueStatus;
  severity: 'blocking' | 'major' | 'minor';
  description: string;
  evidence?: string;
  createdAt: number;
  createdBy: string;
  resolvedAt?: number;
  resolvedBy?: string;
  resolution?: string;    // 修复说明或接受理由
}
```

---

## 2. 五层内容分离（同一字段的五个视角）

| 层 | 含义 | 存放位置 | 是否可变 |
|---|---|---|---|
| L1 原书印刷 | 纸质书上的原始字符 | `phoneticOriginalBook`（音标）；其余字段暂无独立印刷层，需人工录入时进 L4 | 只增不改 |
| L2 OCR 原始 | 模型第一次识别结果 | `originalFields`（修改后才有）；未修改时 = 主字段 | 不可变 |
| L3 AI 补充 | 模型建议，不是原书 | `aiSupplements` / `ai` | 可清除，不覆盖 L1/L2/L4 |
| L4 人工修订 | 用户确认后的值 | `correctedFields` + 主字段 | 可变，写前快照 |
| L5 规范化 | IPA 标准化、格式统一 | `phoneticIPA`（状态 pending/verified） | 独立轨道 |

音标四轨并存：

```
printed  = phoneticOriginalBook
ocr      = originalFields.phonetic（无修改时 = phonetic）
ipa      = phoneticIPA（pending 直到人工确认）
manual   = correctedFields.phonetic
```

**硬规则**：L3 永不写 L1/L2/L4；L5 永不覆盖 printed/ocr；任何写 L4 之前必须保证 L2 已快照。

---

## 3. 默认值与读取语义

| 字段 | 缺省读取值 | 是否写库 |
|---|---|---|
| `reviewStatus` | 按旧字段一次性映射：invalidMarked→rejected；userVerified→verified；reviewAction 存在→in_review；否则 not_reviewed | **否**（仅迁移阶段写一次） |
| `contentCompleteness.*` | `{state:'unknown'}` | 否 |
| `issues` | `[]` | 否 |
| `fieldSources` | 按 provenance 推 `textbook` | 迁移时写一次 |
| `sourceType` | `textbook` | 迁移时写一次 |
| `aiSupplements` | `{}` | 否 |

---

## 4. 问题生命周期写入规则

| 操作 | 写入 |
|---|---|
| 新建问题 | `issueId`、`issueType`、`field`、`status='open'`、`severity`、`description`、`createdAt`、`createdBy` |
| 标记已解决 | `status='resolved'`、`resolvedAt`、`resolvedBy`、`resolution`；**不自动**把 completeness 改 `complete`（需人工另点确认） |
| 接受当前问题 | `status='accepted'`、`resolvedAt`、`resolvedBy`、`resolution='用户接受当前不完整状态'`；completeness 保持 `incomplete` |
| 重新打开 | `status='open'`，清空 `resolvedAt/resolvedBy/resolution`，追加一条变更记录 |
| 字段被再次编辑 | 该字段所有 `resolved` 问题自动回到 `open`；`reviewStatus` 回 `in_review` |

**接受 ≠ 修复**：`accepted` 只表示“允许带着这个缺口入库”，完整性仍是 `incomplete`，问题记录永久保留。

---

## 5. 撤销与审计

- 所有人工动作写 `reviewaction:*`（既有）或 `p1action:*` 日志，包含 `before/after`；
- `before` 必须覆盖：既有核心字段 + `reviewStatus`、`review`、`contentCompleteness`、`issues`、`fieldSources`、`sourceType`、`aiSupplements`；
- 撤销 = 按 `before` 恢复 + 日志标记 `undone=true`，**不删除日志**；
- 撤销不触碰 `originalFields` 与页面 `ocrRaw`；
- 涉及 `masterWordId` 的动作（确认/拒绝）撤销前先调用 `removeSource`，检查下游学习记录。

---

## 6. 版本

- 书籍级 `stateSchemaVersion = 2`；
- 词条级 `schemaVersion = 2`（迁移时写入）；
- 读取时按版本分支，旧记录无版本号按 v1 处理。
