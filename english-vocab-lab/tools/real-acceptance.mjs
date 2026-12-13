import fs from 'fs';
const PORT = process.env.CDP_PORT || '9601';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(BASE + '/json/list')).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const consoleErrs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const p = pend.get(m.id); pend.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') {
    consoleErrs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  }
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
const real = await ev(`(async () => {
  const buf = await (await fetch(${JSON.stringify(url)})).arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const rows = [];
  for (const n of [1, 2, 4, 6, 10, 50, 350, 400]) {
    const p = await tbReadPage(pdf, n);
    rows.push({ page: n, chars: p.chars, hasText: p.hasText, q: p.textQuality, printed: p.printedPage });
    p.dataUrl = ''; p.thumb = '';
  }
  await pdf.destroy();
  return { pages: pdf.numPages, rows };
})()`);
console.log('REAL', JSON.stringify(real, null, 1));

const b64 = fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/text-book.pdf').toString('base64');
const synth = await ev(`(async () => {
  const bin = atob(${JSON.stringify(b64)}); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const pdf = await pdfjsLib.getDocument({ data: arr }).promise;
  const rows = [];
  for (const n of [1, 2, 3, 4]) {
    const p = await tbReadPage(pdf, n);
    rows.push({ page: n, chars: p.chars, hasText: p.hasText, q: p.textQuality, sample: p.text.slice(0, 100) });
    p.dataUrl = ''; p.thumb = '';
  }
  await pdf.destroy();
  return { pages: pdf.numPages, rows };
})()`);
console.log('SYNTH', JSON.stringify(synth, null, 1));

fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/real-book/quality-probe.json', JSON.stringify({ real, synth, consoleErrs }, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
