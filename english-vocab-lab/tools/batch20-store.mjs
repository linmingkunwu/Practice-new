import fs from 'fs';
import path from 'path';

/* 把 20 页真实识别结果按应用现有数据结构写入 IndexedDB，并读回验证。
 * 不调用任何 API：数据来自已落盘的 app-parsed.json / model-text.txt / manifest.json。
 * 验证字段：原始 OCR、词条、教材来源、Part、Lesson、PDF 页、原书页、原书顺序、
 * 左右栏、confirmed=false、provenance=gemini；并实际执行跨页合并函数。 */

const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = 'E:/Git/english-vocab-lab/test-shots/batch20';
const OUT = path.join(ROOT, 'raw');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const PAD = (n) => String(n).padStart(3, '0');

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const extract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extract-meta.json'), 'utf8'));

const pages = [];
for (let pno = 6; pno <= 25; pno++) {
  const parsed = JSON.parse(fs.readFileSync(path.join(OUT, `p${PAD(pno)}.app-parsed.json`), 'utf8'));
  const raw = fs.readFileSync(path.join(OUT, `p${PAD(pno)}.model-text.txt`), 'utf8');
  const meta = manifest.pages[String(pno)] || {};
  const ex = extract.pages.find(x => x.page === pno) || {};
  pages.push({
    pageNo: pno, printedPage: parsed.printedPage != null ? parsed.printedPage : (pno - 5),
    width: ex.size ? ex.size[0] : null, height: ex.size ? ex.size[1] : null,
    raw, pageType: parsed.pageType, entries: parsed.entries || [],
    fragments: parsed.continuationFragments || [],
    usage: meta.usage || null, attempts: meta.attempts || null,
    elapsedMs: meta.elapsedMs || null, finishReason: meta.finishReason || '',
    imageSha256: meta.imageSha256 || '',
  });
}
const payload = {
  book: {
    title: 'HY新版专四词汇8000（批量验收 p6–p25）', publisher: '华研外语', edition: '新版',
    isbn: '', level: '专四', description: '真实扫描 PDF 连续 20 页 Gemini 识别结果；仅用于本轮入库验证，未做人工逐条确认。',
  },
  toc: [
    { id: 'toc-part-1', type: 'part', title: 'Part I 专四高频词汇', number: 'I', startPage: 6, endPage: null, order: 1 },
    { id: 'toc-l-1', type: 'lesson', title: 'Lesson 1', number: '1', startPage: 6, endPage: 18, partId: 'toc-part-1', tocPrintedPage: 1, order: 2, boundary: 'confirmed-by-header-p6' },
    { id: 'toc-l-2', type: 'lesson', title: 'Lesson 2', number: '2', startPage: 19, endPage: null, partId: 'toc-part-1', tocPrintedPage: 14, order: 3, boundary: 'start-confirmed-by-header-p19;end-unconfirmed' },
  ],
  pages,
};

const list = await (await fetch(BASE + '/json/list')).json();
const target = list.find(t => t.type === 'page');
if (!target) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(4000);

// 分块注入 payload，避免单次表达式过大
const blob = JSON.stringify(payload);
await ev(`window.__PAY=''`);
for (let i = 0; i < blob.length; i += 200000) {
  await ev(`window.__PAY += ${JSON.stringify(blob.slice(i, i + 200000))}`);
}
console.log('payload chars', blob.length);

const result = await ev(`(async () => {
  const P = JSON.parse(window.__PAY);
  const book = await TB.createBook(P.book);
  book.toc = P.toc;
  book.lessonStatus = 'toc';
  book.pageCount = P.pages.length;
  await TB.saveBook(book);
  const crossPage = [];
  let prevNo = null;
  for (const p of P.pages) {
    const page = {
      id: TB.newId('page'), bookId: book.id, pageNo: p.pageNo, printedPage: p.printedPage,
      width: p.width, height: p.height, hasText: false, hasImage: false,
      ocrStatus: 'done', ocrMethod: 'gemini', ocrRaw: p.raw, geminiRawFull: p.raw,
      pageType: p.pageType, entriesCount: p.entries.length,
      continuationFragments: p.fragments,
      geminiMeta: { model: 'gemini-3.5-flash-lite', usage: p.usage, attempts: p.attempts, elapsedMs: p.elapsedMs, pageType: p.pageType, finishReason: p.finishReason, imageSha256: p.imageSha256 },
      confidence: p.entries.length ? p.entries.reduce((a, e) => a + (e.confidence || 0), 0) / p.entries.length : 0,
      createdAt: Date.now(), updatedAt: Date.now()
    };
    await TB.savePage(page);
    await tbSavePageEntries(book, page, p.entries, 'gemini', null);
    const cr = await tbResolveCrossPage(book, prevNo, page.pageNo, p.fragments);
    if (cr && (cr.merged || cr.fragmentMerged || cr.pending)) crossPage.push({ from: prevNo, to: p.pageNo, ...cr });
    prevNo = p.pageNo;
  }
  await TB.recount(book);
  const entries = await TB.entries(book.id, true);
  const pagesOut = await TB.pages(book.id, true);
  return {
    bookId: book.id,
    stats: book.stats,
    crossPage,
    pages: pagesOut.map(p => ({ pageNo: p.pageNo, printedPage: p.printedPage, entriesCount: p.entriesCount, ocrStatus: p.ocrStatus, hasRaw: !!p.geminiRawFull, frags: (p.continuationFragments || []).length })),
    entries: entries.map(e => ({
      word: e.word, pageNo: e.pageNo, printedPage: e.printedPage, column: e.column,
      originalOrder: e.originalOrder, order: e.order, lessonId: e.lessonId, lessonTitle: e.lessonTitle,
      partId: e.partId, partTitle: e.partTitle, provenance: e.provenance, confirmed: e.confirmed,
      confidence: e.confidence, needsReview: e.needsReview, crossPagePages: e.crossPagePages || null,
      crossPageMerged: !!e.crossPageMerged, crossPageFragment: e.crossPageFragment || null,
      meaning: e.meaning, phonetic: e.phonetic, pos: e.pos
    }))
  };
})()`);

fs.writeFileSync(path.join(ROOT, 'store-readback.json'), JSON.stringify(result, null, 1));

/* ---- 字段级校验 ---- */
const checks = [];
const ck = (name, ok, detail) => checks.push({ name, ok: !!ok, detail });
const entries = result.entries || [];
ck('词条总数与本批解析总数一致', entries.length === pages.reduce((a, p) => a + p.entries.length, 0), `${entries.length}`);
ck('全部 confirmed=false（未自动标记人工通过）', entries.every(e => e.confirmed === false), entries.filter(e => e.confirmed).length);
ck('全部 provenance=gemini', entries.every(e => e.provenance === 'gemini'), [...new Set(entries.map(e => e.provenance))].join(','));
ck('每条都有 PDF 页码', entries.every(e => e.pageNo >= 6 && e.pageNo <= 25), entries.filter(e => !(e.pageNo >= 6 && e.pageNo <= 25)).length);
ck('每条都有原书页码', entries.every(e => Number.isFinite(e.printedPage)), entries.filter(e => !Number.isFinite(e.printedPage)).length);
ck('每条都有左右栏信息', entries.every(e => ['left', 'right', 'single'].includes(e.column)), entries.filter(e => !['left', 'right', 'single'].includes(e.column)).length);
ck('每条都有原书顺序', entries.every(e => Number.isFinite(e.originalOrder)), entries.filter(e => !Number.isFinite(e.originalOrder)).length);
ck('每条都有 Lesson 归属', entries.every(e => !!e.lessonTitle), entries.filter(e => !e.lessonTitle).length);
ck('每条都有 Part 归属', entries.every(e => !!e.partTitle), entries.filter(e => !e.partTitle).length);
const l1 = entries.filter(e => e.pageNo >= 6 && e.pageNo <= 18);
const l2 = entries.filter(e => e.pageNo >= 19 && e.pageNo <= 25);
ck('p6–p18 全部归 Lesson 1', l1.length > 0 && l1.every(e => e.lessonTitle === 'Lesson 1'), [...new Set(l1.map(e => e.lessonTitle))].join(','));
ck('p19–p25 全部归 Lesson 2', l2.length > 0 && l2.every(e => e.lessonTitle === 'Lesson 2'), [...new Set(l2.map(e => e.lessonTitle))].join(','));
ck('20 页均保存原始 OCR 全文', (result.pages || []).filter(p => p.hasRaw).length === 20, (result.pages || []).filter(p => p.hasRaw).length);
const merged = (result.crossPage || []).filter(x => x.fragmentMerged || x.merged);
ck('真实跨页续接已合并（p21→p22、p24→p25）', merged.length >= 2, JSON.stringify(merged));
// p23：模型把同一批释义拆成 word=null 的多段输出，解析器应保留为 unassigned 片段，
// 原样入库但不新建词条、不丢内容。用源解析产物作期望值，不硬编码数字。
const src23 = pages.find(p => p.pageNo === 23);
const rb23 = (result.pages || []).find(p => p.pageNo === 23);
const unassigned23 = (src23.fragments || []).filter(f => f.unassigned).length;
ck('p23 无词头释义分段原样入库且未误建词条',
  !!rb23 && rb23.frags === src23.fragments.length
    && rb23.entriesCount === src23.entries.length
    && entries.filter(e => e.pageNo === 23).length === src23.entries.length
    && unassigned23 > 0,
  JSON.stringify({ fragsInStore: rb23 && rb23.frags, entriesInStore: rb23 && rb23.entriesCount,
    unassigned: unassigned23, sourceEntries: src23.entries.length }));

console.log('\nSTORE CHECKS');
for (const c of checks) console.log(' ', c.ok ? 'PASS' : 'FAIL', c.name, '=>', JSON.stringify(c.detail));
console.log('\nstats', JSON.stringify(result.stats));
console.log('crossPage', JSON.stringify(result.crossPage, null, 1));
fs.writeFileSync(path.join(ROOT, 'store-checks.json'), JSON.stringify({ checks, pass: checks.filter(c => c.ok).length, total: checks.length }, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(checks.every(c => c.ok) ? 0 : 1);
