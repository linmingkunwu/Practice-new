# 证据索引

每条断言 → 证据文件 → 复跑命令。

## 本阶段（硅基流动/多引擎）

| 断言 | 结果 | 证据 | 复跑 |
|---|---|---|---|
| A1. file:// 下硅基流动直连实测（无 Key，401 原文；CORS 可读性有结论） | PASS | `test-shots/sf/sf-cors-real.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| A1b. 本地代理分支可用（/health 返回 mock/真实模式与 Key 状态） | PASS | `test-shots/sf/proxy-health.json` | `curl -s http://127.0.0.1:8790/health` |
| A2. 模型列表可拉取（mock 代理）且手填模型名可保存、Key 可清除 | PASS | `test-shots/sf/sf-models.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| A3. 未配置 Key 时明确「未配置」且不发起请求（调用计数不变） | PASS | `test-shots/sf/no-key.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| A3b. 三家云端引擎在未配置时都显示「未配置」，调用计数均为 0 | PASS | `test-shots/sf/cloud-status.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| A4. 人为制造 401/429/超时并逐步记录；降级链生效，云端降级默认被拒 | PASS | `test-shots/sf/fallback-sim.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| B5. 同一页双引擎并排 + 差异逐行 + 可分别采用（一侧失败显示真实原因） | PASS | `test-shots/sf/compare.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| B6. 预处理真实改变发送副本、原图未变；按栏裁切产出左右两张 | PASS | `test-shots/sf/preprocess.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| B7. 模板修改立即生效（版本变化）且可回滚到上一版 | PASS | `test-shots/sf/prompt-version.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| B7b. 识别结果里带 promptVersion，且与当前模板版本一致 | PASS | `test-shots/sf/prompt-in-result.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| B8. 同图+同模型+同模板+同参数第二次不请求（缓存命中，代理计数只增 1） | PASS | `test-shots/sf/cache-proof.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| B8b. 批大小真实生效：2 页 batch=2 只发 1 次请求（代理计数为证） | PASS | `test-shots/sf/batch-proof.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| B9. 预算上限触发后不再调用并给出原因 | PASS | `test-shots/sf/budget.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| B10. 纯本地模式拒绝云端调用并提示，调用计数不变 | PASS | `test-shots/sf/local-only.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| D16. 既有 4 种 OCR 模式仍在（另加硅基流动），高级选项与对比入口已渲染 | PASS | `test-shots/sf/ui-modes.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| S1. 备份/导出剔除 Key 与 Authorization（用假 Key 实测） | PASS | `test-shots/sf/export-safety.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |
| 无未捕获运行时异常 | PASS | `test-shots/sf/sf-checks.json` | `CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)` |

关键文件：`test-shots/sf/ocr-settings.png`（截图）、`test-shots/sf/advanced-ui-excerpt.html`（HTML 摘录）。

## 校对/跨页（复用基线 p-clean-final6）

| 断言 | 结果 | 证据 |
|---|---|---|
| 0. 基线指纹正确（148 / 62 / 59 / 3 / 8 / 7 / confirmed 0） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 1. 148 条候选数据数量不变（不增不减） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 2. 59 条安全拆分可逐条处理（原始/拆分后/快照/pending；58 条可直接确认，awake 先判词头） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 3. 3 条拆分残留单独处理（splitResidual 保持 true、禁止确认入库） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 4. 72 条不可靠记录没有被自动污染（52 + 20 分类正确、example 未改、无清洗批次） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 5. 8 条跨页记录可正确关联（两页信息与续文齐全） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 6. 7 条未分配片段不会丢失（p21:1 + p23:6） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 7. awake 不会自动进入正式词库（可疑未判定 → 不在 studyEntries） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 8. 原书音标与规范 IPA 保持独立（11 条来源可溯，导入不覆盖已有原书标音） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 9. 历史学习数据不受影响（words/phrases/groups/mistakes 等数量与 id 完全一致） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 10a. 接受修正不会变成 confirmed（reviewAction=accepted ≠ 已确认） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 10d. 「已核对」是独立状态：userVerified=true 但 confirmed=false、不入正式词库，且可撤销 | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 10b. 用户确认后进入正式词库，刷新仍保留 | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 10c. 撤销确认后回到待确认，正式词库与全局词库同时复原，最终 confirmed=0 | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 11. 校对总览渲染 8 项待确认统计 + 恰好 5 个状态分布（逐项数量核对） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 12. 批量确认有闸门：初始未查看时按钮禁用，不能默认全部正确 | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 13. 59 条差异逐条打开后，批量确认才解禁（闸门真实生效） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 14. 页面提示未把自动拆分当作已确认 | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 15. 四个专项队列可分别进入（59 安全 / 3 残留 / 52 不可靠 / 20 复杂） | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| 无未捕获运行时异常 | PASS | `test-shots/batch20/proofread-checks-sf.json` |
| C13a. 真的执行了一次跨页「确认并合并」，目标词条正文实际写入（不是只看按钮） | PASS | `test-shots/batch20/crosspage-checks.json` |
| C13b. 写入后 pending 减少 1，且从快照恢复后与测试前完全一致 | PASS | `test-shots/batch20/crosspage-checks.json` |
| 无未捕获运行时异常 | PASS | `test-shots/batch20/crosspage-checks.json` |

截图：`test-shots/batch20/proofread-progress-ui.png`。

## 回归

`test-shots/sf/regression-sf.json`、`test-shots/sf/env-retry.log`。
