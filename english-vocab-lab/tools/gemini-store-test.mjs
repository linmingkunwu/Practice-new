// 真实入库验证：真实 Gemini 识别 p6 → tbSavePageEntries 写入 IndexedDB → 读回校验字段。
// 只用于验证链路，结束后删除测试教材与其词条，不污染用户数据。
import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(BASE + '/json/list')).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (expr, timeoutMs = 180000) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true, timeout: timeoutMs });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(4000);

const key = fs.readFileSync('C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt', 'utf8').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); SETTINGS.geminiModel='gemini-3.5-flash-lite'; 1`);

const b64 = fs.readFileSync('E:/Git/english-vocab-lab/test-shots/real-book/p006.jpg').toString('base64');
await ev(`window.__IMG=''`);
for (let i = 0; i < b64.length; i += 300000) await ev(`window.__IMG += ${JSON.stringify(b64.slice(i, i + 300000))}`);

const out = await ev(`(async () => {
  const r = { steps: [] };
  const book = await TB.createBook({ title: '__gemini_store_probe__', publisher: 'probe' });
  r.bookId = book.id;
  try {
    const dataUrl = 'data:image/jpeg;base64,' + window.__IMG;
    const res = await tbGeminiPage({ pageNo: 6, printedPage: 1, id: 'probe-p6' }, book, dataUrl, { timeoutMs: 120000 });
    r.entryCount = res.parsed.entries.length;
    r.pageType = res.parsed.pageType;
    const saved = await tbSavePageEntries(book, { id: 'probe-page-6', pageNo: 6, printedPage: 1 }, res.parsed.entries, 'gemini', res.parsed.confidence);
    r.savedCount = saved.length;
    const all = (await DB.all('bookentries')).filter(e => e.bookId === book.id);
    r.readBack = all.map(e => ({
      word: e.word, phonetic: e.phonetic, pos: e.pos, meaning: e.meaning,
      column: e.column, order: e.order, pageNo: e.pageNo, printedPage: e.printedPage,
      confidence: e.confidence, needsReview: e.needsReview, confirmed: e.confirmed,
      provenance: e.provenance, hasDerivatives: !!e.derivatives
    }));
    r.ok = all.length === res.parsed.entries.length
      && all.every(e => e.word && e.provenance === 'gemini' && e.confirmed === false);
  } finally {
    // 清理探针数据
    const ents = (await DB.all('bookentries')).filter(e => e.bookId === book.id);
    if (ents.length) await TB.deleteEntries(ents.map(e => e.id));
    await DB.del('textbooks', book.id);
    STATE.textbooks = STATE.textbooks.filter(b => b.id !== book.id);
    r.cleaned = { entries: ents.length, book: true };
  }
  return r;
})()`, 240000);

console.log('pageType=', out.pageType, 'entries=', out.entryCount, 'saved=', out.savedCount, 'OK=', out.ok);
for (const e of (out.readBack || [])) {
  console.log(`  [${e.column}] ${String(e.word).padEnd(14)} ${String(e.phonetic).padEnd(20)} ${String(e.pos).padEnd(6)} ${String(e.meaning).slice(0, 26).padEnd(28)} conf=${e.confidence} nr=${e.needsReview} src=${e.provenance}`);
}
console.log('cleanup:', JSON.stringify(out.cleaned));

fs.mkdirSync('E:/Git/english-vocab-lab/test-shots/gemini-raw', { recursive: true });
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/gemini-raw/store-test.json', JSON.stringify(out, null, 1));
await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);
try { await send('Browser.close'); } catch (e) { }
process.exit(out.ok ? 0 : 2);
