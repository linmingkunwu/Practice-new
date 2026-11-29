import fs from 'fs';
const BASE = 'http://127.0.0.1:9223';
const FILE_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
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
  if (r.exceptionDetails) return { ERROR: r.exceptionDetails.exception?.description || r.exceptionDetails.text };
  return r.result.value;
};
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Page.navigate', { url: FILE_URL });
await sleep(2200);
console.log('loaded', await ev('STATE.loaded'));
await ev(`sessionStorage.setItem('evlab.dict.options', JSON.stringify({mode:'zh',source:'all',count:5,accent:'us',rate:0.9,repeat:1,autoNext:false,hint:false,shuffle:false,seconds:120}))`);
await ev(`location.hash='#/dictation'`); await sleep(500);
console.log('setup?', await ev(`!!document.querySelector('#dict-start')`));
console.log('clicked', await ev(`(()=>{const b=document.querySelector('#dict-start'); if(!b)return 'none'; b.click(); return 'ok'})()`));
await sleep(900);
console.log('DICT', await ev(`DICT && {stage:DICT.stage, idx:DICT.idx, mode:DICT.mode, len:DICT.items.length}`));
console.log('input?', await ev(`!!document.querySelector('#dict-input')`));
console.log('page-title', await ev(`document.querySelector('.page-title')?.textContent`));
console.log('content-text', (await ev(`document.querySelector('#content')?.innerText`) || '').slice(0, 700));
console.log('content-html', (await ev(`document.querySelector('#content')?.innerHTML`) || '').slice(0, 700));
console.log('errs', errs);
ws.close(); process.exit(0);
