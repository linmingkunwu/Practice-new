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
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(3200);
const b64 = fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/text-book.pdf').toString('base64');
const out = await ev(`(async () => {
  const bin = atob(${JSON.stringify(b64)}); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const pdfFile = new File([arr], '测试教材 扫描版.pdf', { type: 'application/pdf' });
  const book = await TB.createBook({ title: '归档测试教材' });
  const rec = await TB.saveFile(book.id, pdfFile);
  book.files = [{ id: rec.id, name: pdfFile.name, size: pdfFile.size, addedAt: rec.addedAt }];
  book.lessonStatus = 'headings';
  book.toc = [
    { id: 'toc-a', type: 'part', title: 'Part I 测试', number: 'I', startPage: 1, endPage: 4, order: 1 },
    { id: 'toc-b', type: 'lesson', title: 'Lesson 1 测试课', number: '1', startPage: 1, endPage: 2, partId: 'toc-a', order: 2 }
  ];
  await TB.saveBook(book);
  const payload = await buildBackupPayload(false);
  const manifest = {
    app: 'English Vocabulary Lab', archiveVersion: 1,
    counts: { textbooks: 1, originalPdfs: 1 },
    textbooks: [{ id: book.id, title: book.title, lessonStatus: book.lessonStatus, lessons: 1, parts: 1 }],
    originalPdfs: [{ name: pdfFile.name, size: pdfFile.size, path: 'original/测试教材 扫描版.pdf' }]
  };
  const zip = await buildZip([
    { name: 'manifest.json', blob: new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' }) },
    { name: 'backup.json', blob: new Blob([JSON.stringify(payload)], { type: 'application/json' }) },
    { name: 'README.txt', blob: new Blob(['English Vocabulary Lab 完整教材归档'], { type: 'text/plain;charset=utf-8' }) },
    { name: 'original/测试教材 扫描版.pdf', blob: pdfFile }
  ]);
  const b = await zip.arrayBuffer(); const u8 = new Uint8Array(b);
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  const zipB64 = btoa(s);
  const rbuf = await (await fetch('http://127.0.0.1:8791/' + encodeURIComponent('HY新版专四词汇8000.pdf'))).arrayBuffer();
  const big = new Blob([rbuf]);
  const t0 = performance.now(); const crc = await zipCrc32(big); const crcMs = Math.round(performance.now() - t0);
  await TB.deleteBook(book.id, { keepMaster: false });
  return { zipB64, zipSize: zip.size, crc, crcMs, bigSize: big.size, filesAfter: (await TB.files(book.id)).length, libros: (payload.textbooks || []).length };
})()`);
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/real-book/archive-test.zip', Buffer.from(out.zipB64, 'base64'));
console.log(JSON.stringify({ zipSize: out.zipSize, crc: out.crc, crcMs: out.crcMs, bigSize: out.bigSize, filesAfter: out.filesAfter, libros: out.libros, errs }, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
