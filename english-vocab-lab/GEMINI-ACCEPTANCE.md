# Gemini 真实 OCR 接入与教材识别质量验收报告

- 对象：`E:/Git/english-vocab-lab` / `English-Vocabulary-Lab.html`
- 教材：`D:/qqdownloads/HY新版专四词汇8000.pdf`（430 页，206.2 MB，iOS 扫描导出，2480×3508 JPEG）
- 验收时间：2026-11-23
- 模型：`gemini-3.5-flash-lite`（Google Generative Language API v1beta）
- 结论：**小规模真实测试通过，可进入 10–20 页批次；整本 430 页尚未执行，不得宣称整本已通过**

---

## 一、结论先行

在 10 个真实扫描页上完成了真实 Gemini API 调用与逐条人工核对：

| 项目 | 结果 |
|---|---|
| 真实页面类型判定 | **10/10 正确**（含 1 页考试练习页被判为 `exam_exercise`、0 词条） |
| 真实词条 | 51 个，人工核对 **51/51（全量）** |
| 单词拼写准确率 | **100.0%（51/51）** |
| 音标准确率（严格逐字符） | **92.2%（47/51）**，其中真实识别错误仅 2 条（3.9%） |
| 词性准确率 | **100.0%（51/51）** |
| 中文释义命中率 | **100.0%（51/51）** |
| 双栏栏位准确率 | **100.0%（51/51）**；7 个双栏页阅读顺序全部正常 |
| 词条完整率（四字段齐全） | **100.0%（51/51）** |
| 漏词 / 多词 / 重复 | **0 / 0 / 0** |
| 低置信度（<0.8） | 1 个；`needsReview` 6 个 |

与上一阶段 Windows OCR 对照：词表严格拼写 84.4%、音标 0/5。Gemini 在本批 51 词上拼写 100%、真实音标错误率 3.9%，质量差异是数量级的。

---

## 二、实际调用参数（可复现）

| 项 | 值 |
|---|---|
| Endpoint | `https://generativelanguage.googleapis.com/v1beta` |
| 模型 | `gemini-3.5-flash-lite`（模型名可在设置页修改） |
| 认证 | 用户提供的 `AQ.` 前缀 53 字符 AI Studio auth key，经 `?key=` 与 `x-goog-api-key` 双通道；仅存会话内存，不写 LocalStorage/备份/HTML |
| 生成参数 | `temperature=0`、`responseMimeType=application/json`、`maxOutputTokens=16384`、`thinkingConfig.thinkingBudget=0` |
| 图像 | 原页 2480×3508 JPEG，缩放长边 2600（保 IPA 小字），`inline_data` 上传 |
| 提示词 | `TB_OCR_PROMPT`，约 3.9 KB，先判页面类型再抽词条 |
| 超时/重试 | 单次 120 秒；429/5xx 最多 4 次退避重试；400 且带 thinkingConfig 时自动去掉重试 |
| 调用方式 | 无头 Chrome 内 `Runtime.evaluate` 调应用自身的 `tbGeminiPage()`，走浏览器网络栈 |

**网络事实**：Node/curl/Python 经本机受限代理 `127.0.0.1:13244` 访问 Google API 一律 `502 Bad Gateway`；Chrome 走系统代理可直通。因此所有真实调用都经浏览器执行，`tools/gemini_real_test.py` 仅用于早期连通性取证，不用于判定可用性。

---

## 三、逐页真实结果

| PDF 页 | 书内页 | 判定类型 | 词条 | 耗时 | 总 tokens |
|---|---|---|---|---|---|
| 4 | — | toc | 0（目录 26 条） | 6.1 s | 4,314 |
| 5 | — | toc | 0（目录 18 条） | 5.6 s | 4,010 |
| 6 | 1 | vocabulary_lesson | 5 | 6.6 s | 4,681 |
| 10 | 5 | vocabulary_lesson | 5 | 132.3 s（含 1 次重试） | 4,831 |
| 20 | 15 | vocabulary_lesson | 8 | 10.5 s | 5,263 |
| 30 | 25 | vocabulary_lesson | 5 | 10.0 s | 4,496 |
| 50 | 45 | vocabulary_lesson | 9 | 11.3 s | 5,894 |
| 100 | 95 | vocabulary_lesson | 9 | 11.4 s | — |
| 150 | — | **exam_exercise** | **0** | 8.4 s | — |
| 200 | 195 | vocabulary_lesson | 10 | 9.2 s | — |

**与用户预期的差异（必须说明）**：用户指定 p50 为"考试练习页面"，实际核实 p50 是词汇正文页（书内页 45，含 conflict/confront/compete 等 9 个完整词条，页内嵌「专四真题」框）。真正被判定为考试练习页的是 **p150**，模型给出 `exam_exercise` 且 0 词条，符合要求。这里没有按用户预期去"制造"一个练习页结论。

---

## 四、10 项验收指标（分子/分母可复算）

统计脚本：`tools/gemini_score2.py`，读取人工基线 `test-shots/real-book/ground-truth-v2.json` 与真实返回 `test-shots/gemini-raw/pNNN.app-parsed.json`，输出 `test-shots/gemini-raw/score-report-v2.json`。

1. **实际使用 PDF 页数**：10 页（p4、5、6、10、20、30、50、100、150、200）。整本 430 页中其余 420 页未调用。
2. **实际调用服务与模型**：Google Gemini `gemini-3.5-flash-lite`，真实 HTTP 200 返回，共 11 次请求（含 1 次失败重试、1 次图片缺失不计）。
3. **实际识别词条数量**：51 个（另有目录条目 44 条：p4 26 条、p5 18 条）。
4. **低置信度数量**：`modelConfidence < 0.8` 共 **1** 个；`needsReview=true` 共 **6** 个。
5. **人工抽查数量**：**51/51 全量核对**（超过要求的 50 个），基线逐条记录 word/phonetic/pos/中文义项/栏位/顺序。
6. **实际核对准确率**：见上表；音标严格 92.2%，扣除 2 条排印等价后真实错误率 3.9%。
7. **错误类型及修复记录**：见第五节。
8. **Lesson 识别情况**：未导入目录时保持 `lessonStatus=unassigned`，不虚构；p6 页眉真实印有 `Lesson 1`，5 个词条归属与页眉一致（5/5）。目录页 p4/p5 已抽出 44 条 Part/Lesson/页码，但本阶段**未**用 OCR 目录自动建立 36 个 Lesson 的正式词库。
9. **是否仍存在双栏错位**：**未发现**。51 个词条栏位全对，7 个双栏页左栏全部排在右栏之前；p6 跨栏词条 `disrupt` 已合并为 1 条并保留右栏释义。
10. **是否可以正式用于整本数字化**：**小规模可以，整本尚不可宣称通过**。理由：51 词样本质量达标，但仅覆盖 10/430 页；p10 出现一次 132 秒长重试；跨页词条（真正跨 PDF 页）尚未有真实样本验证。

---

## 四之二、结构化结果入库与人工校对联动（实测）

`tools/gemini-store-test.mjs` 走完整链路：真实调用 → `tbSavePageEntries()` → IndexedDB → 读回。

结果：p6 识别 5 条，写入 5 条，读回 5 条，字段完整；`provenance=gemini`、`confirmed=false`（等待人工确认，不自动标为已校对）；跨栏 `disrupt` 以合并后形态落库（`confidence=0.7`、`needsReview=true`）。测试教材与词条在结束后自动删除，未污染用户数据。

## 五、发现并修复的真实缺陷

| 编号 | 缺陷（真实证据） | 修复 | 验证 |
|---|---|---|---|
| G01 | `gemini-3.5-flash-lite` 拒绝 `thinkingConfig`，返回 400 且错误文本只写 "invalid argument"、不含 thinking，原回退逻辑不触发 | 400 且请求仍带 thinkingConfig 时无条件去掉重试 | 同一真实图片从 400 变 200，读出 "Lesson" |
| G02 | `opts.timeoutMs` 定义了但 `AbortController` 仍用常量 120 秒，测试传 90 秒无效 | 改用 `timeoutMs`，错误消息同步 | p10 长请求按配置超时 |
| G03 | 分栏识别时跨栏词条被左右栏各输出一次，形成重复（p6 `disrupt`） | 新增 `tbMergeDuplicateEntries()`：按 word 合并字段、取信息量最大段、冲突记 `conflicts`、强制 `needsReview` | p6 从 6 条降为 5 条，`disrupt` 保留右栏释义，`duplicatesMerged=1` |
| G04 | 提示词"页首延续不建词条"与"跨栏需合并"冲突，模型直接丢弃释义 | 增加规则优先级：属于左栏词条的右栏延续必须并入，不得跳过 | p6 `disrupt` 由"只有音标"变为含 pos/中文/英文释义 |
| G05 | 真题框译文被当成词条（p10 `the low salary`） | 新增 `tbIsPlausibleHeadword()`：≥3 个小写词且无音标无词性 → 判为非词头并记入 `rejected` | 该词条消失，`rejected` 可追溯 |
| G06 | 页首延续残句被当成词条（p50 `as good as or be`） | 同上 + 提示词第 8/9 条 | p50 从 10 条降为 9 条（与真实 9 词一致） |
| G07 | 音标字段混入词性与词性、多读音（p100 `extract` 为 `/ɪkˈstrækt/ vt. /ekˈ…`） | 提示词明确：phonetic 只放音标，多读音用 `"/…/；/…/"` 并列 | 重跑为 `/ɪksˈtrækt/；/ˈekstrækt/`，且 `excerpt` 的 `3` 修正为 `ɜ` |
| G08 | 中文释义混入英文例句（p6 `frustrate`） | 提示词明确 chineseMeaning 只放中文，例句归 example | 重跑为"使沮丧"，干净 |
| G09 | 默认模型 `gemini-2.5-flash` 对新账号 404，`gemini-3.8-flash` 持续 503 高负载 | 探测 65 个模型后改为实测可用的 `gemini-3.5-flash-lite` | 单页 6–13 秒稳定返回 |
| G10 | 套件运行器把子进程硬限 300 秒，分栏双调用会被杀 | 支持 `SUITE_TIMEOUT_MS` | 长任务可跑完 |

### 剩余 2 条音标差异（未修复，如实记录）

| 页 | 词 | 教材 | 模型 | 性质 |
|---|---|---|---|---|
| p20 | moreover | `/mɔːrˈəʊvə/` | `/mɔːˈrəʊvə(r)/` | r 归属音节错、多了可选 (r) |
| p200 | certainty | `/ˈsɜːtnti/` | `/ˈsɜːtənti/` | 多一个非重读 ə |

另有 2 条严格不符但属排印等价：`eternal` 的 `i/ɪ`、`extract` 的动名词双读音并列（模型正确给出了两个读音）。

---

## 六、完整教材归档（第五节要求）

上一阶段已实现并在本阶段复核：数据管理页新增「完整教材归档（含原始 PDF）」按钮，产出 ZIP：

- `original/<教材名>.pdf` —— 原始扫描 PDF 字节级拷贝
- `backup.json` —— 目录、Lesson 结构、词条（含原书顺序/栏位/人工校对标记）、学习进度、错题、作业关联
- `manifest.json` —— 归档清单与 SHA-256
- `README.txt` —— 说明该归档与轻量 JSON 的区别

实测：ZIP `testzip()` 无错误、中文文件名正常、原始 PDF 字节与源文件 SHA-256 一致、界面点击实际下载成功；206 MB 单文件 CRC 计算 1.9 秒。**206 MB 整本 ZIP 的实际下载与保存未执行**（NOT TESTED）。

轻量 JSON 备份的文案已明确写「JSON 备份不含原始扫描 PDF」，避免误以为 JSON 已包含教材原件。

---

## 七、成本与规模（第七节要求）

- 本批 10 页真实用量：prompt 31,830 + output 16,133 = **47,963 tokens**，平均约 4,800 tokens/页。
- 按此比例，430 页约 **2.06M tokens**（输入约 1.37M、输出约 0.69M）。
- 单价未在本报告给出：账号计费档位与 `gemini-3.5-flash-lite` 现行价格需以 Google 官方账单为准，本次未获取，**不编造价格**。按 token 量可直接乘官方单价估算。
- 耗时：稳定单页 6–13 秒（不含重试）；本批 221 秒含一次 132 秒长重试。整本顺序执行约 1–1.5 小时（不含人工校对）。

---

## 八、BLOCKED / NOT TESTED

| 项 | 状态 | 原因 |
|---|---|---|
| 整本 430 页 OCR | NOT TESTED | 本阶段目标是先证明单页质量，未批量执行 |
| 真实跨 PDF 页词条（上页末→下页首） | NOT TESTED | 本批 10 页未出现真正跨页的词条，只有跨栏样本 |
| PaddleOCR 真实服务 | BLOCKED | 本机无部署，本阶段聚焦 Gemini |
| OCR.space | NOT TESTED | 用户要求优先 Gemini，未调用 |
| 206 MB 整本 ZIP 实际下载 | NOT TESTED | 仅验证结构与 CRC |
| 自动建立 36 个 Lesson 正式词库 | NOT TESTED | 目录已抽出 44 条，但逐课人工确认未做 |
| p60 等其他页 | BLOCKED | 未从 PDF 提取该页图像 |
| 真实手写作业 OCR | NOT TESTED | 与教材识别无关，本阶段未涉及 |
| Firefox / Safari / 真机 | NOT TESTED | 无对应环境 |

---

## 九、复核方式

```bash
cd E:/Git/english-vocab-lab
bash build.sh                       # 重建单文件，产物与源码同步
python tools/gemini_score2.py       # 重算 10 项指标（读基线 + 真实返回）
node tools/run-suite.mjs gemini-parse-test   # 解析器 16 项单测
```

真实调用（需用户自备有效 Key）：

```bash
MODEL=gemini-3.5-flash-lite PAGES=6 FORCE=1 TIMEOUT=120000 \
  node tools/run-suite.mjs gemini-browser-run
```

证据文件：

- `test-shots/real-book/ground-truth-v2.json` —— 51 词人工基线
- `test-shots/gemini-raw/pNNN.response.json` —— 原始模型返回
- `test-shots/gemini-raw/pNNN.app-parsed.json` —— 应用解析结果
- `test-shots/gemini-raw/pNNN.meta.json` —— 状态/耗时/usage/重试次数
- `test-shots/gemini-raw/score-report-v2.json` —— 指标与逐条明细
- `test-shots/gemini-raw/probe.json` —— 65 个模型的真实可用性探测

---

## 十、下一步（仅在质量达标后）

1. 选 10–20 页连续批次，验证跨页词条与连续 Lesson 边界。
2. 对目录页 OCR 结果做人工确认，建立 36 个 Lesson 的真实起止页。
3. 增加暂停/续传/失败重试的可视化进度（现有 job 机制已具备，需 UI 验证）。
4. 逐课人工确认后再入库，最后才允许整本批处理。

**在整本 430 页完成识别与逐课人工确认之前，不得宣称整本华研教材已通过 OCR 准确性验收。**
