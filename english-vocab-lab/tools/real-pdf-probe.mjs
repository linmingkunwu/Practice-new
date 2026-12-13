import fs from 'fs';
const PORT = process.env.CDP_PORT || '9601';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const list = await (await fetch(BASE + '/json/list')).json();
const page = list.find((t) => t.type === 'page');
if (!page) { console.error('no page target'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const p = pend.get(m.id); pend.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const i = ++id; pend.set(i, { resolve, reject });
  ws.send(JSON.stringify({ id: i, method, params }));
});

await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(3200);

const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};

const lib = await ev(`({ has: !!window.pdfjsLib, ver: window.pdfjsLib && window.pdfjsLib.version, worker: (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions.workerSrc || '').slice(0, 24), readPage: typeof tbReadPage })`);
console.log('LIB', JSON.stringify(lib));

const worker = await ev(`(() => {
  try { if (typeof ensurePdfWorker === 'function' && ensurePdfWorker()) return 'ensurePdfWorker'; } catch (e) { }
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc && window.__PDF_WORKER_B64) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'data:text/javascript;base64,' + window.__PDF_WORKER_B64;
    return 'manual-data-url';
  }
  return pdfjsLib.GlobalWorkerOptions.workerSrc ? 'pre-set' : 'none';
})()`);
console.log('WORKER', worker);

const url = 'http://127.0.0.1:8791/' + encodeURIComponent('HY新版专四词汇8000.pdf');
const out = await ev(`(async () => {
  const t0 = performance.now();
  const res = await fetch(${JSON.stringify(url)});
  const buf = await res.arrayBuffer();
  const tFetch = Math.round(performance.now() - t0);
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const probes = [];
  for (const n of [1, 2, 4, 6, 10, 50, 350]) {
    const t1 = performance.now();
    const p = await tbReadPage(pdf, n);
    probes.push({
      page: n, chars: p.chars, hasText: p.hasText, printed: p.printedPage,
      lines: p.lines.length, ms: Math.round(performance.now() - t1),
      text: p.text.slice(0, 240)
    });
    p.dataUrl = ''; p.thumb = '';
  }
  const nPages = pdf.numPages;
  await pdf.destroy();
  return { nPages, bytes: buf.byteLength, tFetch, probes };
})()`);
console.log(JSON.stringify(out, null, 1));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/real-book/pdfjs-probe.json', JSON.stringify(out, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
