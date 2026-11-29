import fs from 'fs';
const PORT = process.env.CDP_PORT || '9303';
const BASE = `http://127.0.0.1:${PORT}`;
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); fs.writeFileSync(`E:/Git/english-vocab-lab/test-shots/${name}.png`, Buffer.from(r.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL }); await sleep(2800);
const b = await ev(`(()=>{const b=STATE.textbooks.find(x=>x.title.includes('专四'));return b?{id:b.id}:null})()`);
if (b) {
  await ev(`location.hash='#/textbooks/${b.id}?tab=proofread'`); await sleep(1000);
  await ev(`document.querySelector('[data-proof-edit]')?.click()`); await sleep(700);
  await shot('tb-09-entry-editor');
  await ev(`document.querySelector('[data-modal-close]')?.click()`); await sleep(200);
}
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await ev(`location.hash='#/textbooks'`); await sleep(900);
await shot('tb-10-mobile-center');
if (b) {
  await ev(`location.hash='#/textbooks/${b.id}?tab=pages'`); await sleep(900);
  await shot('tb-11-mobile-pages');
}
console.log('shots done');
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
