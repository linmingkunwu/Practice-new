import fs from 'fs';

/* 基于 audit-raw.json 计算全量审计结果，输出 CSV。
 * 只读：不修改任何词条。 */

const RAW = 'E:/Git/english-vocab-lab/audit/audit-raw.json';
const OUT = 'E:/Git/english-vocab-lab/audit';
const data = JSON.parse(fs.readFileSync(RAW, 'utf8'));
const { book, pages, entries } = data;

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff]/;
const POS_OK = /^(n|v|vt|vi|adj|adv|prep|conj|pron|num|art|aux|int|abbr|phr|a|ad)\.?$/i;

const byPage = new Map();
entries.forEach(e => { if (!byPage.has(e.page)) byPage.set(e.page, []); byPage.get(e.page).push(e); });
byPage.forEach(list => list.sort((a, b) => (a.order || 0) - (b.order || 0)));

const pageByNo = new Map(pages.map(p => [p.n, p]));

const issues = []; // 异常词条
const add = (e, field, severity, issue, evidence, suggestion) => issues.push({
  page: e.page, word: e.word, order: e.order, field, severity, issue, evidence: String(evidence || '').slice(0, 160), suggestion
});

/* ---------- 逐页统计 ---------- */
const pageRows = pages.sort((a, b) => a.n - b.n).map(p => {
  const list = byPage.get(p.n) || [];
  const missMeaning = list.filter(e => !e.meaning.trim()).length;
  const missIpa = list.filter(e => !e.phonetic.trim()).length;
  const missPos = list.filter(e => !e.pos.trim()).length;
  const dup = (() => { const s = new Set(); let d = 0; list.forEach(e => { const k = e.word.toLowerCase(); if (s.has(k)) d++; s.add(k); }); return d; })();
  const model = p.sf ? p.sf.model : (p.gm ? p.gm.model : (p.method === 'text' ? 'text-layer' : ''));
  const confirmed = list.filter(e => e.confirmed).length;
  const isVocab = p.type === 'vocabulary_lesson';
  const low = isVocab && list.length > 0 && list.length < 3;
  const zero = isVocab && list.length === 0;
  const high = (isVocab && list.length > 40) || list.length > 100;
  return {
    n: p.n, printed: p.printed, type: p.type, model, count: list.length, declared: p.count,
    missMeaning, missIpa, missPos, dup, cont: p.cont, confirmed,
    low, zero, high, rawLen: p.rawLen, status: p.status, method: p.method,
    review: list.length ? (confirmed === list.length ? '已全部确认' : confirmed ? `部分确认 ${confirmed}/${list.length}` : '未审核') : '无词条'
  };
});

/* ---------- 字段级异常 ---------- */
entries.forEach(e => {
  const w = e.word || '';
  if (!w.trim()) add(e, 'word', '高', '词头为空', '', '需回原页补录');
  else {
    if (CJK.test(w)) add(e, 'word', '高', '词头含中文', w, '可能把释义/词性混入词头');
    if (w.length > 32) add(e, 'word', '中', '词头过长', w, '疑似例句或短语片段');
    if (/\s{1,}/.test(w.trim()) && w.trim().split(/\s+/).length > 1) add(e, 'word', '中', '词头含空格（词组）', w, '确认是否为词组词条');
    if (!/[A-Za-z]/.test(w)) add(e, 'word', '高', '词头不含字母', w, '疑似乱码');
    if (/[^\x20-\x7E\u00C0-\u024F\u0250-\u02FF\u0300-\u036F]/.test(w)) add(e, 'word', '中', '词头含非拉丁字符', w, '需人工确认');
  }
  if (!e.phonetic.trim()) add(e, 'phonetic', '中', '音标为空', '', '原书可能有也可能无');
  else {
    if (CJK.test(e.phonetic)) add(e, 'phonetic', '高', '音标含中文', e.phonetic, '字段错位');
    if (e.phonetic.length > 48) add(e, 'phonetic', '中', '音标过长', e.phonetic, '疑似混入其他内容');
    if (!/[\[\/]/.test(e.phonetic)) add(e, 'phonetic', '低', '音标缺定界符', e.phonetic, '格式不统一');
  }
  if (!e.pos.trim()) add(e, 'pos', '低', '词性为空', '', '需核对');
  else {
    /* n./a.、vt. / n. 这类多词性写法合法；逐段校验，全部合法就不报 */
    const parts = e.pos.replace(/\s/g, '').split('/').filter(Boolean);
    const bad = parts.filter(x => !POS_OK.test(x));
    if (!parts.length || bad.length) add(e, 'pos', '中', '词性标记异常', e.pos, '可能混入其他字段');
  }
  if (!e.meaning.trim()) add(e, 'meaning', '高', '中文释义为空', '', '需回原页补录');
  else {
    if (!CJK.test(e.meaning) && /^[A-Za-z\s,;.'"()\-]+$/.test(e.meaning)) add(e, 'meaning', '高', '释义为纯英文', e.meaning, '疑似英文释义错位');
    if (e.meaning.length > 120) add(e, 'meaning', '中', '释义过长', e.meaning, '疑似混入例句');
    if (/^\s*\[/.test(e.meaning) || /\[助记\]/.test(e.meaning)) add(e, 'meaning', '低', '释义含助记/标注', e.meaning, '内容可用，但混入了非释义成分');
  }
  /* 双语释义里出现中文是正常的，只有「纯中文」才说明字段被当成中文释义用了 */
  if (e.definition && CJK.test(e.definition) && !/[A-Za-z]/.test(e.definition) && !e.meaning.trim()) {
    add(e, 'definition', '高', '英文释义为纯中文且中文释义为空', e.definition, '疑似字段错位');
  }
  if (/\b(abandon|example)\b/i.test(e.definition) && false) { }
});

/* 同页重复词头 */
byPage.forEach((list, pn) => {
  const seen = new Map();
  list.forEach(e => {
    const k = e.word.toLowerCase().trim();
    if (seen.has(k)) add(e, 'word', '中', '同页重复词头', `${e.word}（首次 order ${seen.get(k)}）`, '保留一条');
    else seen.set(k, e.order);
  });
});

/* 跨页重复（相邻页同词） */
for (let n = 1; n < 430; n++) {
  const a = byPage.get(n) || [], b = byPage.get(n + 1) || [];
  const setA = new Set(a.map(e => e.word.toLowerCase().trim()));
  b.forEach(e => { if (setA.has(e.word.toLowerCase().trim())) add(e, 'word', '低', '相邻页重复词头', `p${n} 与 p${n + 1}`, '可能是跨页续接或重复'); });
}

/* 顺序连续性 */
byPage.forEach((list, pn) => {
  const orders = list.map(e => e.order).filter(x => x > 0);
  if (orders.length && new Set(orders).size !== orders.length) {
    add({ page: pn, word: '', order: '' }, 'order', '中', '页内顺序编号重复', `条目 ${orders.length}，唯一年号 ${new Set(orders).size}`, '可能导致校对页顺序错乱');
  }
});

/* ---------- 完整性检查 ---------- */
const pageNos = pages.map(p => p.n);
const dupPages = pageNos.filter((n, i) => pageNos.indexOf(n) !== i);
const orphans = entries.filter(e => !pageByNo.has(e.page));
const declaredMismatch = pageRows.filter(r => r.declared !== r.count);
const missingRaw = pages.filter(p => !p.rawLen).map(p => p.n);
const noModel = pageRows.filter(r => !r.model).map(r => r.n);
const noSource = pages.filter(p => !p.srcFile || !p.srcPage).map(p => p.n);
const repaired = entries.filter(e => e.originalFields && (e.originalFields.definition || ''));
const repairedBad = repaired.filter(e => !CJK.test(e.meaning) || !e.originalFields || e.originalFields.meaning);
const confirmedCount = entries.filter(e => e.confirmed).length;

const integrity = {
  book: book.title,
  pages: pages.length,
  pageNoMin: Math.min(...pageNos), pageNoMax: Math.max(...pageNos),
  duplicatePageNos: dupPages,
  entries: entries.length,
  orphanEntries: orphans.length,
  declaredCountMismatch: declaredMismatch.map(r => ({ n: r.n, declared: r.declared, actual: r.count })),
  pagesWithoutRaw: missingRaw,
  pagesWithoutModel: noModel,
  pagesWithoutSource: noSource,
  sourceFiles: book.files,
  repairedEntries: repaired.length,
  repairedSuspicious: repairedBad.map(e => ({ page: e.page, word: e.word, meaning: e.meaning, original: e.originalFields })),
  confirmedEntries: confirmedCount,
  statuses: pageRows.reduce((m, r) => (m[r.status] = (m[r.status] || 0) + 1, m), {}),
  types: pageRows.reduce((m, r) => (m[r.type || '(空)'] = (m[r.type || '(空)'] || 0) + 1, m), {}),
  models: pageRows.reduce((m, r) => (m[r.model || '(未知)'] = (m[r.model || '(未知)'] || 0) + 1, m), {})
};

/* ---------- CSV ---------- */
const csv = rows => rows.map(r => r.map(v => {
  const s = String(v == null ? '' : v).replace(/\r?\n/g, ' ');
  return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}).join(',')).join('\n');

fs.mkdirSync(OUT, { recursive: true });

const pageHeader = ['PDF页码', '印刷页码', '页面类型', '来源模型', '词条数', '缺中文释义', '缺音标', '缺词性', '同页重复', '跨页片段数', '低词条', '零词条', '高词条', '已确认', '审核状态', '原始OCR字符', '备注'];
const pageCsv = [pageHeader].concat(pageRows.map(r => [
  r.n, r.printed, r.type, r.model, r.count, r.missMeaning, r.missIpa, r.missPos, r.dup, r.cont,
  r.low ? '是' : '', r.zero ? '是' : '', r.high ? '是' : '', r.confirmed, r.review, r.rawLen,
  [r.low ? '正文页仅 1–2 条' : '', r.zero ? '正文页 0 条' : '', r.high ? '词条密度异常高' : '', r.cont ? '有跨页片段' : ''].filter(Boolean).join('；')
]));
fs.writeFileSync(`${OUT}/page-audit.csv`, '\ufeff' + csv(pageCsv), 'utf8');

const anomHeader = ['PDF页码', '单词', '页内序号', '字段', '严重度', '问题', '证据', '处理建议'];
const anomCsv = [anomHeader].concat(issues
  .sort((a, b) => (a.severity === '高' ? 0 : a.severity === '中' ? 1 : 2) - (b.severity === '高' ? 0 : b.severity === '中' ? 1 : 2) || a.page - b.page)
  .map(x => [x.page, x.word, x.order, x.field, x.severity, x.issue, x.evidence, x.suggestion]));
fs.writeFileSync(`${OUT}/entry-anomalies.csv`, '\ufeff' + csv(anomCsv), 'utf8');

/* ---------- 分层抽样计划 ---------- */
const riskOf = r => {
  if (r.low || r.zero) return '低词条/零词条';
  if (r.high) return '高密度';
  if (r.missMeaning || r.missIpa || r.missPos) return '字段缺失';
  if (r.cont) return '跨页衔接';
  return '普通';
};
const strata = new Map();
pageRows.forEach(r => {
  const typeGroup = r.type === 'vocabulary_lesson' ? (r.high ? '书后词汇表' : '普通词汇正文')
    : r.type === 'cognitive_wordlist' ? '认知词汇表'
      : r.type === 'exam_exercise' ? '练习页' : '其他类型';
  const key = [r.model, typeGroup, riskOf(r)].join('|');
  if (!strata.has(key)) strata.set(key, { model: r.model, type: typeGroup, risk: riskOf(r), pages: 0, entries: 0, pageList: [] });
  const s = strata.get(key); s.pages++; s.entries += r.count; s.pageList.push(r.n);
});

/* 先覆盖全部高风险层，再按比例补足约 100 条 */
let budgetEntries = 100;
const plan = [];
[...strata.values()].sort((a, b) => (b.risk === '普通' ? 0 : 1) - (a.risk === '普通' ? 0 : 1)).forEach((s, i) => {
  const want = s.risk === '普通' ? Math.max(1, Math.round(s.pages * 0.02)) : Math.min(s.pages, 3);
  const pagesPick = s.pageList.slice(0, want);
  const est = Math.round(s.entries / Math.max(1, s.pages) * pagesPick.length);
  plan.push({ stratum: `S${i + 1}`, model: s.model, type: s.type, risk: s.risk, pages: s.pages, entries: s.entries, pickPages: pagesPick.join(' '), pickCount: pagesPick.length, estEntries: est });
});
const totalPick = plan.reduce((n, p) => n + p.estEntries, 0);
const sampleRows = [['层编号', '模型', '页面类型', '风险类别', '总体页数', '总体词条', '计划抽样页', '抽样页数', '预计核对词条', '抽样理由']]
  .concat(plan.map(p => [p.stratum, p.model, p.type, p.risk, p.pages, p.entries, p.pickPages, p.pickCount, p.estEntries,
    p.risk === '普通' ? '按 2% 随机抽样，保留整体代表性' : '高风险层优先全覆盖（每层最多 3 页）']));
sampleRows.push(['合计', '', '', '', pageRows.length, entries.length, '', plan.reduce((n, p) => n + p.pickCount, 0), totalPick, '目标约 100 条']);
fs.writeFileSync(`${OUT}/manual-sampling-plan.csv`, '\ufeff' + csv(sampleRows), 'utf8');

/* 抽样记录模板：预填待核对词条，原书字段留空待人工填写 */
const sampleWords = [];
plan.forEach(p => {
  p.pickPages.split(' ').filter(Boolean).map(Number).forEach(n => {
    (byPage.get(n) || []).slice(0, 12).forEach(e => sampleWords.push({ n, e, stratum: p.stratum }));
  });
});
const tplHeader = ['层编号', 'PDF页码', '原书真实词头', 'OCR词头', '原书音标', 'OCR音标', '原书词性', 'OCR词性', '原书中文释义', 'OCR中文释义', '是否漏词', '是否错词', '是否错序', '错误拆分/合并', '审核结论', '审核人', '审核时间'];
const tplRows = [tplHeader].concat(sampleWords.slice(0, 160).map(x => [x.stratum, x.n, '', x.e.word, '', x.e.phonetic, '', x.e.pos, '', x.e.meaning, '', '', '', '', '', '', '']));
fs.writeFileSync(`${OUT}/audit-samples.csv`, '\ufeff' + csv(tplRows), 'utf8');

fs.writeFileSync(`${OUT}/audit-summary.json`, JSON.stringify({
  at: new Date().toISOString(),
  integrity,
  pageCount: pageRows.length,
  entryCount: entries.length,
  anomalyCount: issues.length,
  anomalyBySeverity: issues.reduce((m, x) => (m[x.severity] = (m[x.severity] || 0) + 1, m), {}),
  anomalyByField: issues.reduce((m, x) => (m[x.field] = (m[x.field] || 0) + 1, m), {}),
  lowPages: pageRows.filter(r => r.low).map(r => ({ n: r.n, c: r.count })),
  zeroVocabPages: pageRows.filter(r => r.zero).map(r => r.n),
  highPages: pageRows.filter(r => r.high).map(r => ({ n: r.n, c: r.count })),
  samplePlanRows: plan.length,
  sampleEntries: sampleWords.length
}, null, 1));

console.log(JSON.stringify({
  ok: true,
  pages: pageRows.length, entries: entries.length,
  anomalies: issues.length, bySeverity: issues.reduce((m, x) => (m[x.severity] = (m[x.severity] || 0) + 1, m), {}),
  integrity: { dupPages: integrity.duplicatePageNos.length, orphans: integrity.orphanEntries, mismatches: integrity.declaredCountMismatch.length, noRaw: integrity.pagesWithoutRaw.length, noModel: integrity.pagesWithoutModel.length, noSource: integrity.pagesWithoutSource.length, repaired: integrity.repairedEntries, confirmed: integrity.confirmedEntries },
  low: pageRows.filter(r => r.low).map(r => r.n),
  high: pageRows.filter(r => r.high).length,
  sampleEntries: sampleWords.length
}, null, 1));
