import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const DOWNLOADS = 'E:/Git/english-vocab-lab/test-shots/downloads';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(DOWNLOADS, { recursive: true });
for (const f of fs.readdirSync(DOWNLOADS)) fs.unlinkSync(DOWNLOADS + '/' + f);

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
try {
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOADS.replace(/\//g, '\\'), eventsEnabled: true });
} catch (e) {
  await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DOWNLOADS.replace(/\//g, '\\') });
}
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html#/settings' });
await sleep(2600);

const b64 = fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/text-book.pdf').toString('base64');
const setup = await ev(`(async () => {
  const bin = atob(${JSON.stringify(b64)}); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const f = new File([arr], '归档UI测试.pdf', { type: 'application/pdf' });
  const b = await TB.createBook({ title: '归档UI测试教材' });
  const rec = await TB.saveFile(b.id, f);
  b.files = [{ id: rec.id, name: f.name, size: f.size, addedAt: rec.addedAt }];
  b.lessonStatus = 'headless';
  await TB.saveBook(b);
  return { bookId: b.id };
})()`);

const ui = await ev(`(() => {
  const btn = document.querySelector('#data-archive');
  return { exists: !!btn, text: btn ? btn.textContent.trim() : '', hint: (document.querySelector('#data-archive')?.closest('.card-b')?.querySelector('.hint')?.textContent || '').slice(0, 80) };
})()`);
console.log('UI', JSON.stringify(ui));

const clicked = await ev(`(() => { const b = document.querySelector('#data-archive'); if (!b) return false; b.click(); return true; })()`);
await sleep(600);
const dialog = await ev(`(() => { const ok = document.querySelector('#cf-ok'); return { hasDialog: !!ok, text: ok ? ok.textContent.trim() : '' }; })()`);
console.log('DIALOG', JSON.stringify(dialog));
if (dialog.hasDialog) await ev(`document.querySelector('#cf-ok').click()`);

let files = [];
for (let i = 0; i < 60; i++) {
  await sleep(500);
  files = fs.readdirSync(DOWNLOADS).filter(f => f.endsWith('.zip'));
  if (files.length) break;
}
const info = files.map(f => ({ name: f, size: fs.statSync(DOWNLOADS + '/' + f).size }));
console.log('DOWNLOAD', JSON.stringify(info));

await ev(`(async () => { const b = TB.getBook(${JSON.stringify(setup.bookId)}); if (b) await TB.deleteBook(b.id, { keepMaster: false }); return 1; })()`);
const ok = ui.exists && /完整教材归档/.test(ui.text) && /不含原始扫描 PDF/.test(ui.hint) && dialog.hasDialog && info.length === 1 && info[0].size > 100000;
console.log(ok ? 'PASS 归档按钮与下载' : 'FAIL 归档按钮与下载', JSON.stringify({ ui, dialog, info, errs: errs.slice(0, 3) }));
try { await send('Browser.close'); } catch (e) { }
process.exit(ok ? 0 : 2);
