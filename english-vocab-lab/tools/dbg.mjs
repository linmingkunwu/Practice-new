const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(BASE + '/json/list')).json();
console.log('TARGETS', list.map(t => ({ type: t.type, url: (t.url || '').slice(0, 60) })));
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return { __err: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html#/settings' });
await sleep(5000);
console.log('href', await ev('location.href'));
console.log('ready', await ev('document.readyState'));
console.log('appHTMLlen', await ev("(document.querySelector('#app')||{}).innerHTML ? document.querySelector('#app').innerHTML.length : -1"));
console.log('typeof tbOcrPrompt', await ev('typeof tbOcrPrompt'));
console.log('typeof renderRoute', await ev('typeof renderRoute'));
console.log('promptLen', await ev("typeof tbOcrPrompt==='function'?tbOcrPrompt().length:-1"));
console.log('hasBtn', await ev("!!document.querySelector('#ocr-gemini-test')"));
console.log('bodyHead', await ev("document.body.innerHTML.slice(0,200)"));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
