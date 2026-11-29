# 基线重建说明

## 指纹（必须完全一致）

```json
{
 "entries": 148,
 "cleanBatch": 62,
 "safe": 59,
 "residual": 3,
 "edge": 8,
 "unassigned": 7,
 "confirmed": 0
}
```

实际指纹：

```json
{
 "entries": 148,
 "cleanBatch": 62,
 "safe": 59,
 "residual": 3,
 "edge": 8,
 "unassigned": 7,
 "confirmed": 0,
 "titleHasZhuansi": true
}
```

## 重建命令（顺序不可变）

```bash
BASELINE_PROFILE=E:/Git/english-vocab-lab/p-clean-final6 node tools/run-clean-pipeline.mjs
CDP_PORT=9463 node tools/proofread-phase.mjs   # 先校验指纹 0. 再跑 20 项
CDP_PORT=9463 node tools/crosspage-write-verify.mjs
```

说明：`run-clean-pipeline.mjs` 会依次执行整流重建 → 62 条清洗 → 15 项校验 → 14 项队列 UI，并写出即可使用的 IndexedDB。
`proofread-phase.mjs` 的第 0 项就是指纹校验；不一致会立即 `exit 2`，不会继续产出 PASS。

## 错误基线反例

```text
WRONG BASELINE：找不到第一批校对基线（book-not-found），拒绝给出 PASS。


```

错误基线 JSON：`test-shots/batch20/proofread-checks-sf-wrong.json`（`wrongBaseline=true`）。
