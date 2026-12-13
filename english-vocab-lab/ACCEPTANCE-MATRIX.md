# 验收矩阵（PASS / FAIL / BLOCKED + 证据）

| 项 | 内容 | 状态 | 证据 | 复跑 |
|---|---|---|---|---|
| A1 | file:// 下硅基流动直连实测（CORS 可读性） | **PASS** | `test-shots/sf/sf-cors-real.json` | `CDP_PORT=9461 node tools/sf-verify.mjs` |
| A2 | 模型列表可拉取；手填模型名；Key 可清除 | **BLOCKED** | `test-shots/sf/sf-models.json（mock 代理通过；真实列表需 Key，未验证）` | `同上` |
| A3 | 未配置 Key 时云端引擎显示未配置且不发请求 | **PASS** | `test-shots/sf/no-key.json / cloud-status.json` | `同上` |
| A4 | 401 / 超时 / 429 与降级链 | **PASS** | `test-shots/sf/fallback-sim.json` | `同上` |
| B5 | 双引擎并排、差异高亮、可分别采用 | **BLOCKED** | `test-shots/sf/compare.json（机制与采用已实测；另一侧为未配置 Paddle，真实双云结果未验证）` | `同上` |
| B6 | 预处理真实生效且原图不变 | **PASS** | `test-shots/sf/preprocess.json` | `同上` |
| B7 | 模板修改生效、可回滚、结果含版本 | **PASS** | `test-shots/sf/prompt-version.json / prompt-in-result.json` | `同上` |
| B8 | 缓存命中不重复请求；批大小生效 | **PASS** | `test-shots/sf/cache-proof.json / batch-proof.json` | `同上` |
| B9 | 预算上限停止调用 | **PASS** | `test-shots/sf/budget.json` | `同上` |
| B10 | 纯本地模式拒绝云端 | **PASS** | `test-shots/sf/local-only.json` | `同上` |
| C11 | 每条断言附证据与复跑命令 | **PASS** | `EVIDENCE-INDEX.md` | `—` |
| C12 | 名称与强度一致（5 状态 / 4 队列） | **PASS** | `test-shots/batch20/proofread-checks-sf.json` | `CDP_PORT=9440 node tools/proofread-phase.mjs` |
| C13 | 跨页合并真实写入并核对正文 | **PASS** | `test-shots/batch20/crosspage-write.json / crosspage-checks.json` | `CDP_PORT=9463 node tools/crosspage-write-verify.mjs` |
| C14 | 计数口径说明重叠 | **PASS** | `test-shots/sf/regression-sf.json（note 字段）` | `—` |
| C15 | 基线指纹 + 错误基线可被发现 | **PASS** | `test-shots/batch20/baseline-fingerprint.json / wrong-baseline.log` | `见 BASELINE-REBUILD.md` |
| D16 | 既有 4 种 OCR 模式仍在 | **PASS** | `test-shots/sf/ui-modes.json` | `CDP_PORT=9461 node tools/sf-verify.mjs` |
| D17 | 既有回归全部通过 | **PASS** | `test-shots/sf/regression-sf.json` | `node tools/run-suite.mjs ...` |

汇总：**15 PASS / 2 BLOCKED / 0 FAIL**（17 项）。

> BLOCKED 的两项都不是“没做”，而是“做了机制验证，但真实云端结果因无 Key 无法验证”。
> 任何 PASS 都不包含未真实执行的能力。
