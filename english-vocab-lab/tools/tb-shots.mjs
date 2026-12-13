import fs from 'fs';
const PORT = process.env.CDP_PORT || '9289';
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
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1050, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: URL }); await sleep(2800);
const books = await ev(`STATE.textbooks.map(b=>({id:b.id,title:b.title,stats:b.stats}))`);
console.log(books.map(b => b.title + ' ' + b.stats.pages + 'p ' + b.stats.entries + 'e'));
const text = books.find(b => b.title.includes('专四'));
const image = books.find(b => b.title.includes('专八'));
await ev(`location.hash='#/textbooks'`); await sleep(600); await shot('tb-01-center');
for (const [tab, name] of [['overview', 'tb-02-overview'], ['toc', 'tb-03-toc'], ['pages', 'tb-04-pages'], ['proofread', 'tb-05-proofread'], ['study', 'tb-06-study']]) {
  await ev(`location.hash='#/textbooks/${text.id}?tab=${tab}'`); await sleep(800); await shot(name);
}
await ev(`location.hash='#/textbooks/${image.id}?tab=pages'`); await sleep(800); await shot('tb-07-image-pages');
// dictation setup with textbook source
await ev(`sessionStorage.setItem('evlab.dict.options', JSON.stringify({mode:'en',source:'textbook',textbookId:${JSON.stringify(text.id)},tbOrder:'original',count:30,accent:'us',rate:0.9,repeat:1,autoNext:true,hint:false,shuffle:false,seconds:120,tbLessonIds:[],tbMistakeWordIds:[]}))`);
await ev(`location.hash='#/dictation'`); await sleep(700); await shot('tb-08-dictation');
console.log('done');
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
