# 音标双轨制修改记录

## 数据结构

| 字段 | 含义 | 写入规则 |
|---|---|---|
| `phonetic` | 模型单页识别的原始音标值 | 永不覆盖；修正值另存 `correctedFields` / `originalFields` |
| `phoneticOriginalBook` | 教材印刷的原始标音 | **仅来自回看原书页面裁切图逐字核对**；未核对者留空；已有值只补空不覆盖 |
| `phoneticOriginalBookSource` | 原书标音来源标记 | `{by:"agent-page-image-review", crop, at}` |
| `phoneticIPA` | 规范化 IPA | 只做格式校验（至少一个 `/.../` 段、无大写拉丁字母、段外只允许词性缩写）；**不做任何转写** |
| `phoneticIPAVariants` | 多读音的全部 IPA 段 | 从字段中机械提取，不推测 |
| `phoneticIPASource` | IPA 独立来源 | `gemini-ocr` / `agent-page-verification` / `manual`；不可靠时为空 |
| `phoneticIPAMethod` | 取得方式 | `format-validated-only-no-transliteration` 或 `left-empty-unreliable` |
| `phoneticIPAStatus` | 确认状态 | 恒为 `pending`，永不自动确认 |

## 约束落实

1. 原书音标不允许被自动覆盖：`tbInitPhoneticTracks` 用 `existingBook || bookPh`，已有非空值不改写。
2. IPA 有独立来源标记：`phoneticIPASource` 与 `phoneticIPAMethod` 必填；来源为 `gemini-ocr` 时明确表示「模型输出，仅校验格式，未逐字符核对」。
3. 无法可靠转换时留空：`tbValidateIPA` 判不可靠 → `phoneticIPA=""`、`phoneticIPASource=""`。
4. 不得凭空推测发音：没有任何函数生成新的音标字符串，只复制/校验已有字符串。
5. 用户可查看两种标音：队列页右侧「音标双轨」区块同时列出原书标音、规范 IPA 与本次优先使用值。
6. 听写与原书核对优先原书标音：`tbPreferredPhonetic` 先取 `phoneticOriginalBook`，缺失才退回 IPA 并在题干标注来源标签。

## 本批落盘统计

- 词条总数：148
- 已登记原书标音（回看原图核对）：**11 条**
- 取得规范 IPA：147 条
- IPA 留空待人工补录：**1 条**

### 已登记原书标音的 11 条

| 页 | 词 | 原书标音 | 来源裁切图 | 规范 IPA |
|---|---|---|---|---|
| 7 | refrain | `/ri'frein/` | ipa-pos-crops/p007_right_refrain.png | `/rɪˈfreɪn/` |
| 9 | uncover | `/ʌn'kʌvə/` | ipa-pos-crops/p009_right_uncover.png | `/ʌnˈkʌvə(r)/` |
| 11 | license/-ence | `/ˈlaɪsəns/` | ipa-pos-crops/p011_left_license_-ence.png | `/ˈlaɪsəns/` |
| 13 | acquire | `/ə'kwaɪə/` | ipa-pos-crops/p013_left_acquire.png | `/əˈkwaɪə(r)/` |
| 13 | essential | `/i'senʃəl/` | ipa-pos-crops/p013_right_essential.png | `/ɪˈsenʃəl/` |
| 19 | reject | `/ri'dʒekt/ vt. /ri:dʒekt/ n.` | ipa-pos-crops/p019_left_reject_a.png | `/rɪˈdʒekt/` |
| 20 | moreover | `/mɔ:r'əʊvə/` | ipa-pos-crops/p020_left_moreover.png | `/mɔːrˈəʊvə(r)/` |
| 21 | associate | `/ə'səʊʃɪeɪt/ v. /ə'səʊʃɪɪt/ n. / a.` | ipa-pos-crops/p021_right_associate.png | `/əˈsəʊʃieɪt/` |
| 22 | separate | `/ˈsepərət/ a. /ˈsepəreɪt/ v.` | ipa-pos-crops/p022_right_separate.png | `/ˈsepərət/` |
| 23 | conscious | `/ˈkɒnʃəs/` | ipa-pos-crops/p023_conscious_tail.png | `/ˈkɒnʃəs/` |
| 24 | irritate | `/ˈɪriteɪt/` | ipa-pos-crops/p024_irritate_ipa_zoom.png | `/ˈɪriteɪt/` |

### IPA 留空待人工补录的词条

`awake`(p23)

> 注意：这批教材本身用旧式标音（`'` 作重音、`i` 代表 ɪ、不标词尾 `(r)`）。
> 「规范 IPA」只是把模型已输出的 IPA 做格式校验后登记，**不是把原书标音转换成 IPA**，也**没有逐字符与原书核对**。
> 除上表 11 条外，其余词条的原书标音字段为空，需要人工对照页面补录，不得由系统推测。
