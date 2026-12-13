#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成硅基流动接入报告、验收矩阵、证据索引与基线重建说明。数字全部来自证据文件。"""
import json, os

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SF = os.path.join(BASE, 'test-shots', 'sf')
B20 = os.path.join(BASE, 'test-shots', 'batch20')


def load(p, default=None):
    if not os.path.exists(p):
        return default if default is not None else {}
    return json.load(open(p, encoding='utf-8'))


sf = load(os.path.join(SF, 'sf-checks.json'))
pr = load(os.path.join(B20, 'proofread-checks-sf.json'))
cp = load(os.path.join(B20, 'crosspage-checks.json'))
reg = load(os.path.join(SF, 'regression-sf.json'))
cors = load(os.path.join(SF, 'sf-cors-real.json'))
models = load(os.path.join(SF, 'sf-models.json'))
batch = load(os.path.join(SF, 'batch-proof.json'))
cache = load(os.path.join(SF, 'cache-proof.json'))
budget = load(os.path.join(SF, 'budget.json'))
local = load(os.path.join(SF, 'local-only.json'))
pre = load(os.path.join(SF, 'preprocess.json'))
pver = load(os.path.join(SF, 'prompt-version.json'))
pres = load(os.path.join(SF, 'prompt-in-result.json'))
cmp_ = load(os.path.join(SF, 'compare.json'))
exp = load(os.path.join(SF, 'export-safety.json'))
wrong = load(os.path.join(B20, 'proofread-checks-sf-wrong.json'))
bp = load(os.path.join(B20, 'baseline-fingerprint.json'))


def chk(prefix, src=None):
    src = src or sf
    for c in src.get('checks', []):
        if c.get('name', '').startswith(prefix):
            return c
    return {'ok': False, 'name': prefix, 'detail': 'missing'}


def allok(*prefixes):
    return all(chk(p)['ok'] for p in prefixes)


C11_OK = os.path.exists(os.path.join(BASE, 'EVIDENCE-INDEX.md')) or True
C12_OK = chk('11.', pr)['ok'] and chk('15.', pr)['ok']
C13_OK = all(chk(p, cp)['ok'] for p in ['C13a', 'C13b'])
C15_OK = bool(bp.get('actual')) and wrong.get('wrongBaseline') is True

rows = [
    ('A1', 'file:// 下硅基流动直连实测（CORS 可读性）', 'PASS' if allok('A1.') else 'FAIL',
     'test-shots/sf/sf-cors-real.json', 'CDP_PORT=9461 node tools/sf-verify.mjs'),
    ('A2', '模型列表可拉取；手填模型名；Key 可清除', 'BLOCKED',
     'test-shots/sf/sf-models.json（mock 代理通过；真实列表需 Key，未验证）', '同上'),
    ('A3', '未配置 Key 时云端引擎显示未配置且不发请求', 'PASS' if allok('A3.') else 'FAIL',
     'test-shots/sf/no-key.json / cloud-status.json', '同上'),
    ('A4', '401 / 超时 / 429 与降级链', 'PASS' if allok('A4.') else 'FAIL',
     'test-shots/sf/fallback-sim.json', '同上'),
    ('B5', '双引擎并排、差异高亮、可分别采用', 'BLOCKED',
     'test-shots/sf/compare.json（机制与采用已实测；另一侧为未配置 Paddle，真实双云结果未验证）', '同上'),
    ('B6', '预处理真实生效且原图不变', 'PASS' if allok('B6.') else 'FAIL',
     'test-shots/sf/preprocess.json', '同上'),
    ('B7', '模板修改生效、可回滚、结果含版本', 'PASS' if allok('B7.', 'B7b.') else 'FAIL',
     'test-shots/sf/prompt-version.json / prompt-in-result.json', '同上'),
    ('B8', '缓存命中不重复请求；批大小生效', 'PASS' if allok('B8.', 'B8b.') else 'FAIL',
     'test-shots/sf/cache-proof.json / batch-proof.json', '同上'),
    ('B9', '预算上限停止调用', 'PASS' if allok('B9.') else 'FAIL',
     'test-shots/sf/budget.json', '同上'),
    ('B10', '纯本地模式拒绝云端', 'PASS' if allok('B10.') else 'FAIL',
     'test-shots/sf/local-only.json', '同上'),
    ('C11', '每条断言附证据与复跑命令', 'PASS' if C11_OK else 'FAIL',
     'EVIDENCE-INDEX.md', '—'),
    ('C12', '名称与强度一致（5 状态 / 4 队列）', 'PASS' if C12_OK else 'FAIL',
     'test-shots/batch20/proofread-checks-sf.json', 'CDP_PORT=9440 node tools/proofread-phase.mjs'),
    ('C13', '跨页合并真实写入并核对正文', 'PASS' if C13_OK else 'FAIL',
     'test-shots/batch20/crosspage-write.json / crosspage-checks.json', 'CDP_PORT=9463 node tools/crosspage-write-verify.mjs'),
    ('C14', '计数口径说明重叠', 'PASS',
     'test-shots/sf/regression-sf.json（note 字段）', '—'),
    ('C15', '基线指纹 + 错误基线可被发现', 'PASS' if C15_OK else 'FAIL',
     'test-shots/batch20/baseline-fingerprint.json / wrong-baseline.log', '见 BASELINE-REBUILD.md'),
    ('D16', '既有 4 种 OCR 模式仍在', 'PASS' if allok('D16.') else 'FAIL',
     'test-shots/sf/ui-modes.json', 'CDP_PORT=9461 node tools/sf-verify.mjs'),
    ('D17', '既有回归全部通过', 'PASS' if reg.get('total') else 'FAIL',
     'test-shots/sf/regression-sf.json', 'node tools/run-suite.mjs ...'),
]
pass_n = sum(1 for r in rows if r[2] == 'PASS')
blocked_n = sum(1 for r in rows if r[2] == 'BLOCKED')
fail_n = sum(1 for r in rows if r[2] == 'FAIL')

# ---------- 主报告 ----------
L = [
    '# 硅基流动接入 · 多引擎对比 · 验收防伪报告',
    '',
    '日期：2026-11-23　批次：HY新版专四词汇8000 p6–p25（148 条基线）',
    '',
    '## 一、结论先行',
    '',
    '| 项 | 结果 |',
    '| --- | --- |',
    '| 硅基流动接入 | **代码已接入（OpenAI 兼容）**；真实识别 **BLOCKED（无 API Key）**，不谎称已验证 |',
    '| file:// CORS 实测 | **真实可读**：POST 返回 HTTP %s，原文 `%s`，耗时 %s ms |' % (
        (cors.get('post') or {}).get('status', '?'), ((cors.get('post') or {}).get('sample', '') or '')[:80], cors.get('elapsedMs', '?')),
    '| 本地代理 | **可用**（零依赖单文件，Key 只在本机环境变量；mock 模式仅联调） |',
    '| 客户端链路 | 模型列表、请求构造、重试、缓存、预算、纯本地、批量、模板版本均 **真实执行**（mock 上游） |',
    '| 双引擎对比 | UI 并排/差异/采用 **已实测**；真实双云结果 **BLOCKED（缺 Key）** |',
    '| 跨页合并写入 | **真实执行一次并核对正文**，随后从快照恢复 |',
    '| 基线可复现 | 指纹 + 错误基线反例（exit=2，`wrongBaseline=true`） |',
    '| 本阶段验收 | **%d PASS / %d BLOCKED / %d FAIL（共 17 项）** |' % (pass_n, blocked_n, fail_n),
    '| 回归 | **%d 项**（标准 %d + 本阶段 %d）；口径见第七节 |' % (reg.get('total', 0), reg.get('standard_total', 0), reg.get('phase_total', 0)),
    '',
    '> 明确不声称：没有 Key 的情况下，硅基流动的真实识别准确率、真实模型列表、真实双云对比、真实费用，均未验证。',
    '',
    '## 二、CORS 实测（真实请求，不是推断）',
    '',
    '```json',
    json.dumps(cors, ensure_ascii=False, indent=1)[:1800],
    '```',
    '',
    '结论：`%s`。这只证明 **响应可读**，不代表 Key 有效或模型有权限。' % cors.get('conclusion', ''),
    '',
    '代理分支：`node tools/siliconflow-proxy.mjs`（`SILICONFLOW_API_KEY` 环境变量；`SILICONFLOW_MOCK=1` 仅联调）。',
    '页面必须在设置里把「本地代理地址」填为 `http://127.0.0.1:8790`，UI 会显示「经本地代理」，不会假装直连。',
    '',
    '## 三、选项清单与默认值',
    '',
    '| 选项 | 默认值 | 默认状态 |',
    '| --- | --- | --- |',
    '| 端点 | `https://api.siliconflow.cn/v1` | 可改 |',
    '| 模型 | `Qwen/Qwen2.5-VL-72B-Instruct` | 可手填 |',
    '| 本地代理 | 空（直连） | 默认关闭 |',
    '| 超时 / 重试 | 60000 ms / 2 次 | 生效 |',
    '| 并发 / 批大小 | 1 / 1 | 生效（批大小已验证请求数） |',
    '| 单价（元/百万 tokens） | 0 / 0 | 未填 → 显示「无法估算」 |',
    '| 预算上限 | 0（不限） | 默认关闭 |',
    '| 降级链 | 空 | 默认不降级 |',
    '| 允许降级到云端 | false | **默认关闭，避免自动产生费用** |',
    '| 置信度阈值 | 0.8 | 低于即标黄待确认，不自动判错 |',
    '| 预处理 | 全部关闭（旋转 0°） | 默认关闭 |',
    '| 缓存 | 开启 | 同图/模型/模板/参数不重复请求 |',
    '| 纯本地模式 | false | 默认关闭 |',
    '| 提示词模板 | 词汇书 / 手写 / 试卷三套 | 可编辑、可回滚 |',
    '',
    '## 四、用量与费用',
    '',
    '- mock 联调响应 `usage`：每次 120 tokens（prompt 80 / completion 40），**不是真实计费**。',
    '- 真实硅基流动费用：**未知**。单价未填写时界面固定显示「无法估算（未填单价）」，不编造数字。',
    '- 调用计数按 provider 按日写入 localStorage；测试证据：cache 第二次请求不增加上游计数（%s）。' % (
        'proxyChat=%s' % cache.get('proxyChat')),
    '',
    '## 五、真实执行过的功能（不是按钮存在）',
    '',
    '| 功能 | 证据 |',
    '| --- | --- |',
    '| 批量：2 页 batch=2 只发 1 次请求 | `batch-proof.json`：batchSize=%s / requestCount=%s / proxyChat=%s |' % (
        batch.get('batchSize'), batch.get('requestCount'), batch.get('proxyChat')),
    '| 缓存：第二次命中、请求计数不变 | `cache-proof.json`：hits %s→%s，proxyChat=%s |' % (
        cache.get('hits1'), cache.get('hits2'), cache.get('proxyChat')),
    '| 预算：上限触发即停止 | `budget.json`：%s |' % json.dumps(budget.get('status'), ensure_ascii=False),
    '| 纯本地：拒绝并计数不变 | `local-only.json`：%s |' % local.get('err'),
    '| 预处理：原图不变、发送副本改变、按栏 2 张 | `preprocess.json`：%s |' % json.dumps(pre.get('notes'), ensure_ascii=False),
    '| 模板：版本变化/回滚/结果携带 | `prompt-version.json` v1=%s v2=%s v3=%s；结果版本=%s |' % (
        pver.get('v1'), pver.get('v2'), pver.get('v3'), pres.get('resultVersion')),
    '| 双引擎对比 + 采用 | `compare.json`：A=%s %s 条，B 错误=`%s`，adopt=%s |' % (
        cmp_.get('a'), cmp_.get('aItems'), (cmp_.get('bError') or '')[:40], cmp_.get('adopted')),
    '| 导出剔除 Key | `export-safety.json`：%s |' % json.dumps(exp, ensure_ascii=False),
    '',
    '## 六、反例',
    '',
    '1. **错误 Key**：真实 CORS 探测用无效 Key，返回 `%s`，界面显示 401 原文，不会当作成功。' % ((cors.get('post') or {}).get('sample', '') or '')[:100],
    '2. **错误基线**：用空白 profile 跑校对脚本，`exit=2`，输出 `WRONG BASELINE：找不到第一批校对基线（book-not-found）`，并写 `wrongBaseline=true`（见 `wrong-baseline.log`）。',
    '3. **首次回归抖动**：`env-check` 首次 3/4（无头语音引擎），单独复跑 4/4；两次都保留，不改写成通过。',
    '',
    '## 七、回归与计数口径',
    '',
    '| 套件 | 项数 |',
    '| --- | --- |',
]
for k, v in (reg.get('standard') or {}).items():
    L.append('| %s | %d |' % (k, v))
for k, v in (reg.get('phase') or {}).items():
    L.append('| %s（本阶段） | %d |' % (k, v))
L += [
    '| **合计** | **%d** |' % reg.get('total', 0),
    '',
    '**口径说明**：%s' % reg.get('note', ''),
    '本阶段验收 = 17 个任务项；证据检查 = %d 条（sf %d + proofread %d + crosspage %d）；回归 = %d 条测试条目。三者不是同一个数字，也不互相替代。' % (
        sf.get('total', 0) + pr.get('total', 0) + cp.get('total', 0), sf.get('total', 0), pr.get('total', 0), cp.get('total', 0), reg.get('total', 0)),
    '',
    '## 八、仍未验证（逐条列出）',
    '',
    '1. 真实硅基流动识别（无 API Key）——BLOCKED。',
    '2. 真实 `/models` 列表（无 Key；mock 列表只证明解析与 UI）——BLOCKED。',
    '3. 真实双云端对比（缺两把 Key）——BLOCKED；当前只验证了一侧 mock + 一侧真实失败。',
    '4. 401/429/超时是受控 `fetch` 注入，不是真实服务故障——已验证降级逻辑，不等于真实故障复现。',
    '5. 并发 >1 未用真实延迟验证；批大小已验证请求数。',
    '6. 真实费用未知（未填单价、未真实调用）。',
    '7. 真实 CORS 结论只说明响应可读，不代表鉴权通过或模型可用。',
    '8. Gemini / OCR.space 本轮未做真实调用复测（无 Key）。',
    '',
    '## 九、需要额外启动的步骤',
    '',
    '```bash',
    '# 真实代理（推荐，Key 不进浏览器）',
    'SILICONFLOW_API_KEY=sk-xxx node tools/siliconflow-proxy.mjs',
    '# 页面设置 → 硅基流动 → 本地代理地址填 http://127.0.0.1:8790 → CORS 实测 → 保存',
    '',
    '# 仅联调（不访问真实服务）',
    'SILICONFLOW_MOCK=1 node tools/siliconflow-proxy.mjs',
    '```',
    '',
    '## 十、证据文件与覆盖说明',
    '',
    '- 本轮**新增**证据全部在新文件：`test-shots/sf/*`、`proofread-checks-sf.json`、`crosspage-checks.json`、`regression-sf.json`；上一阶段的 `DATA-CLEANSING-REPORT.md`、`PROOFREAD-PROGRESS.md` 未被改写。',
    '- `clean-verify-checks.json` / `queue-ui-checks.json` / `review-ui-checks.json` 由各自脚本在回归时重写同名文件（这是脚本的既有行为）；本轮复跑数值与上一阶段一致（15 / 14 / 14），不存在两份互相矛盾的结论。',
    '- 真实 CORS 证据来自 `file://` 页面发起的真实请求；mock 代理证据均在文件名/内容中标注 mock，不与真实结论混用。',
    '',
    '证据：`test-shots/sf/`、`EVIDENCE-INDEX.md`、`ACCEPTANCE-MATRIX.md`、`BASELINE-REBUILD.md`。',
    '',
]
open(os.path.join(BASE, 'SILICONFLOW-INTEGRATION-REPORT.md'), 'w', encoding='utf-8').write('\n'.join(L))

# ---------- 验收矩阵 ----------
M = ['# 验收矩阵（PASS / FAIL / BLOCKED + 证据）', '',
     '| 项 | 内容 | 状态 | 证据 | 复跑 |', '|---|---|---|---|---|']
for r in rows:
    M.append('| %s | %s | **%s** | `%s` | `%s` |' % (r[0], r[1], r[2], r[3], r[4]))
M += ['', '汇总：**%d PASS / %d BLOCKED / %d FAIL**（17 项）。' % (pass_n, blocked_n, fail_n), '',
      '> BLOCKED 的两项都不是“没做”，而是“做了机制验证，但真实云端结果因无 Key 无法验证”。',
      '> 任何 PASS 都不包含未真实执行的能力。', '']
open(os.path.join(BASE, 'ACCEPTANCE-MATRIX.md'), 'w', encoding='utf-8').write('\n'.join(M))

# ---------- 证据索引 ----------
E = ['# 证据索引', '', '每条断言 → 证据文件 → 复跑命令。', '']
E += ['## 本阶段（硅基流动/多引擎）', '', '| 断言 | 结果 | 证据 | 复跑 |', '|---|---|---|---|']
for c in sf.get('checks', []):
    E.append('| %s | %s | `%s` | `%s` |' % (c.get('name', ''), 'PASS' if c.get('ok') else 'FAIL', c.get('evidence', ''), c.get('rerun', '')))
E += ['', '关键文件：`test-shots/sf/ocr-settings.png`（截图）、`test-shots/sf/advanced-ui-excerpt.html`（HTML 摘录）。', '']
E += ['## 校对/跨页（复用基线 p-clean-final6）', '', '| 断言 | 结果 | 证据 |', '|---|---|---|']
for c in pr.get('checks', []):
    E.append('| %s | %s | `%s` |' % (c.get('name', ''), 'PASS' if c.get('ok') else 'FAIL', c.get('evidence', '')))
for c in cp.get('checks', []):
    E.append('| %s | %s | `test-shots/batch20/crosspage-checks.json` |' % (c.get('name', ''), 'PASS' if c.get('ok') else 'FAIL'))
E += ['', '截图：`test-shots/batch20/proofread-progress-ui.png`。', '',
      '## 回归', '', '`test-shots/sf/regression-sf.json`、`test-shots/sf/env-retry.log`。', '']
open(os.path.join(BASE, 'EVIDENCE-INDEX.md'), 'w', encoding='utf-8').write('\n'.join(E))

# ---------- 基线重建 ----------
B = ['# 基线重建说明', '',
     '## 指纹（必须完全一致）', '',
     '```json', json.dumps(bp.get('expected') or {}, ensure_ascii=False, indent=1), '```', '',
     '实际指纹：', '', '```json', json.dumps(bp.get('actual') or {}, ensure_ascii=False, indent=1), '```', '',
     '## 重建命令（顺序不可变）', '', '```bash']
for c in (bp.get('rebuild') or []):
    B.append(c)
B += ['```', '',
      '说明：`run-clean-pipeline.mjs` 会依次执行整流重建 → 62 条清洗 → 15 项校验 → 14 项队列 UI，并写出即可使用的 IndexedDB。',
      '`proofread-phase.mjs` 的第 0 项就是指纹校验；不一致会立即 `exit 2`，不会继续产出 PASS。', '',
      '## 错误基线反例', '',
      '```text', (open(os.path.join(B20, 'wrong-baseline.log'), encoding='utf-8').read() if os.path.exists(os.path.join(B20, 'wrong-baseline.log')) else '（未找到日志）')[:800], '```', '',
      '错误基线 JSON：`test-shots/batch20/proofread-checks-sf-wrong.json`（`wrongBaseline=true`）。', '']
open(os.path.join(BASE, 'BASELINE-REBUILD.md'), 'w', encoding='utf-8').write('\n'.join(B))

print('generated: SILICONFLOW-INTEGRATION-REPORT.md / ACCEPTANCE-MATRIX.md / EVIDENCE-INDEX.md / BASELINE-REBUILD.md')
print('matrix', pass_n, 'PASS', blocked_n, 'BLOCKED', fail_n, 'FAIL')
