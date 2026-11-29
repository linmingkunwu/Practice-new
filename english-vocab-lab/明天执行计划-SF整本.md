# 明天执行计划：用硅基流动跑完剩余 388 页

> 写于 2026-11-24 00:20。今天已把 430 页全部导入，OCR 因 Gemini 免费配额耗尽停在 23 页。
> 明天用硅基流动继续，命令与检查点都写在下面，照着做即可。

---

## 0. 今天结束时的真实状态

| 项 | 数值 |
|---|---|
| 教材记录 | `HY新版专四词汇8000（整本导入）` |
| 已导入页数 | **430 / 430** |
| OCR 完成 | **23 页** |
| OCR 失败（429 配额） | **19 页**（会在明天自动重跑） |
| 待识别 | **388 页** |
| 已产出词条 | **129 条**，全部 `confirmed=false` |
| 数据位置 | `E:\Git\english-vocab-lab\p-full-import`（独立 Chrome 配置） |
| 构建产物 | `English-Vocabulary-Lab.html` 2,736,398 字节，SHA-256 `eaf858b7…da4ce5b` |

今天真正修掉的问题（明天不用再碰）：

1. 分块导入会把 206MB 的 PDF 重复存 11 遍 → 已改为复用文件记录。
2. **19 页伪文字层被误判为可信、会被 OCR 静默跳过** → 新增三类乱码检测（行首反斜杠 / 逐字空格 / 生僻字比例），并把判定从“按块”改为“按整本”。
3. 每个新会话白付一次 400（模型拒绝 `thinkingConfig`）→ 已持久化记忆。

---

## 1. 开始前的 5 分钟准备

- [ ] **先轮换 Key**：之前的 Key 出现在聊天里，视为已暴露。到硅基流动控制台新建一把，旧的吊销。
- [ ] 磁盘留出至少 2 GB（430 页图像 + 206MB 原 PDF 已占用约 400MB）。
- [ ] 电源设置改成“不睡眠”，插上电源。
- [ ] 不要同时用 `打开整本教材.cmd` 打开同一个配置目录（会锁住 profile）。

---

## 2. 三步操作

### 第一步：启动代理（保持窗口开着）

双击 **`明天-1-启动代理.cmd`**。

它会先检查 `SILICONFLOW_API_KEY` 是否已设置。若没设置，先在同一个命令行窗口执行：

```bat
set SILICONFLOW_API_KEY=sk-你的新Key
```

再双击该文件。窗口里会打印 `listening on http://127.0.0.1:8790`。
**Key 只在这个进程的环境变量里，不写入任何文件。**

### 第二步：试跑 3 页（约 6 分钟）

双击 **`明天-2-试跑3页.cmd`**。

它会先请求 `/health`，确认代理活着，再跑 3 页。跑完看 `test-shots\full-import\status.json`：

- `ocr.job.success` 应为 3、`failed` 为 0；
- `ocr.ms` 除以 3 就是单页耗时（预期 100–150 秒）；
- 打开应用抽查这 3 页有没有词条、字段是否正常。

> 如果这 3 页失败，先别跑整本。把 `status.json` 里 `job.errors` 发给我。

### 第三步：跑剩余全部（预计 10–13 小时）

双击 **`明天-3-跑整本.cmd`**。

- 每 10 页一块，每块结束都会写 `status.json`；
- 可以随时关窗口，进度已存；重跑同一条命令会从剩余的页继续；
- 单块失败率超过 60% 会自动停，避免继续烧钱；
- 达到预算上限会立刻停止。

---

## 3. 预期消耗（按今天实测）

| 指标 | 单页实测（Qwen3-VL-32B） | 388 页推算 |
|---|---|---|
| 耗时 | 125.6 秒 | **约 13.5 小时** |
| tokens | 8,486 | **约 330 万** |
| 费用 | 未知 | **未知**（没填单价就不估算） |

想控制花费，在 `明天-3-跑整本.cmd` 里取消这两行的注释并填数字：

```bat
set SF_BUDGET=4000000
set SF_PRICE_IN=0
set SF_PRICE_OUT=0
```

`SF_BUDGET` 是今天的 tokens 上限，达到就停。单价按你控制台的实际价格填（元/百万 tokens）。

---

## 4. 运行中怎么判断正常

`test-shots\full-import\status.json` 每个块更新一次：

```json
{
  "ocr": { "chunk": [24, 33], "job": { "status": "done", "success": 10, "failed": 0 }, "ms": 1260000 },
  "budget": { "used": 210000, "limit": 4000000, "ok": true }
}
```

- `success` 正常增长、`failed` 偶发 1–2 页可接受（下一轮会自动重跑失败页）；
- `budget.ok` 变 `false` 就是到上限了；
- 连续两块 `failed` 过半，脚本会自己停。

---

## 5. 中断与续跑

- 关窗口 = 暂停。已识别的页是 `done`，不会被重做。
- 续跑：重新双击 `明天-3-跑整本.cmd`。
- 只重跑失败页：把 `MAX_PAGES` 改成 0 直接跑就行，因为待识别列表包含 `failed`。
- 任务记录在 IndexedDB 的 `bookjobs`，界面上也能看到“暂停/继续/重试失败页”。

---

## 6. 收工验收清单

跑完后逐项核对，别只看“跑完了”：

1. `pages` = 430，`byStatus.done` = 430（或明确知道哪几页失败）。
2. `entries` 总数与页数比例合理（正文页约 5–11 条/页）。
3. 抽查 5 页（建议 p6、p13、p20、p23、p200）对照原图：词头、音标、词性、中文释义、例句。
4. 跨页续接：检查 p6→p7、p22→p23 这类边界是否合并或进 `pending`。
5. 失败页清点：`failed` 为 0 或逐页记录原因。
6. 费用：`OcrUsage` 的 tokens 与代理 `/__stats` 的请求数是否吻合。
7. 全部词条 `confirmed=false`（我没有替你确认任何一条）。
8. 历史学习数据未被改动（words / phrases / groups 数量）。
9. 备份：导出一次“完整教材归档”，确认能导入回另一个配置。
10. 把结果写进 `FULL-IMPORT-STATUS.md`，更新真实数字。

---

## 7. 已知风险与对策

| 风险 | 表现 | 对策 |
|---|---|---|
| 上游 429 / 503 | 单页失败，`job.errors` 有原文 | 脚本会继续下一块；失败页下轮重试；连续高失败自动停 |
| 代理超时 | `上游超时（300000 ms）` | 已设 300 秒；仍超时就单页重跑 |
| 预算打满 | `已达今日预算上限` | 调 `SF_BUDGET` 或改天再跑 |
| 模型质量 | 音标/释义错 | 这是候选数据，必须人工核对；今天 45 条同页对比里 SF 拼写 100%、IPA 77.8%、词性 95.6% |
| 磁盘不足 | IndexedDB 写入失败 | 先导出归档再清理旧配置 |

---

## 8. 明天不要做的事

- 不要把 `reviewAction=accepted` 当成用户已确认。
- 不要为了让页数好看而跳过失败页。
- 不要覆盖 `originalFields` 或删除原始 OCR。
- 不要在批量任务运行时用同一个配置目录打开应用。

---

## 9. 命令速查（PowerShell / bash）

```powershell
# 代理
$env:SILICONFLOW_API_KEY='sk-...'
$env:PROXY_TIMEOUT_MS='300000'
cd E:\Git\english-vocab-lab
node tools\siliconflow-proxy.mjs
```

```powershell
# 跑批（另一个窗口）
$env:PHASE='ocr-sf'; $env:OCR_CHUNK='10'; $env:MAX_PAGES='0'
$env:SF_MODEL='Qwen/Qwen3-VL-32B-Instruct'
node tools\full-import-run.mjs
```

```bash
# Git Bash
PHASE=ocr-sf OCR_CHUNK=10 MAX_PAGES=0 SF_MODEL='Qwen/Qwen3-VL-32B-Instruct' node tools/full-import-run.mjs
```

---

## 10. 相关文件

- `FULL-IMPORT-STATUS.md`：今天的完整记录与证据
- `test-shots/full-import/probe.json`：PDF 探测（430 页 / 文字层乱码）
- `test-shots/full-import/status.json`：跑批进度（每块更新）
- `test-shots/full-import/model-probe.json`：Gemini 各模型可用性实测
- `打开整本教材.cmd`：用独立配置查看已导入数据
- `明天-1-启动代理.cmd` / `明天-2-试跑3页.cmd` / `明天-3-跑整本.cmd`
