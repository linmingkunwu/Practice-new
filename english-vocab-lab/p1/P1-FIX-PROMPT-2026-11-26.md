# P1 修复提示词（2026-11-26 23:12 复查版）

> 直接复制给 Harness。数字为 23:12 只读快照，执行时以实际计数为准。

```text
English Vocabulary Lab：P1 导入后 P0 修复与语义重建（复查版）

一、背景：当前正式库的真实状态（2026-11-26 23:12 只读核查）

profile：p-full-import / 教材：HY新版专四词汇8000（整本导入）

| 项 | 值 |
|---|---|
| 词条 | 4,429（core 4,156 + cognitive 273） |
| pages | 430 |
| confirmed | 4,429（全部） |
| userVerified | 0 |
| reviewStatus | 全部 not_reviewed |
| 主档 words | 4,427 |
| 默认学习范围 studyEntries | 4,144（不含认知） |
| 含认知学习范围 | 4,413 |
| 统计字段 stats.entries | 4,429（与库内一致） |
| 导入批次 | bulk-mwxksmgy-aww（4,156）、bulk-mwxlnn2f-x7s（273）、bulk-mwxnop8a-a5u（257，已回滚） |
| 空批次 | bulk-mwxn47n5-hkg（total=0，可忽略） |
| p416 垃圾残留 | 0 条；孤儿主档源 0 |
| 同页重复 | 4 组，均在 p404：Catholic / hymn / derelict / monster 各 2 条 |
| 存储 | 391 MB / 10.6 GB 配额，persisted = false |
| 最近全量备份 | 2026-11-26 19:47（导入前，363 MB ZIP），之后无新备份 |
| 构建 | English-Vocabulary-Lab.html 21:29，2,750,507 字节 |

待人工确认的已知偏差（抽查 20 条发现，尚未修改）：
- p404 denomination：OCR /ˌdenəˈmeɪʃn/，原页 /dɪˌnɒmɪˈneɪʃn/
- p404 Koran：OCR /kəˈrɑːn/，原页 /kɔːrɑːn/
- p407 roller：OCR /ˈrəʊlər/，原页 /ˈrəʊlə/
- p408 whip：缺 v. 词性与「用鞭子抽；搅打成稠状」释义

二、本轮目标（只做四件事，不加学习功能、不重跑 OCR、不改写原文）

A. 恢复 confirmed 的语义：只有人工确认才能 confirmed=true。
B. 迁移现有批量导入条目：保留可学习能力，但不冒充「已确认」。
C. 去重、修统计、加导入锁，消除并发与计数问题。
D. 补齐「能核对得完」的最小 UI：批量标记已核对 + 原书无音标/词性入口。

三、硬约束

1. 不得删除或改写原始 OCR、页面图、PDF、originalFields；除明确列出的「重复标记」外不得删条目。
2. 不得自动把任何条目标成人工已核对；批量标记必须由用户显式选择并二次确认。
3. 不得在导入锁生效时写入；不得与运行中的导入共用同一 profile。
4. 所有迁移必须可回滚：记录批次号、迁移前后计数、字段哈希、操作日志。
5. 先在 profile 副本上演练，输出差异报告；未经确认不得动正式库。
6. 不得把 BLOCKED / NOT TESTED 标成 PASS；断言名称与强度必须一致。
7. 现有 285 项回归必须通过；新增测试单独计数。
8. 认知词表默认不进入学习范围（includeCognitive=false），迁移后必须保持 4,144。

四、阶段 0：只读盘点（先做，不改数据）

输出 inventory.json：
- 词条/页面数、confirmed/userVerified/reviewStatus 分布、core 与 cognitive 分布
- 各 bulk 批次：total/done/failed/undone、当前仍存活条数
- 同页同词重复组（pageNo + lower(word)），列出每组 id
- 缺字段清单：空音标、空词性、空释义（词 + 页码）
- 主档孤儿源检查（source.entryId 不在库内）、无源词数
- book.stats 与实际计数是否一致
- 当前进程/锁状态；最近备份时间戳
- 待人工确认的 4 条偏差（上面所列）

盘点完先停：给出迁移计划，等确认再进阶段 1。

五、阶段 1：语义迁移（副本演练 → 正式执行）

1. 新增字段：
   - libraryStatus: 'imported' | 'confirmed'
   - bulkImported / bulkImportBatch / importedAt
   - 保留 vocabularyLayer（core / cognitive）
2. 迁移规则：
   - confirmed=true 且 userVerified=false → confirmed=false、libraryStatus='imported'
   - 保留 masterWordId，不拆主档、不移除 learning 来源
   - reviewStatus 保持 not_reviewed
   - 不改变 vocabularyLayer
3. 学习池：
   - 可学习 = libraryStatus ∈ {imported, confirmed}
   - 默认学习范围仍排除 cognitive：迁移后 studyDefault 必须仍为 4,144
   - 含认知范围 4,413 保持不变
4. 统计口径：
   - 正式词库 = confirmed 数（迁移后应为 0）
   - 批量导入 = imported 数（core 4,156 / cognitive 273）
   - 面板必须分开显示，不得把 imported 算进正式词库
5. 准入规则不变：confirmed 仍要求 reviewStatus=verified + 四字段完整。
   迁移后批量条目「过不了准入」是正确状态，不得放宽。
6. 提供整批撤回（按批次）与单条撤回；撤回只恢复状态与主档来源，不删 OCR。
7. 迁移后重算 stats，并核对 core/cognitive、studyDefault、studyWithCognitive 四个数。

六、阶段 2：去重与统计

1. 同页同词去重：p404 四组各保留 originalOrder 最小的一条，其余标 duplicateOf=true、
   duplicateOfId=保留条 id，从学习池排除；不删除原始数据。
2. 跨页同词不去重（多来源）。
3. 输出 dedupe.json（组数、保留/标记 id）。
4. 去重后预期：可学习 core 仍 4,144；含认知 4,413 → 4,409（4 条被标重复）。
   若数字与预期不符，必须停下来报告，不得强行改数据凑数。
5. 重算 stats；导入结束必须自动 recount。

七、阶段 3：并发、持久化、幂等

1. 导入锁：
   - 写 meta.importLock = {batchId,pid,startedAt,heartbeatAt,note}
   - 每完成一页更新 heartbeatAt
   - UI 检测到锁：顶部提示「导入中，只读」，禁用确认/编辑/导入等写操作
   - 锁 10 分钟无心跳：提示可能中断，允许手动解锁并写日志
2. 打开教材入口显示锁状态与建议；批量脚本与 UI 不得同 profile。
3. 持久化：
   - 首次导入/确认前调用 navigator.storage.persist()，设置页显示结果
   - 导入完成后自动生成应用内 JSON 备份，并提醒另存 ZIP（含 PDF/页面图）
4. 幂等：
   - 按页写入改为整页替换或 pageNo+word upsert，重试不追加
   - 失败页写入批次日志，可单独重试
   - 空批次日志（total=0）清理或标记忽略

八、阶段 4：最小可用核对 UI

1. 批量标记已核对：
   - 支持按页、按筛选结果选中（音标缺失/词性缺失/例句混合等）
   - 先展示「将标记 N 条、其中 M 条会因缺字段被拦」，二次确认
   - 可整批撤销；写操作日志；不提供「全库一键核对」
2. 原书无 / 不适用：
   - 编辑弹窗为音标、词性、释义各加状态：完整 / 原书无 / 待补
   - 选「原书无」写 contentCompleteness[field].state='not_applicable'，记录 by/at/note
   - 8 条空音标、9 条空词性、2 条空释义必须能通过此入口处理
3. 队列标签动态化：去掉「59 条/3 条/52 条/20 条」硬编码，显示实时计数
4. 认知词表单独标识：列表与编辑页显示「认知词表 · 批量导入 · 未核对」

九、阶段 5：备份与恢复

1. 迁移前：复制 profile 或导出 JSON，记录 SHA-256。
2. 迁移后：生成新全量备份（JSON + ZIP），校验：
   - 430 页、词条数 = 迁移后实际数
   - 图片 430 张非空
   - confirmed=0、imported=4,429（core 4,156 / cognitive 273）
   - 抽样 10 条原始 OCR 逐字一致
3. 独立 profile 做一次恢复演练，核对计数与哈希；不碰正式库。

十、验收清单（逐项 PASS / FAIL / BLOCKED + 证据）

A. 语义
1. 迁移后 confirmed=0；imported=4,429（core 4,156 + cognitive 273）
2. studyDefault=4,144；studyWithCognitive=4,413（去重后 4,409）
3. 手动确认一条：verify → 准入通过 → confirmed=true，刷新仍在
4. 批量条目确认按钮仍被拦，界面显示「批量导入（未核对）」
5. 整批/单条撤回后 confirmed 仍 false，主档来源移除正确

B. 去重与残留
6. p404 四组：各保留 1 条、标记 4 条；全库无其他同页重复
7. p416 残留：条目 0、孤儿主档源 0（与 23:12 快照一致）
8. 空批次 bulk-mwxn47n5-hkg 不再出现在活动批次里
9. stats.entries 与库内实际一致

C. 并发与持久化
10. 导入锁生效：第二个实例只读，写操作被拒并提示
11. 心跳超时可手动解锁，操作入日志
12. persisted() 结果被记录；未获准时明确提示
13. 导入完成自动备份，且校验通过

D. UI
14. 批量标记 10 条成功，可整批撤销
15. 对 8 条空音标中的 1 条标「原书无」后，准入放行
16. 队列标签为实时计数

E. 待确认项（不得自动修改）
17. denomination / Koran / roller / whip 四条偏差在报告中列出，等你确认后才改

F. 回归
18. 285 项既有测试全过；新增测试单独计数
19. 迁移前后 OCR 字符总数、字段哈希一致

十一、报告要求

1. 盘点结果与迁移计划
2. 迁移前后计数对照（core/cognitive、confirmed/imported、study 两个口径）
3. 去重清单与处理结果
4. 锁与持久化实测记录
5. 备份与恢复演练结果
6. 每条验收对应的证据文件
7. 未完成/无法验证项逐条 BLOCKED 及原因
8. 回滚步骤（批次号、备份路径、预计耗时）

十二、不要做

- 不要重跑 OCR、不要调模型
- 不要删除词条或原始数据来「让数字好看」
- 不要把批量导入重新标成 confirmed 来「恢复可用」
- 不要在导入运行时改正式库
- 不要替用户应用那 4 条音标/释义修正
- 不要放宽准入规则
```
