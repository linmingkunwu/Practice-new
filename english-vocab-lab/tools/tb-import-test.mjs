import fs from 'fs';
const PORT = process.env.CDP_PORT || '9281';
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
await send('Page.navigate', { url: URL }); await sleep(2500);
const b64 = fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/text-book.pdf').toString('base64');
const out = await ev(`(async()=>{
  const bin=atob(${JSON.stringify(b64)}); const arr=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) arr[i]=bin.charCodeAt(i);
  const file=new File([arr],'text-book.pdf',{type:'application/pdf'});
  const book=await TB.createBook({title:'专四测试教材',publisher:'华研外语',edition:'2024',level:'专四'});
  const r=await tbImportPdf(book,file,{from:1,to:4,onProgress:()=>{}});
  const pages=await TB.pages(book.id,true);
  const entries=await TB.entries(book.id,true);
  return {bookId:book.id, result:r, pages:pages.map(p=>({no:p.pageNo,text:p.hasText,chars:p.chars,toc:p.isToc,entries:p.entriesCount,printed:p.printedPage})),
    toc:book.toc, entries:entries.map(e=>({word:e.word,order:e.order,page:e.pageNo,lesson:e.lessonTitle,ipa:e.phonetic,pos:e.pos,meaning:e.meaning})),
    stats:book.stats};
})()`);
console.log('RESULT', JSON.stringify(out.result));
console.log('PAGES', JSON.stringify(out.pages));
console.log('TOC', JSON.stringify(out.toc));
console.log('WORDS', out.entries.map(e=>`${e.page}:${e.order}:${e.word}=${e.meaning}`).join('\n'));
console.log('STATS', JSON.stringify(out.stats));
console.log('ERRORS', errs.slice(0,5));
console.log('errors', errs.slice(0,5));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
