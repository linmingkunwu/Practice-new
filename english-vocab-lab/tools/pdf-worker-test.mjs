import fs from 'fs';
const PORT=process.env.CDP_PORT||'9521', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map(); const logs=[]; const exc=[];
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)} else if(m.method==='Log.entryAdded'&&m.params.entry.level==='error') logs.push(m.params.entry.text); else if(m.method==='Runtime.exceptionThrown') exc.push(m.params.exceptionDetails?.exception?.description||m.params.exceptionDetails?.text)};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
await send('Runtime.enable'); await send('Log.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2600);
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) return {err:r.exceptionDetails.exception?.description||r.exceptionDetails.text}; return r.result.value};
const b64=fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/text-book.pdf').toString('base64');
const pageExpr=(mode)=>`(async()=>{
  const bin=atob(${JSON.stringify(b64)}); const arr=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const lib=window.pdfjsLib;
  if(${JSON.stringify(mode)}==='empty') lib.GlobalWorkerOptions.workerSrc='';
  if(${JSON.stringify(mode)}==='blob'){ ensurePdfWorker(); lib.GlobalWorkerOptions.workerSrc=window.__pdfWorkerUrl||''; }
  if(${JSON.stringify(mode)}==='data'){ lib.GlobalWorkerOptions.workerSrc='data:text/javascript;base64,'+window.__PDF_WORKER_B64; }
  try{ const doc=await lib.getDocument({data:arr}).promise; const n=doc.numPages; await doc.destroy(); return {ok:true,n,src:String(lib.GlobalWorkerOptions.workerSrc).slice(0,30)}; }
  catch(e){ return {ok:false,msg:e.message}; }
})()`;
logs.length=0; exc.length=0;
console.log('EMPTY',JSON.stringify(await ev(pageExpr('empty'))), logs.slice(0,3), exc.slice(0,2));
await send('Page.reload',{}); await sleep(2600);
logs.length=0; exc.length=0;
console.log('BLOB',JSON.stringify(await ev(pageExpr('blob'))), logs.slice(0,3), exc.slice(0,2));
await send('Page.reload',{}); await sleep(2600);
logs.length=0; exc.length=0;
console.log('DATA',JSON.stringify(await ev(pageExpr('data'))), logs.slice(0,3), exc.slice(0,2));
try{await send('Browser.close')}catch(e){}
process.exit(0);
