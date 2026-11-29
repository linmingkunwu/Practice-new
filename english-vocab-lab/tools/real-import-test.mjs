import fs from 'fs';
const PORT = process.env.CDP_PORT || '9601';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(BASE + '/json/list')).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const p = pend.get(m.id); pend.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pend.set(i, { resolve, reject });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(3200);
await ev(`(() => { if (typeof ensurePdfWorker === 'function') ensurePdfWorker(); return 1; })()`);
const url = 'http://127.0.0.1:8791/' + encodeURIComponent('HY新版专四词汇8000.pdf');
const out = await ev(`(async () => {
  const buf = await (await fetch(${JSON.stringify(url)})).arrayBuffer();
  const file = new File([buf], 'HY新版专四词汇8000.pdf', { type: 'application/pdf' });
  const book = await TB.createBook({ title: '真实教材验收-临时' });
  const t0 = performance.now();
  let r, err = '';
  try { r = await tbImportPdf(book, file, { from: 1, to: 6 }); }
  catch (e) { err = String(e.message || e); }
  const ms = Math.round(performance.now() - t0);
  const pages = await TB.pages(book.id, true);
  const entries = await TB.entries(book.id, true);
  const files = await TB.files(book.id);
  const result = {
    import: r || null, error: err, elapsedMs: ms, fileBytes: file.size,
    book: { textLayerStatus: book.textLayerStatus, lessonStatus: book.lessonStatus, toc: (book.toc || []).length, stats: book.stats },
    pages: pages.map(p => ({ pageNo: p.pageNo, hasText: p.hasText, ocrStatus: p.ocrStatus, confidence: p.confidence, entriesCount: p.entriesCount, chars: p.chars, isToc: p.isToc, q: p.textQuality })),
    entries: entries.length,
    files: files.map(f => ({ name: f.name, size: f.size, type: f.type }))
  };
  await TB.deleteBook(book.id, { keepMaster: false });
  result.cleanup = { deletedFiles: (await TB.files(book.id)).length === 0 };
  return result;
})()`);
console.log(JSON.stringify({ out, errs }, null, 1));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/real-book/import-probe.json', JSON.stringify({ out, errs }, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
