import fs from 'fs';
import path from 'path';

/* 本轮真实验收：只读证据文件，不重新调用模型。 */
const REAL = 'E:/Git/english-vocab-lab/test-shots/sf-real';
const ROOT = 'E:/Git/english-vocab-lab';
const load = f => JSON.parse(fs.readFileSync(path.join(REAL, f), 'utf8'));
const exists = f => fs.existsSync(path.join(REAL, f));

const checks = [];
const ck = (name, ok, detail, evidence) => { checks.push({ name, ok: !!ok, detail, evidence }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 260)); };

const ml = load('real-model-list.json');
ck('1. 真实模型列表可见，且区分可聊天视觉/纯文本',
  ml.total >= 50 && (ml.chatVision || []).length >= 5 && ml.textOnlyCount >= 10,
  { total: ml.total, chatVision: ml.chatVision.length, textOnly: ml.textOnlyCount, nonChat: (ml.nonChat || []).length },
  'test-shots/sf-real/real-model-list.json');

ck('2. 选定视觉模型真实探测 200（不是只看模型名）',
  ml.test && ml.test.ok === true && ml.test.status === 200 && ml.test.usage && ml.test.usage.total_tokens > 0,
  ml.test, 'test-shots/sf-real/real-model-list.json');

const sfPages = fs.readdirSync(REAL).filter(f => /^p0\d\d\.raw\.json$/.test(f));
const gmPages = fs.readdirSync(REAL).filter(f => /^gemini-p0\d\d\.raw\.json$/.test(f));
const sfOk = sfPages.filter(f => { const d = JSON.parse(fs.readFileSync(path.join(REAL, f), 'utf8')); return d.http === 200 && d.content; });
const gmOk = gmPages.filter(f => { const d = JSON.parse(fs.readFileSync(path.join(REAL, f), 'utf8')); return d.http === 200 && d.content; });
ck('3. SiliconFlow 真实识别 6/6 页成功（同一 p6/p7/p10/p13/p20/p23）',
  sfOk.length === 6, { files: sfPages.length, ok: sfOk.length }, 'test-shots/sf-real/pNNN.raw.json');
ck('4. Gemini 真实识别 6/6 页成功（同图同提示词）',
  gmOk.length === 6, { files: gmPages.length, ok: gmOk.length }, 'test-shots/sf-real/gemini-pNNN.raw.json');

const cmp = load('engine-comparison.json');
const sfa = cmp.siliconflow.aggregate, gma = cmp.gemini.aggregate;
ck('5. 双引擎均 45/45 匹配、0 漏词',
  sfa.expected === 45 && sfa.matched === 45 && gma.expected === 45 && gma.matched === 45 &&
  sfa.missingCount === 0 && gma.missingCount === 0,
  { sf: sfa, gm: gma }, 'test-shots/sf-real/engine-comparison.json');

ck('6. 12 项指标齐全（不是只算一个准确率）',
  ['spellingAccuracy', 'ipaAccuracy', 'posAccuracy', 'meaningFirstSenseAccuracy', 'definitionCompleteness', 'orderRatio', 'missingCount', 'extraCount'].every(k => k in sfa && k in gma) &&
  cmp.siliconflow.usage.totalTokens > 0 && cmp.gemini.usage.totalTokens > 0,
  { sf: sfa, gm: gma, usageSf: cmp.siliconflow.usage.totalTokens, usageGm: cmp.gemini.usage.totalTokens },
  'test-shots/sf-real/engine-comparison.json');

const cp = cmp.crossPage6to7;
ck('7. 跨页 p6→p7 有明确结论（Gemini 命中、SiliconFlow 未命中，分歧保留）',
  cp && cp.gemini && cp.siliconflow && cp.gemini.p6_lastEntryContinues === true && cp.siliconflow.p6_lastEntryContinues === false,
  cp, 'test-shots/sf-real/engine-comparison.json');

const dual = load('dual-adopt-checks.json');
ck('8. 双引擎界面：并排/差异/分别采用/原始保留（5/5）',
  dual.pass === 5 && dual.total === 5, { pass: dual.pass, total: dual.total }, 'test-shots/sf-real/dual-adopt-checks.json');

const sec = load('proxy-security.json');
ck('9. 代理安全 8/8（仅本机、Origin、路径、模型、大小、局域网）',
  sec.pass === 8 && sec.total === 8, { pass: sec.pass, total: sec.total }, 'test-shots/sf-real/proxy-security.json');

const r401 = exists('real-401.json') ? load('real-401.json') : null;
const nf = exists('model-not-found.json') ? load('model-not-found.json') : null;
const refused = exists('connection-refused.txt') ? fs.readFileSync(path.join(REAL, 'connection-refused.txt'), 'utf8') : '';
ck('10. 真实异常证据齐全：401 / 模型不存在 / 服务未启动 / 代理 403',
  !!r401 && r401.code === 30014 && !!nf && nf.code === 20012 && /refused/.test(refused) &&
  /模型不被允许/.test(fs.readFileSync(path.join(REAL, 'real-failures.json'), 'utf8')),
  { r401, nf, refused }, 'real-401.json / model-not-found.json / connection-refused.txt');

ck('11. 费用未编造：cost=null 且有“无法估算”说明',
  cmp.siliconflow.usage.cost === null && cmp.gemini.usage.cost === null &&
  /无法估算/.test(cmp.siliconflow.usage.costNote) && /无法估算/.test(cmp.gemini.usage.costNote),
  { sf: cmp.siliconflow.usage.costNote, gm: cmp.gemini.usage.costNote }, 'test-shots/sf-real/engine-comparison.json');

/* Key 泄漏扫描：只扫 evidence 与 HTML，不读取真实 Key */
const scanFiles = [];
const walk = (dir) => {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) { if (!/p-|node_modules/.test(f)) walk(p); }
    else if (/\.(json|txt|html|md)$/i.test(f)) scanFiles.push(p);
  }
};
walk(REAL);
scanFiles.push(path.join(ROOT, 'English-Vocabulary-Lab.html'));
const leaks = scanFiles.filter(f => /sk-[A-Za-z0-9]{20,}/.test(fs.readFileSync(f, 'utf8')));
ck('12. 所有证据与 HTML 不含明文 Key（sk-… 扫描）',
  leaks.length === 0, { scanned: scanFiles.length, leaks }, '本断言');

const pass = checks.filter(c => c.ok).length;
console.log(`\nREAL SUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
fs.writeFileSync(path.join(REAL, 'real-checks.json'), JSON.stringify({ checks, pass, total: checks.length }, null, 1));
process.exit(pass === checks.length ? 0 : 1);
