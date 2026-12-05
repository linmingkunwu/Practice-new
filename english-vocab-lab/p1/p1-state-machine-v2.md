# P1 状态流转定义（v2）

三个状态机互相独立：**人工核对**、**内容完整性**、**问题生命周期**。
`confirmed` 不属于核对状态机，它是独立的用户动作。

---

## 1. 人工核对状态机

```mermaid
stateDiagram-v2
    [*] --> not_reviewed
    not_reviewed --> in_review: 开始核对 / 编辑保存
    in_review --> verified: 核对完成（显式）
    in_review --> unreadable: 无法辨认
    in_review --> rejected: 不属于原书
    verified --> in_review: 字段被再次修改（需重核）
    verified --> rejected: 确认误收（先解除入库）
    unreadable --> in_review: 恢复核对
    rejected --> in_review: 撤销误判
    verified --> not_reviewed: 撤销核对动作
    rejected --> not_reviewed: 撤销拒绝动作
```

文本版：

```
not_reviewed ──开始核对/编辑──▶ in_review ──核对完成──▶ verified
                                   │  │
                                   │  └──无法辨认──▶ unreadable ──恢复──▶ in_review
                                   └─────不属于原书──▶ rejected ──撤销──▶ in_review
verified ──再次修改字段──▶ in_review（reverifyRequired=true）
任意状态 ──撤销上一步──▶ 动作前状态（按 before 快照）
```

**禁止的流转**：

- 打开详情、查看大图、展开 OCR、复制文本 → **不改变任何状态**；
- AI 检查、自动修复、批量清洗 → **不能**置 `verified`；
- `verified` → `confirmed` **不存在自动边**。

---

## 2. 操作定义表

| 操作 | 前置 | reviewStatus | 字段写入 | 历史 | 撤销 |
|---|---|---|---|---|---|
| 开始核对 | 非 rejected | `in_review` | `review.startedAt` | `p1action:start` | 恢复原状态 |
| 确认正确 | `in_review` | `verified` | `review.verifiedAt/By`；不改字段 | `p1action:verify` | 回到 `in_review` |
| 修改后确认 | `in_review` | `verified` | `correctedFields` + 主字段；`fieldSources[field]=user_added`；快照 `originalFields` | `p1action:edit` + `verify`（可合并一条） | 回滚字段与状态 |
| 标记不完整 | 任意未确认 | 不变 | `contentCompleteness[field]=incomplete`；新增 `issue(open)` | `p1action:issue-add` | 删除问题、恢复完整性 |
| 无法辨认 | 任意未确认 | `unreadable` | `review.unreadableAt`；**不删任何内容** | `p1action:unreadable` | 恢复 |
| 不属于原书 | 任意；若 `confirmed` 需先解除 | `rejected`；`invalidMarked=true`；`confirmed=false`；`masterWordId=''` | 原文与 OCR 保留 | `p1action:reject` | 恢复词条与来源 |
| 核对完成 | `in_review` | `verified` | `review.verifiedAt` | `p1action:verify` | 恢复 |
| 确认词条（入库） | 通过准入 | **不变** | `confirmed=true`；`masterWordId` | `p1action:confirm` | `removeSource` 后恢复 |
| 撤销 | 有动作记录 | 恢复 before | 恢复 before 全部键 | 原日志 `undone=true`，不删除 | — |

---

## 3. 完整性状态机（按字段独立）

```
unknown ──原页核对──▶ complete
   │                    │
   │                    └──发现缺项──▶ incomplete ──接受──▶ incomplete + issue(accepted)
   └──原页无此项──▶ not_applicable
任意状态 ──字段被修改──▶ unknown（需重新判定）
```

规则：

- `not_applicable` 只能由人确认（AI 只能建议）；
- `incomplete` 由人或 AI 提出（AI 必须给证据）；
- `complete` 只能由人置；
- 修改字段后，该字段回到 `unknown`，旧问题重新打开。

---

## 4. 问题状态机

```
open ──修复并核对──▶ resolved
  │
  ├──用户接受──▶ accepted
  │
resolved ──字段再次出问题/被修改──▶ open
accepted ──撤销接受──▶ open
```

- `resolved`：问题被修掉，但 `contentCompleteness` 需人工再确认才变 `complete`；
- `accepted`：允许带着缺口入库，完整性保持 `incomplete`；
- 两者都保留原记录，不删除。

---

## 5. 正式确认（独立）

```
confirmed=false ──准入通过 + 用户显式点“确认词条”──▶ confirmed=true
confirmed=true  ──撤销确认 / 标记非原书──▶ confirmed=false（先解除主档来源）
```

准入不通过时，`确认词条` 必须返回**具体原因码**，而不是只把按钮置灰。

---

## 6. 批量操作流转

1. 选择 N 条；
2. 逐条跑准入，分三组：可确认 / 不可确认（带原因）/ 已确认跳过；
3. 展示：选中 N、可确认 X、不可确认 Y（列出前 20 条原因）；
4. 二次确认对话框（写明 X/Y 与不可确认原因）；
5. 逐条写入，每条独立 `p1action:confirm` 日志；
6. 任一条失败不回滚整批，但必须报告失败条目与原因；
7. 全批可撤销：按批次号一次恢复（逐条 before）。

---

## 7. 撤销与下游依赖

- 撤销“确认”前必须检查 `masterWordId`：
  - 若该主档还有别的来源或学习记录 → 只移除本书来源，保留主档；
  - 若无其他依赖 → 移除来源后主档可回收（由既有 `removeSource` 逻辑决定）。
- 撤销“拒绝”需恢复 `invalidMarked/confirmed/masterWordId`，并重新计算准入。
- 任何撤销都不修改 `originalFields` 与页面 `ocrRaw`。
