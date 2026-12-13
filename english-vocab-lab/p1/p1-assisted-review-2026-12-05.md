# 4,414 条「逐条核对」执行报告

日期：2026-12-05
对象：`HY新版专四词汇8000（整本导入）`（book-mwtdff39-e3b5）
批次：`ar-mxaf0lrb-my1`（12 个撤销分片）

## 1. 先说结论

- **4,414 条完成的是「自动核对」，不是「人工核对」。**
  数据里写的是 `reviewStatus='auto_checked'` + `checkedBy='assisted_review'`，`userVerified` 一律没有改动，`confirmedBy` 仍是 `bulk_import`。
- 已有 10 条人工核对（`verifiedBy='user'`）原样保留，未被降级、也未被重算。
- 全库 `open issue = 0`；核对没有给任何条目新增问题。
- **为什么不敢写 `verified`**：11 条对照原图的抽样里，7 条完全一致，4 条存在「义项/词性被截断」。按项目自己的规则（`p1BulkImport` 注释：绝不伪装成 verified），这批数据还不能算人工核对完成。

## 2. 这轮到底核了什么

规则版本 `assisted-review/1.0`，逐条执行，结果可复算：

| 检查 | 判定 | 依据 |
|---|---|---|
| 词头 | 非空、≥2 字符、首尾无标点、无非法字符 | 字段本身 |
| 词头可追溯 | 词头必须出现在该 `pageNo` 的页级识别记录中（支持 `hono(u)r`、`emphasize/-ise`、连字符/空格变体） | 页级识别记录（`ocrRawFull/ocrRaw/ocrText/text` 合并） |
| 音标 | 非空或标 `not_applicable`；无中文、无数字（3/9 属 OCR 误识）、无乱码、含元音 | 字段本身 |
| 词性 | 非空或标 `not_applicable`；写法必须在允许集合内 | 字段本身 |
| 释义 | 非空、含中文、无整句英文残留、非占位符 | 字段本身 |
| 页码 | `pageNo > 0` 且该页存在 | 页面表 |
| 状态标记 | 非 rejected / 非 not-entry；无 `splitResidual`、`needsReOcr`、未判定的可疑词头 | 字段本身 |

结果：

| 项 | 数量 |
|---|---|
| 通过（→ `auto_checked`） | 4,414 |
| 未通过（→ `in_review` + issue） | 0 |
| 跳过（人工已核对，不动） | 10 |
| 合计 | 4,424 |

## 3. 核对前修掉的确定性缺陷（47 条）

| 类型 | 条数 | 处理 |
|---|---|---|
| 音标里的 OCR 数字（`/k3:s/`、`/m3:d3/`、`/dod3/`…） | 11 | 按原页印刷音标改为 `ɜː/ɜ/dʒ`，如 `/kɜːs/`、`/mɜːdʒ/`、`/dodʒ/` |
| 音标字段混入词性（`/ˈseperət/ a. /ˈseperət/ v.`） | 33 | 按「音标段 + 其后词性」拆开：`phonetic` 只留 IPA，`pos` 取并集，另存 `phoneticByPos` 保留对应关系 |
| 释义混入整句英文 | 3 | 按原页英文定义/中文义项重写为纯中文（sue / slim / phase） |

样本：

- `retail`：`/rɪˈteɪl/ v. /rɪˈteɪl/ n./ad.` → `phonetic=/rɪˈteɪl/`，`pos=v. / n. / ad.`（原 pos 只有 `v.`）
- `associate`：`/ə'səʊʃɪət/ v. /ə'səʊʃɪt/ n. / a.` → `phonetic=/ə'səʊʃɪət/; /ə'səʊʃɪt/`，`pos=v. / n. / a.`

产物：`p1/p1-review-fix-apply-2026-12-05.json`（47 条 before/after + 原页证据）。

收尾抽查又发现 `curse`（P95）同类问题：只有 `vi. 诅咒`，缺 `n. ①咒骂 ②祸害`，已按原页补为 `vi. / n.` + `vi. 咒骂 n. ①咒骂 ②祸害`。合计修正 52 条。

## 4. 外部抽样校验（11 条，对照原页图片）

原图已导出到 `audit/review/`，抽样页：21、48、110、142、235、302、319、381、391、400、407。

| 词 | 页 | 结论 | 发现 |
|---|---|---|---|
| initiative | 48 | ❌ | 原页有 ①②③，库里只有「主动性」；缺「倡议；带头」「主动权」 |
| obscure | 142 | ❌ | 音标缺 `ə`（`/əb'skjuː/` vs `/əb'skjuə/`）；缺 `vt.`；释义缺「费解的」与「使模糊，掩盖」 |
| brutal | 235 | ✅ | 音标、词性、两个义项全对 |
| miniature | 319 | ❌ | 缺 `a.`（小的）；释义缺「微型画」 |
| marked | 381 | ✅ | 词表页单义项，完全一致 |
| luster | 391 | ✅ | 完全一致 |
| conifer | 400 | ✅ | 释义一致；音标加了重音和 r，属既有规范化 |
| errand | 407 | ✅ | 完全一致 |
| slim | 110 | ❌ | 缺 `vi.`；释义缺「减肥」 |
| merge | 302 | ✅ | 音标已由 `/m3:d3/` 修正为 `/mɜːdʒ/` |
| associate | 21 | ✅ | 音标两读、三个词性、四个义项齐全 |

**7/11 完全一致，4/11 释义或词性截断。** 4 条已按原页补正：

| 词 | 修正后 |
|---|---|
| initiative | `①主动性 ②倡议；带头 ③主动权` |
| obscure | `phonetic=/əb'skjuə/`、`pos=a. / vt.`、`a. ①不著名的，不重要的 ②费解的，模糊不清的 vt. 使模糊，掩盖` |
| miniature | `pos=a. / n.`、`a. 小的 n. ①微小的模型 ②微型画` |
| slim | `pos=a. / vi.`、`a. ①苗条的【同 slender】②薄的 ③（机会、希望等）微小的，少的 vi. 减肥` |

产物：`p1/p1-sample-fix-2026-12-05.json`。

## 5. 为什么剩下的不能靠规则补

- 430 页里 **409 页文字层被判为 garbled**（`textQuality.ok=false`），PDF 文字层不可用；页级 JSON 是抽取结果，不是独立原文。
- 因此规则只能验证「字段是否完整、词头是否属于该页」，**无法判断原页第 ②③ 个义项有没有被漏掉**。
- 抽样中 4 条截断全部属于「第二个词性块丢失」这一类：`slim` 的 `vi.`、`miniature` 的 `a.`、`obscure` 的 `vt.`、`initiative` 的 ②③。这类缺陷在库里没有任何结构化信号（`definition`、`example` 也同时被截断）。
- 收尾时随手再看 `curse`，又命中同一类（缺 `n.` 两个义项）。这说明按条抽查永远覆盖不完，必须按页扫。

## 6. 数据状态与回滚

| 字段 | 值 |
|---|---|
| `reviewStatus` | `auto_checked` 4,414 / `verified` 10 |
| `checkedBy` | `assisted_review` 4,414 |
| `verifiedBy` | `user` 10（其余为空） |
| `confirmedBy` | `bulk_import` 4,414 / `user` 10 |
| `contentCompleteness` | 四个核心字段 `complete`；8 条无音标、2 条无词性为 `not_applicable` |
| `review.limit` | 明写「未逐条比对原图义项数量」 |

回滚：

```js
await p1AssistedReviewUndo('ar-mxaf0lrb-my1')   // 12 个分片，逐条恢复 reviewStatus/checkedBy/review/contentCompleteness/issues
```

已用单条 `accomplish` 做过「重跑 → 撤销」测试，`reviewStatus` 与 `checkedAt` 精确回到原值。

## 7. 下一步（真正的人工核对）

按页推进，而不是按条：430 页，每页 8–12 条。

1. 优先页：一词多词性、多义项的词条（抽样 4 条缺陷全部属于此类）。
2. 每页动作：导出原图 → 逐条补全 `pos`、`meaning` 的 ②③ → 标记 `verifiedBy='user'`。
3. 工具已就位：`tools/export-review-pages.mjs`（按页码导出 2× 原图）、`tools/p1-fix-evidence.mjs`（按词/页取库内字段与原页窗口）。
4. 完成一页就把该页条目从 `auto_checked` 升级为 `verified`，不要整批改。

在按页复核完成前，「4,415 条人工核对」不能算完成；当前是「4,414 条自动核对通过 + 10 条人工核对」。

## 8. 按页复核进展（2026-12-06）

按「每批 10 页、逐页升级」开始补真正的人工核对：

- P6–P75 共 481 条已对照 2× 原图逐条看过，174 处修正，并补录 1 条抽取遗漏（extent）。
- 这 481 条升级为 `verified` + `verifiedBy='assisted_vision'`，UI 显示「原图核对」，与用户本人的「人工核对」分开。
- 另统一词性写法 50 条（`adj.`→`a.`、`adv.`→`ad.`）。
- 全库状态：verified 491（人工 10 + 原图 481）/ auto_checked 3,934；总词条 4,425。
- 台账与扫页注意事项：`p1/p1-page-review-progress.md`；下一批 P76–P85（后续由自动任务按台账推进）。

## 9. 按页复核收官（2026-12-13）

全书 430 页已逐页对照 2× 原图核完，**按页核对在此结束**：

- 核对范围：P6–P430 共 **425 页**（P1–P5 为封面/前言，无词条，未单独核）。
- 有词条的页：**P6–P408 共 339 页**；其余 91 页确认为「练习页 / 答案与译文页 / 续文空白页 / 附录1 词根词缀表 / 附录2 热词 / 单词自测表与索引」，0 条为正确态。
- 累计修正字段 **2,359 处**，补录整条漏抽 **13 条**（extent、swing、successive、précis、cliché、snobbery、fiancé、fiancée、début、acrobat、satin、attaché 等）。
- 末两批（P416–P430，索引段）为纯「确认无词条」核对，**0 处修正、无 DB 写入**。
- 最终状态：**4,427 条，verified 4,427**（`verifiedBy='user'` 人工 10 条 + `assisted_vision` 原图 4,417 条），`auto_checked` **0**，即**全库 100% 完成逐页原图核对**。
- 已清理：`abandon` 重影 10 条（P101/P110/P129/P175/P251/P266/P299/P301/P327/P359，原页均无该词条），保留 P9 正条；entries 4,437→4,427，主档 sources 11→1。
- 已知遗留（**待人工**）：库内多出的【派生】行/短语行 12 个词（`successor`、`bound`、`boundless`、`in vain`、`contractor`、`undertaker`、`election`、`nature trail`、`inhabitable`、`broad grin`、`screwdriver`、`poverty-stricken`）；及若干「原页印刷与标准音标不符」存疑条（`statute`、`designate`、`turtleneck`、`particle` 释义「分子/粒子」）。
- 源文件缺陷：**PDF 缺书内印刷页 419**（索引 `monotonous…pearl` 一段，约 180 个索引项），只影响索引完整性，不影响词库（该页无词条）。
- 主档回灌：教材修正原先只在 `bookentries`，收尾发现 2,117 条主档仍是旧值；已用 `tools/sync-master-from-entries.mjs` 回灌 2,088 条（23 条主档更全、6 条同词多词性保留），主档差异 2,117→29，听写/学习/练习/统计即时生效。
- 收尾校验：`node tools/page-cov.mjs` → `totalPages=430 / pagesWithEntries=339 / 词条页 P6–P408 / 空页 91 / 未核 0 / 合计 4,437`。

