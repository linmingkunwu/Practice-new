# 硅基流动接入 · 多引擎对比 · 验收防伪报告

日期：2026-11-23　批次：HY新版专四词汇8000 p6–p25（148 条基线）

## 一、结论先行

| 项 | 结果 |
| --- | --- |
| 硅基流动接入 | **代码已接入（OpenAI 兼容）**；真实识别 **BLOCKED（无 API Key）**，不谎称已验证 |
| file:// CORS 实测 | **真实可读**：POST 返回 HTTP 401，原文 `{"code":30014,"data":null,"message":"Token is invalid."}`，耗时 301 ms |
| 本地代理 | **可用**（零依赖单文件，Key 只在本机环境变量；mock 模式仅联调） |
| 客户端链路 | 模型列表、请求构造、重试、缓存、预算、纯本地、批量、模板版本均 **真实执行**（mock 上游） |
| 双引擎对比 | UI 并排/差异/采用 **已实测**；真实双云结果 **BLOCKED（缺 Key）** |
| 跨页合并写入 | **真实执行一次并核对正文**，随后从快照恢复 |
| 基线可复现 | 指纹 + 错误基线反例（exit=2，`wrongBaseline=true`） |
| 本阶段验收 | **15 PASS / 2 BLOCKED / 0 FAIL（共 17 项）** |
| 回归 | **306 项**（标准 223 + 本阶段 83）；口径见第七节 |

> 明确不声称：没有 Key 的情况下，硅基流动的真实识别准确率、真实模型列表、真实双云对比、真实费用，均未验证。

## 二、CORS 实测（真实请求，不是推断）

```json
{
 "at": 1795436976095,
 "base": "https://api.siliconflow.cn/v1",
 "mode": "direct",
 "keySource": "invalid-probe-key",
 "get": {
  "readable": true,
  "status": 401,
  "sample": "{\"code\":30014,\"data\":null,\"message\":\"Token is invalid.\"}"
 },
 "post": {
  "readable": true,
  "status": 401,
  "sample": "{\"code\":30014,\"data\":null,\"message\":\"Token is invalid.\"}"
 },
 "elapsedMs": 301,
 "verdict": "direct-readable",
 "conclusion": "file:// 下可直接读取响应（HTTP 401）；能否真正识别取决于 Key 与模型权限"
}
```

结论：`file:// 下可直接读取响应（HTTP 401）；能否真正识别取决于 Key 与模型权限`。这只证明 **响应可读**，不代表 Key 有效或模型有权限。

代理分支：`node tools/siliconflow-proxy.mjs`（`SILICONFLOW_API_KEY` 环境变量；`SILICONFLOW_MOCK=1` 仅联调）。
页面必须在设置里把「本地代理地址」填为 `http://127.0.0.1:8790`，UI 会显示「经本地代理」，不会假装直连。

## 三、选项清单与默认值

| 选项 | 默认值 | 默认状态 |
| --- | --- | --- |
| 端点 | `https://api.siliconflow.cn/v1` | 可改 |
| 模型 | `Qwen/Qwen2.5-VL-72B-Instruct` | 可手填 |
| 本地代理 | 空（直连） | 默认关闭 |
| 超时 / 重试 | 60000 ms / 2 次 | 生效 |
| 并发 / 批大小 | 1 / 1 | 生效（批大小已验证请求数） |
| 单价（元/百万 tokens） | 0 / 0 | 未填 → 显示「无法估算」 |
| 预算上限 | 0（不限） | 默认关闭 |
| 降级链 | 空 | 默认不降级 |
| 允许降级到云端 | false | **默认关闭，避免自动产生费用** |
| 置信度阈值 | 0.8 | 低于即标黄待确认，不自动判错 |
| 预处理 | 全部关闭（旋转 0°） | 默认关闭 |
| 缓存 | 开启 | 同图/模型/模板/参数不重复请求 |
| 纯本地模式 | false | 默认关闭 |
| 提示词模板 | 词汇书 / 手写 / 试卷三套 | 可编辑、可回滚 |

## 四、用量与费用

- mock 联调响应 `usage`：每次 120 tokens（prompt 80 / completion 40），**不是真实计费**。
- 真实硅基流动费用：**未知**。单价未填写时界面固定显示「无法估算（未填单价）」，不编造数字。
- 调用计数按 provider 按日写入 localStorage；测试证据：cache 第二次请求不增加上游计数（proxyChat=1）。

## 五、真实执行过的功能（不是按钮存在）

| 功能 | 证据 |
| --- | --- |
| 批量：2 页 batch=2 只发 1 次请求 | `batch-proof.json`：batchSize=2 / requestCount=1 / proxyChat=1 |
| 缓存：第二次命中、请求计数不变 | `cache-proof.json`：hits 0→1，proxyChat=1 |
| 预算：上限触发即停止 | `budget.json`：{"used": 480, "limit": 1, "ok": false, "remaining": 0} |
| 纯本地：拒绝并计数不变 | `local-only.json`：当前为纯本地模式，已拒绝云端调用 |
| 预处理：原图不变、发送副本改变、按栏 2 张 | `preprocess.json`：["旋转 90°", "去阴影", "二值化"] |
| 模板：版本变化/回滚/结果携带 | `prompt-version.json` v1=p1b55cc90 v2=p434d711c v3=p1b55cc90；结果版本=p607c3cb4 |
| 双引擎对比 + 采用 | `compare.json`：A=siliconflow 2 条，B 错误=`无法连接本地 OCR 服务。请确认服务已启动，并已允许来自本页面的跨域请求（CO`，adopt=2 |
| 导出剔除 Key | `export-safety.json`：{"hasSk": false, "hasAiza": false, "hasBearer": false, "settingsKeys": []} |

## 六、反例

1. **错误 Key**：真实 CORS 探测用无效 Key，返回 `{"code":30014,"data":null,"message":"Token is invalid."}`，界面显示 401 原文，不会当作成功。
2. **错误基线**：用空白 profile 跑校对脚本，`exit=2`，输出 `WRONG BASELINE：找不到第一批校对基线（book-not-found）`，并写 `wrongBaseline=true`（见 `wrong-baseline.log`）。
3. **首次回归抖动**：`env-check` 首次 3/4（无头语音引擎），单独复跑 4/4；两次都保留，不改写成通过。

## 七、回归与计数口径

| 套件 | 项数 |
| --- | --- |
| audit | 53 |
| audit2 | 18 |
| audit5 | 8 |
| tb-e2e | 37 |
| tb-ui | 20 |
| layout | 60 |
| env-check | 4 |
| offline-pdf | 1 |
| gemini-parse-test | 22 |
| sf-verify（本阶段） | 17 |
| proofread-phase（本阶段） | 20 |
| crosspage-write（本阶段） | 3 |
| clean-verify（本阶段） | 15 |
| queue-ui（本阶段） | 14 |
| tb-review-ui（本阶段） | 14 |
| **合计** | **306** |

**口径说明**：305 = 各套件测试条目之和，不是 305 个互不重叠的独立检查点；148 数量、历史零写入等主题在 clean-verify 与 proofread 中重复出现。
本阶段验收 = 17 个任务项；证据检查 = 40 条（sf 17 + proofread 20 + crosspage 3）；回归 = 306 条测试条目。三者不是同一个数字，也不互相替代。

## 八、仍未验证（逐条列出）

1. 真实硅基流动识别（无 API Key）——BLOCKED。
2. 真实 `/models` 列表（无 Key；mock 列表只证明解析与 UI）——BLOCKED。
3. 真实双云端对比（缺两把 Key）——BLOCKED；当前只验证了一侧 mock + 一侧真实失败。
4. 401/429/超时是受控 `fetch` 注入，不是真实服务故障——已验证降级逻辑，不等于真实故障复现。
5. 并发 >1 未用真实延迟验证；批大小已验证请求数。
6. 真实费用未知（未填单价、未真实调用）。
7. 真实 CORS 结论只说明响应可读，不代表鉴权通过或模型可用。
8. Gemini / OCR.space 本轮未做真实调用复测（无 Key）。

## 九、需要额外启动的步骤

```bash
# 真实代理（推荐，Key 不进浏览器）
SILICONFLOW_API_KEY=sk-xxx node tools/siliconflow-proxy.mjs
# 页面设置 → 硅基流动 → 本地代理地址填 http://127.0.0.1:8790 → CORS 实测 → 保存

# 仅联调（不访问真实服务）
SILICONFLOW_MOCK=1 node tools/siliconflow-proxy.mjs
```

## 十、证据文件与覆盖说明

- 本轮**新增**证据全部在新文件：`test-shots/sf/*`、`proofread-checks-sf.json`、`crosspage-checks.json`、`regression-sf.json`；上一阶段的 `DATA-CLEANSING-REPORT.md`、`PROOFREAD-PROGRESS.md` 未被改写。
- `clean-verify-checks.json` / `queue-ui-checks.json` / `review-ui-checks.json` 由各自脚本在回归时重写同名文件（这是脚本的既有行为）；本轮复跑数值与上一阶段一致（15 / 14 / 14），不存在两份互相矛盾的结论。
- 真实 CORS 证据来自 `file://` 页面发起的真实请求；mock 代理证据均在文件名/内容中标注 mock，不与真实结论混用。

证据：`test-shots/sf/`、`EVIDENCE-INDEX.md`、`ACCEPTANCE-MATRIX.md`、`BASELINE-REBUILD.md`。
