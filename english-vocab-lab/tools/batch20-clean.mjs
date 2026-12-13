import fs from 'fs';
import path from 'path';

/* 数据清洗流水线（本阶段核心）：
 *  - 在已有整改批次书籍上执行，不重新识别任何页面、不调用任何 OCR API
 *  - 62 条确定性例句拆分（只写 example / exampleTranslation）
 *  - 音标双轨初始化（原书标音只来自原图核对，IPA 只做格式校验，不推测）
 *  - 把 20 页原书页面图写入 IndexedDB，供队列页人工核对
 *  - 全部操作留下 before/after 差异与可撤销批次记录
 *  - 记录 DB.put 触碰的 store，用于证明历史错题/学习记录未被写入
 * 输入：test-shots/batch20/example-split-plan.json、ipa-pos-verified.json、pages-queue/、pages-thumb/
 */

const PORT = process.env.CDP_PORT || '9500';
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = 'E:/Git/english-vocab-lab/test-shots/batch20';
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PAD = n => String(n).padStart(3, '0');

const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'example-split-plan.json'), 'utf8'));
const ipaVerified = JSON.parse(fs.readFileSync(path.join(ROOT, 'ipa-pos-verified.json'), 'utf8'));

const bookPhoneticMap = {};
for (const it of ipaVerified.items) {
  const bp = it.book && it.book.ipa;
  if (!bp) continue;
  bookPhoneticMap[it.page + '|' + it.word] = {
    bookPhonetic: bp, crop: it.crop || '', bookVerified: true
  };
}
console.log('已回看原图逐字核对的原书音标条目 =', Object.keys(bookPhoneticMap).length);

/* 页面图不通过 CDP 注入（大 base64 会让 DevTools 连接断掉）：
 * 浏览器以 file:// 同源 XHR 直接读取磁盘 JPEG，再转 dataURL 存入 IndexedDB。 */
const images = {};
for (let n = 6; n <= 25; n++) {
  images[n] = {
    full: `file:///E:/Git/english-vocab-lab/test-shots/batch20/pages-queue/p${PAD(n)}.jpg`,
    thumb: `file:///E:/Git/english-vocab-lab/test-shots/batch20/pages-thumb/p${PAD(n)}.jpg`
  };
}

const payload = {
  batchId: 'example-split-62-v1',
  plan62: plan.safe62.map(r => ({ key: r.pageNo + '|' + r.word, patch: r.after })),
  forbiddenKeys: [...plan.risky52, ...plan.unsplittable20].map(r => r.pageNo + '|' + r.word),
  bookPhoneticMap, images
};

const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
if (!page) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errors = [];
ws.onclose = () => { for (const p of pend.values()) p.reject(new Error('CDP WebSocket 已关闭')); pend.clear(); };
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: URL });
await sleep(4200);

const blob = JSON.stringify(payload);
await ev(`window.__P=${JSON.stringify(blob)}`);
console.log('payload chars', blob.length);

const result = await ev(`(async () => {
  const P = JSON.parse(window.__P);
  const books = STATE.textbooks.filter(b => (b.title || '').includes('专四'));
  const book = books.sort((a, b) => ((b.updatedAt || 0) - (a.updatedAt || 0)) || ((b.stats?.entries || 0) - (a.stats?.entries || 0)))[0];
  if (!book) return { error: 'book-not-found', books: STATE.textbooks.length };

  /* 记录本次清洗触碰的 store：用于证明历史错题/学习记录未被写入 */
  const putStores = [];
  const origPut = DB.put.bind(DB);
  DB.put = async (store, obj) => { putStores.push(store); return origPut(store, obj); };

  const historyKeys = ['words', 'phrases', 'groups', 'mistakes', 'assignments', 'homework', 'sessions', 'meta'];
  const histBefore = {};
  for (const s of historyKeys) {
    const arr = await DB.all(s);
    histBefore[s] = { count: arr.length, ids: arr.map(x => x.id).sort() };
  }

  /* 1) 原书页面图入库（浏览器本地 XHR 读盘 → dataURL，不经过 CDP 大字符串） */
  const readAsDataUrl = (url) => new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('GET', url, true); x.responseType = 'blob';
    x.onload = () => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => no(new Error('FileReader failed')); f.readAsDataURL(x.response); };
    x.onerror = () => no(new Error('XHR failed: ' + url));
    x.send();
  });
  const pages = await TB.pages(book.id, true);
  const imageSaved = [], imageFailed = [];
  for (const p of pages) {
    const im = P.images[p.pageNo];
    if (!im) continue;
    try {
      const [full, thumb] = await Promise.all([readAsDataUrl(im.full), readAsDataUrl(im.thumb)]);
      await TB.pageImage(p.id, full);
      p.thumb = thumb;
      p.imageSource = im.full.replace('file:///E:/Git/english-vocab-lab/', '') + ' (1000px, q72)';
      await TB.savePage(p);
      imageSaved.push(p.pageNo);
    } catch (e) { imageFailed.push({ pageNo: p.pageNo, err: String(e) }); }
  }

  /* 2) 62 条确定性拆分（二次校验 + 原始快照 + 逐条差异 + 全部 pending） */
  const batch = await tbCleanBatchApply(book, P.plan62, {
    batchId: P.batchId, by: 'script',
    note: '按 example-split-plan.json 的 62 条安全项执行；52+20 条不可靠记录不处理'
  });
  book.cleanBatches = [{ batchId: batch.batchId, kind: batch.kind, applied: batch.applied,
    skipped: batch.skipped, status: batch.status, createdAt: batch.createdAt }];
  await TB.saveBook(book);

  /* 3) 音标双轨：只对回看过原图的 11 条登记原书标音；其余留空 */
  const entries = await TB.entries(book.id, true);
  let dualBook = 0, dualIPA = 0, dualEmpty = 0;
  for (const e of entries) {
    const key = e.pageNo + '|' + e.word;
    const opt = P.bookPhoneticMap[key] || { bookVerified: false, bookPhonetic: '', crop: '' };
    await tbInitPhoneticTracks(e, opt);
    await DB.put('bookentries', e);
    if (e.phoneticOriginalBook) dualBook++;
    if (e.phoneticIPA) dualIPA++;
    else dualEmpty++;
  }

  await TB.recount(book);
  DB.put = origPut;

  /* 4) 读回 */
  const after = await TB.entries(book.id, true);
  const pagesAfter = await TB.pages(book.id, true);
  const forbidden = P.forbiddenKeys.map(key => {
    const e = after.find(x => (x.pageNo + '|' + x.word) === key);
    return { key, found: !!e, cleanBatchId: e && e.cleanBatchId || '', example: e && e.example, exampleTranslation: e && e.exampleTranslation };
  });

  return {
    bookId: book.id, bookTitle: book.title, stats: book.stats,
    putStores: [...new Set(putStores)], histBefore,
    imageSaved, imageFailed, dualBook, dualIPA, dualEmpty,
    batch: { batchId: batch.batchId, applied: batch.applied, skipped: batch.skipped,
      status: batch.status, items: batch.items },
    forbidden,
    pages: pagesAfter.map(p => ({ pageNo: p.pageNo, printedPage: p.printedPage,
      entriesCount: p.entriesCount, hasThumb: !!p.thumb,
      frags: (p.continuationFragments || []).length,
      unassigned: (p.continuationFragments || []).filter(f => f.unassigned).length,
      edgeReview: p.edgeReview ? { prevPageNo: p.edgeReview.prevPageNo, curPageNo: p.edgeReview.curPageNo,
        applied: p.edgeReview.applied, pending: p.edgeReview.pending } : null })),
    entries: after.map(e => ({
      id: e.id, word: e.word, pageNo: e.pageNo, printedPage: e.printedPage,
      column: e.column, originalOrder: e.originalOrder, order: e.order,
      lessonId: e.lessonId, lessonTitle: e.lessonTitle, partId: e.partId, partTitle: e.partTitle,
      provenance: e.provenance, confirmed: e.confirmed, needsReview: e.needsReview,
      suspectHeadword: !!e.suspectHeadword, headwordVerdict: e.headwordVerdict || '',
      notEntry: !!e.notEntry, invalidMarked: !!e.invalidMarked,
      cleanBatchId: e.cleanBatchId || '', fieldFixStatus: e.fieldFixStatus || '',
      reviewAction: e.reviewAction || '',
      /* 诚实标记必须随候选词库一起导出：62 条里有 3 条拆完 example 仍残留中文，
         导出时若丢掉这个标记，长期使用者会误以为 62 条全部干净。 */
      splitResidual: !!e.splitResidual, splitResidualNote: e.splitResidualNote || '',
      originalFields: e.originalFields || null, correctedFields: e.correctedFields || null,
      phoneticOriginalBook: e.phoneticOriginalBook || '',
      phoneticOriginalBookSource: e.phoneticOriginalBookSource || null,
      phoneticIPA: e.phoneticIPA || '', phoneticIPASource: e.phoneticIPASource || '',
      phoneticIPAMethod: e.phoneticIPAMethod || '', phoneticIPAVariants: e.phoneticIPAVariants || [],
      phoneticIPAStatus: e.phoneticIPAStatus || '',
      preferredPhonetic: tbPreferredPhonetic(e),
      phoneticVariants: e.phoneticVariants || null,
      meaning: e.meaning, phonetic: e.phonetic, pos: e.pos, definition: e.definition,
      example: e.example, exampleTranslation: e.exampleTranslation || '',
      crossPageContinuations: e.crossPageContinuations || null,
      crossPageMerged: !!e.crossPageMerged, crossColumnContinued: !!e.crossColumnContinued,
      fieldIssuesDetected: (tbFieldIssues(e, { siblings: after.filter(x => x.pageNo === e.pageNo) }) || []).map(i => i.type)
    }))
  };
})()`);

if (result.error) { console.error(result); process.exit(1); }
fs.writeFileSync(path.join(ROOT, 'cleaning-readback.json'), JSON.stringify(result, null, 1));
fs.writeFileSync(path.join(ROOT, 'cleaning-batch.json'), JSON.stringify(result.batch, null, 1));
fs.writeFileSync(path.join(ROOT, 'history-before.json'), JSON.stringify(result.histBefore, null, 1));

/* 便携版正式候选词库（可导出/导入/恢复，不依赖浏览器 profile） */
const bank = {
  format: 'evlab-candidate-bank/1',
  generatedAt: new Date().toISOString(),
  source: 'HY新版专四词汇8000.pdf p6–p25 真实扫描 + Gemini 单页识别 + 相邻页边缘复核',
  warning: '全部词条 confirmed=false，属于候选词库；未经用户逐条确认不得视为正式入库。',
  book: { title: result.bookTitle, lessons: [...new Set(result.entries.map(e => e.lessonTitle))] },
  stats: result.stats,
  preservation: {
    originalOCR: '每条词条的 originalFields 保存 7 字段原始快照；页面 geminiRawFull 保存原始模型全文',
    diffs: 'cleaning-batch.json 内每条有 before/after；meta 存储 cleanbatch:example-split-62-v1 可整批撤销/恢复',
    noFabrication: '原书标音仅登记回看原图核对过的 11 条，IPA 仅格式校验不转换；无法可靠取得时留空'
  },
  entries: result.entries,
  pages: result.pages
};
fs.writeFileSync(path.join(ROOT, 'candidate-bank-p6-p25.json'), JSON.stringify(bank, null, 1));

console.log('\n=== CLEAN ===');
console.log('book', result.bookId, result.bookTitle);
console.log('entries', result.entries.length, 'stats', JSON.stringify(result.stats));
console.log('batch applied', result.batch.applied, 'skipped', result.batch.skipped, 'status', result.batch.status);
console.log('dual-track: bookPhonetic', result.dualBook, 'ipa', result.dualIPA, 'ipaEmpty', result.dualEmpty);
console.log('page images saved', result.imageSaved.length, 'failed', (result.imageFailed || []).length);
console.log('stores touched', result.putStores.join(','));
console.log('runtime errors', errors.length, errors.slice(0, 2));
console.log('forbidden untouched', result.forbidden.filter(f => f.cleanBatchId).length);
try { ws.close(); } catch (e) { }
process.exit(0);
