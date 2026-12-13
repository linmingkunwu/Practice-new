# 真实教材 OCR 验收报告（第二阶段）

- 验收日期：2026-11-22
- 验收对象：`D:\qqdownloads\HY新版专四词汇8000.pdf`（用户提供的正版扫描件）
- 应用版本：`English-Vocabulary-Lab.html`（2,468,085 字节，10,626 行）
- 验收原则：只用真实扫描页；不使用合成 PDF、Mock、Stub、固定文本或模拟响应替代真实识别
- 结论先行：**软件侧阻断性缺陷已修复，但整本教材数字化尚未通过验收。真实 Gemini / PaddleOCR 调用为 BLOCKED。**

## 一、真实教材文件事实

| 项目 | 实测值 |
|---|---|
| 文件大小 | 216,240,039 字节（206.2 MB） |
| 页数 | 430 页 |
| PDF 版本 / 生成器 | PDF 1.3 / iOS 17.3.1 Quartz PDFContext（2024-04-03） |
| 页面尺寸 | 约 2480–2616 × 3508–3604 px |
| 每页图像 | 1–2 张 DCTDecode JPEG 扫描图，主图约 2480×3508 |
| 字体 | Type0 / Identity-H，SimSun、MS-Gothic、Cambria、Cambria-Italic 子集 |
| ToUnicode 映射 | **全部缺失**（抽样 p2/p4/p6/p10/p50/p350/p400 均无） |
| PDF 大纲 | 0 条 |

字体缺少 ToUnicode 意味着 PDF 里的"文字层"无法还原为可读文本。实测应用内 PDF.js 3.11.174 对真实页的读取结果：

| 页 | 字符数 | 判定 | 异常字符率 | 可读英文词数 | 实际文本样本 |
|---|---|---|---|---|---|
| p2 | 774 | 不可信 | 3.5% | 13 | `项往淆验骚偶紹妁嗡穴卵.基淀乳赏間妮盐咨` |
| p4 | 1505 | 不可信 | 3.2% | 8 | `a'lA .层ཧ༜蹁闷 W b?〆〆Z!` |
| p6 | 1792 | 不可信 | 16.2% | 59 | `»Z!〜K!? »[?D?q〆?` |
| p10 | 2138 | 不可信 | 7.6% | 96 | `椰去&ZCl 〆Zmq[□mo许帮守熬赏差` |
| p50 | 2006 | 不可信 | 5.8% | 78 | `抬立翔仏咨避漂去胀པ著咨叨漂` |
| p350 | 1857 | 不可信 | 16.4% | 66 | `愿室淀༟氛贼 —o (& Cq〆 xxxxxx` |
| p400 | 1326 | 不可信 | 7.2% | 54 | `9o q②②K&?②` |

这组数据直接证伪了"上传成功/页面有字符即数字化成功"：修复前，`hasText` 只按字符数（≥45）判断，会把 429 页全部标成"文字型、置信度 0.98"，并提取出乱码词条，且永远不会进入 OCR 队列。

## 二、实际使用的页数与测试范围

| 用途 | 页码 | 数量 |
|---|---|---|
| 真实导入流程 | PDF p1–p6 | 6 页 |
| 视觉版式验收 | p1、p2、p4、p5、p6、p10、p20、p30、p50、p100、p150、p200、p250、p300、p350、p400、p429、p430 | 18 页 |
| 真实 OCR（本机引擎） | p6、p10 | 2 页 |
| 未执行 | 其余 412 页 | BLOCKED（无真实云端识别服务） |

真实结构基线（人工从扫描图读出，供后续 OCR 结果校验）：

- 封面 p1：华研外语《专四词汇 突破8000》，上海外国语大学，乱序串记·英汉双解。
- 前言/使用说明 p2–p3；完整目录 p4–p5。
- Part I 专四高频词汇：Lesson 1–10，书内页 1/14/28/42/57/72/87/102/118/133。
- Part II 专四常考词汇：Lesson 11–20，书内页 147/162/178/193/208/224/238/252/265/278。
- Part III 专四次常考词汇：Lesson 21–26，书内页 292/306/319/333/347/361。
- Part IV 专四认知词汇：Lesson 27–36，书内页 374/377/380/383/386/389/392/395/398/401。
- 附录 1 常见词根词缀表 p404；附录 2 实用英语热词 p406；单词自测表与索引 p409。
- PDF 页码与书内页码偏移约 +5（PDF p6 = 书内 p1）。
- 正文版式：真双栏，每页左右两栏独立词条卡片；词条顺序为"单词 → 音标 → 词性 → 英文释义 → 中文释义 → 例句 →【助记】/【派生】"；词条可跨栏续排（如 disrupt 从 p6 左栏续到右栏顶部）。
- 非词条页：p50、p300 等含"典型考题练习"；p350 之后为词汇表与索引。

## 三、实际调用的 OCR 服务与模型

| 通道 | 状态 | 说明 |
|---|---|---|
| Gemini 多模态视觉 | **BLOCKED** | 本机无 `GEMINI_API_KEY` / `GOOGLE_API_KEY`，应用会话存储中无用户密钥；未发送任何图片到云端 |
| 本地 PaddleOCR | **BLOCKED** | 未部署服务；8866/8868/8000/8080/5000 端口均未监听；Python 无 paddleocr/paddle 包 |
| OCR.space | **BLOCKED** | 无 Key；该服务面向印刷文字，不适合作为音标/手写主通道 |
| Windows.Media.Ocr（补充实测） | **已真实执行** | 引擎 `zh-Hans-CN`，Windows 内置模型；对 p6、p10 两张真实扫描图实际识别并输出文本。**不是用户指定的 Gemini/PaddleOCR，不代表其准确率** |

补充说明：Windows OCR 只用于验证"真实图片 → 真实模型 → 文本"链路与错误类型，不用于声称云端识别已通过。

## 四、实际识别词条数量与低置信度

| 指标 | 数值 |
|---|---|
| 真实 PDF 页数 | 430 |
| 应用内 OCR 生成词条 | **0**（6 页全部 `pending`，未配置服务） |
| 应用内低置信度词条 | 0（因为没有词条） |
| 应用内"文字型"误判页 | 修复前 429 页；修复后 0 页 |
| Windows OCR 词表词条 | 96 个位置，输出 95 条 |
| Windows OCR 正文词条 | 5 个（accomplish、frustrate、disrupt、discourage、entail） |
| 人工抽查总量 | **101 项**（96 词表 + 5 正文） |

低置信度口径：Windows OCR 不返回 confidence，应用也未把它当准确率；本报告不使用任何模型自报置信度作为准确率。

## 五、人工抽查结果

### 5.1 词表词条（96 项，全部核对）

| 指标 | 结果 |
|---|---|
| 位置总数 | 96（6 列 × 16 行） |
| 严格拼写完全正确 | **81** |
| 拼写错误 | 14 |
| 漏词 | 1（`quit`） |
| 严格准确率 | **84.4%**（81/96） |
| 词条提取率 | **99.0%**（95/96 位置有输出） |
| 乱序 | 列内顺序正确；跨列按 x 坐标分组后一致 |
| 漏词分布 | 第 2 列第 14 行 |

错误明细（真实值 → OCR 值）：

| 列/行 | 真实 | OCR | 类型 |
|---|---|---|---|
| 1/3 | disrupt | `ldisrupt` | 复选框/边框混入 |
| 2/2 | restrict | `restlict` | c → l 混淆 |
| 2/14 | quit | （缺失） | 漏词 |
| 3/4 | expel | `e` | 截断 |
| 3/8 | favo(u)rable | `favo` | 截断 |
| 3/11 | objection | `Obj` | 截断 |
| 4/9 | breakthrough | `bre` | 截断 |
| 4/14 | acquisition | `acqmsition` | ui → m 混淆 |
| 5/6 | essential | `essentiaI` | l → 大写 I |
| 5/13 | repel | `repeI` | l → 大写 I |
| 6/4 | feast | `Dfeast` | 复选框混入 |
| 6/8 | clarify | `cl` | 截断 |
| 6/9 | military | `militaw` | ry → w |
| 6/13 | arrest | `arr` | 截断 |
| 6/16 | category | `categ` | 截断 |

### 5.2 正文词条字段（5 项）

| 词条 | 单词 | 音标 | 词性 | 中文释义 |
|---|---|---|---|---|
| accomplish | 正确 | 错误 `/e'knmp11J/J` | 缺失 | 可读（完成，实现） |
| frustrate | 正确 | 错误 `/frRstre lt/` | 缺失 | 可读（使沮丧/挫败） |
| disrupt | 未单独输出（释义可读） | 缺失 | 缺失 | 可读（使中断，扰乱） |
| discourage | 正确 | 错误 `/d1s'kM1d3/` | 正确（vt. 仅 1 次） | 可读（使泄气/阻止） |
| entail | 正确 | 错误 `/rn'tell/` | 缺失 | 可读（使承担，需要） |

字段合计：单词 4/5 = 80%；音标 0/5 = 0%；词性 1/5 = 20%；中文释义 5/5 = 100% 可读；**20 个字段中 10 个正确 = 50%**。

### 5.3 页面级指标

| 指标 | 结果 |
|---|---|
| 页面识别率（是否产出文本） | 2/2 = 100% |
| 可直接用于词条提取的页面 | 0/2 = 0%（音标不可用、顺序交错、夹杂乱码） |
| 双栏错位（释义串到另一栏） | 未发现串栏 |
| 双栏阅读顺序 | **不符合**：Windows OCR 按 y 坐标全局输出，左右栏交错（左栏 accomplish → 右栏 disrupt → 右栏 discourage → 左栏 frustrate） |
| 漏词 | 词表 1 个；正文 disrupt 单词头未单独输出 |
| 乱序 | 词表列内正确；正文跨栏乱序 |

## 六、Lesson 识别情况

- 真实教材有完整目录（p4–p5）与 36 个 Lesson、3 个附录。
- 但目录页是扫描图、无可信文字层，应用无法从文字层解析目录；修复后 `lessonStatus = unassigned`，`toc` 为空。
- 应用**没有**按"每页一课"生成课程，也没有用页序虚构 Lesson 编号。
- 词条（本次为 0）不会归属任何课程；UI 在概览页显示"课程边界待分配"，并提供跳转目录结构手动指定起止页的入口。
- 目录编辑器支持填写"起始 PDF 页 / 结束 PDF 页"，满足"由用户确认课程起止页"的要求。
- 只有等真实 OCR 产出目录文字（或人工录入目录）后，才能建立 36 个 Lesson 的准确边界。

## 七、错误类型与修复记录

### 7.1 应用缺陷（已修复）

| 编号 | 问题 | 证据 | 修复 |
|---|---|---|---|
| R01 | 伪文字层被当成正文：`hasText` 仅按字符数判定 | 真实 p2–p400 全部 `hasText=true`、乱码文本 774–2138 字符 | 新增 `tbTextQuality()`：异常字符率、英文词数、拉丁/中文字符占比；`hasText` 需同时满足"有字符"与"文字可信" |
| R02 | 个别页可能漏过判定，混入乱码词条 | 全书共用同一套缺 ToUnicode 字体 | 新增整本一致性规则：≥80% 文字页不可信时，全书标 `textLayerStatus=pseudo`，回滚个别"可信"页并删除其文字层词条 |
| R03 | 无目录页时课程边界不可判定，却缺少明确状态 | 真实目录页无文字层，`toc` 为空 | 新增 `lessonStatus`：`toc` / `headings` / `unassigned`；无证据时标 `unassigned`，不生成课程 |
| R04 | 自动 Lesson 编号可能用页序虚构 | `tbDefaultToc` 用 `String(i+1)` | 改为只用标题解析出的编号；解析不到留空 |
| R05 | JSON 备份不含原始 PDF，用户容易误以为已包含 | 备份说明与实际 | 新增"完整教材归档（ZIP）"：`original/` 原始 PDF + `backup.json` + `manifest.json` + `README.txt`；界面明确区分两者 |

修复后真实导入结果（p1–p6，206.2 MB）：

```json
{"pages":6,"entries":0,"needsOcr":6,"garbled":5,
 "textLayerStatus":"pseudo","lessonStatus":"unassigned","tocSource":"none"}
```

页面状态：6/6 `hasText=false`、`ocrStatus=pending`、`entriesCount=0`；原始 PDF 216,240,039 字节成功存入 IndexedDB，删除教材后文件同步清理。

### 7.2 OCR 引擎限制（应用侧无法修复）

| 错误类型 | 示例 | 影响 |
|---|---|---|
| 复选框/边框混入 | `ldisrupt`、`Dfeast` | 单词首字符错误 |
| 字符混淆 | `restlict`、`acqmsition`、`militaw` | 拼写错误 |
| 大小写混淆 | `essentiaI`、`repeI` | 尾字母 l → I |
| 截断 | `favo`、`Obj`、`bre`、`arr`、`categ` | 单词不完整 |
| 漏词 | `quit` | 词条缺失 |
| 音标失真 | `/e'knmp11J/J`、`/d1s'kM1d3/` | 音标 0/5 可用 |
| 词性丢失 | `vt.` 多数未输出 | 词性 1/5 |
| 跨栏乱序 | 左栏→右栏→右栏→左栏 | 阅读顺序错误 |

这些是 Windows OCR 的能力边界，说明"页面有输出"不等于"词条准确"，也说明不能用它替代 Gemini/PaddleOCR 做整本数字化。

### 7.3 完整教材归档实测

| 项目 | 结果 |
|---|---|
| ZIP 结构 | 有效；`manifest.json`、`backup.json`、`README.txt`、`original/测试教材 扫描版.pdf` 均在 |
| ZIP CRC 校验 | `testzip()` 返回 None（全部通过） |
| 中文文件名 | 正常（UTF-8 flag 0x0800） |
| 原始 PDF 字节一致性 | SHA-256 与源文件一致 |
| backup.json 内容 | words、phrases、groups、mistakes、assignments、homework、sessions、textbooks（含 toc/lessonStatus）、bookpages、bookentries、bookjobs、settings |
| 206 MB 单文件 CRC 计算 | 1,911 ms |
| 界面按钮端到端下载 | **PASS**：设置页点击"完整教材归档"→ 确认 → 生成 `evlab-full-archive-2026-11-22.zip`（235,286 字节，含 143 KB PDF 样本），`testzip()` 无错误 |
| 整本 206 MB ZIP 端到端下载 | **NOT TESTED**（未实际生成并保存 206 MB 归档；结构、CRC 与小样本端到端已分别验证） |

## 八、是否可以正式用于整本教材数字化

**不可以。**

理由：

1. 用户指定的 Gemini 多模态识别与 PaddleOCR 均未真实调用（无密钥/无服务），属 BLOCKED。
2. 唯一真实执行的 Windows OCR 在词表上严格准确率 84.4%，音标 0/5、词性 1/5，正文跨栏乱序；达不到"整本词条准确"的要求。
3. 430 页中仅 6 页走完应用导入流程，2 页做过真实 OCR；其余 412 页未识别。
4. 目录与 36 个 Lesson 的真实边界尚未从 OCR 结果建立，当前为"待分配课程"。

可以确认的部分：

- 应用能正确识别"整本扫描书 + 伪文字层"，不会再把乱码当正文，也不会生成垃圾词条。
- 应用不会虚构课程结构；无法判定时进入待分配状态，并提供人工指定起止页的入口。
- 原始 206.2 MB PDF 能存入本机数据库，并能与目录、词条、校对、进度、错题、作业一起打包为完整归档。

## 九、复现与证据

| 文件 | 内容 |
|---|---|
| `test-shots/real-book/extract-meta.json` | 19 页扫描图提取记录 |
| `test-shots/real-book/quality-probe.json` | 真实页与合成页文字层指标（修复后） |
| `test-shots/real-book/import-probe.json` | 206 MB PDF 真实导入 6 页结果 |
| `test-shots/real-book/p006.ocr.txt`、`p010.ocr.txt` | Windows OCR 原始输出（含坐标） |
| `test-shots/real-book/p006-ocr-words.json` | 96 个词表位置的 OCR 单词 |
| `test-shots/real-book/archive-test.zip` | 完整归档结构与 CRC 验证样本 |
| `test-shots/real-book/p001–p430.jpg`、`contact-1/2.jpg` | 真实扫描页与联系表 |
| `tools/real-acceptance.mjs`、`real-import-test.mjs`、`archive-test.mjs`、`win-ocr.ps1`、`serve_pdf.py` | 本阶段新增测试脚本 |

复现命令：

```bash
python tools/serve_pdf.py                     # 127.0.0.1:8791 只读提供 D:/qqdownloads
chrome --headless=new --remote-debugging-port=9601 --allow-file-access-from-files about:blank
node tools/real-acceptance.mjs                # 文字层可信度
node tools/real-import-test.mjs               # 真实 6 页导入
node tools/archive-test.mjs                   # 归档 ZIP
powershell -File tools/win-ocr.ps1 -Path ...\p006.jpg -Out ...\p006.ocr.txt
```

## 十、BLOCKED / NOT TESTED 清单

| 项目 | 状态 | 原因 |
|---|---|---|
| Gemini 真实识别 | BLOCKED | 无 API Key |
| PaddleOCR 真实服务 | BLOCKED | 未部署 |
| OCR.space 真实调用 | BLOCKED | 无 Key |
| 整本 430 页 OCR | BLOCKED | 无可用识别服务 |
| 真实目录 OCR → 36 Lesson 自动建立 | BLOCKED | 目录页无可信文字层且未 OCR |
| 真实手写样本识别 | NOT TESTED | 本阶段未涉及 |
| 206 MB 整本 ZIP 实际下载 | NOT TESTED | 仅验证结构与 CRC |
| Firefox / Safari / 真机 | NOT TESTED | 环境不具备 |
| 音标准确率 | 0/5（Windows OCR） | 引擎不支持音标符号 |
| 云端成本与耗时 | 未计算 | 取决于模型与额度 |

## 最终结论

**真实教材验收未通过，但已排除最危险的假通过路径。** 系统现在会明确拒绝把 430 页扫描书的乱码文字层当作正文，也不会虚构 36 个课程的边界；在配置真实 Gemini 或 PaddleOCR 后，可从本报告的 6 页样本与 96 词基线继续验收。在真实服务跑通并完成人工校对前，不能宣称"整本华研教材已通过 OCR 准确性验收"。
