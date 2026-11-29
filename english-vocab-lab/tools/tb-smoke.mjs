import fs from 'fs';
const PORT = process.env.CDP_PORT || '9280';
const BASE = `http://127.0.0.1:${PORT}`;
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push(m.params.entry.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL }); await sleep(2600);
console.log('title', await ev('document.title'));
console.log('nav', await ev("document.querySelectorAll('.nav-item[data-route]').length"));
console.log('textbooks', await ev('STATE.textbooks.length'));
console.log('dbver', await ev('DB.db?.version'));
await ev(`location.hash='#/textbooks'`); await sleep(600);
console.log('center title', await ev("document.querySelector('.page-title')?.textContent"));
console.log('add buttons', await ev("document.querySelectorAll('[data-tb-new]').length"));
console.log('content text', (await ev("document.querySelector('#content')?.innerText") || '').slice(0, 500));
console.log('errors', errs.slice(0, 5));
const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.mkdirSync('E:/Git/english-vocab-lab/test-shots', { recursive: true });
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/tb-center-empty.png', Buffer.from(shot.data, 'base64'));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
