import fs from 'fs';
const PORT=process.env.CDP_PORT||'9517', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map(); const errs=[];
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)} else if(m.method==='Runtime.exceptionThrown') errs.push(m.params.exceptionDetails?.exception?.description||m.params.exceptionDetails?.text)};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
await send('Runtime.enable'); await send('Network.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2600);
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('EVAL: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value};
const b64=fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/text-book.pdf').toString('base64');
const lib=await ev(`({has:!!window.pdfjsLib, ver:window.pdfjsLib&&window.pdfjsLib.version, worker:window.pdfjsLib&&window.pdfjsLib.GlobalWorkerOptions.workerSrc.slice(0,20), b64:!!window.__PDF_WORKER_B64})`);
console.log('   LIB',JSON.stringify(lib));
await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
const out=await ev(`(async()=>{
  const bin=atob(${JSON.stringify(b64)}); const arr=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const f=new File([arr],'offline.pdf',{type:'application/pdf'});
  const doc=await tbOpenPdf(f); const n=doc.numPages; await doc.destroy();
  const pages=await loadPdfPages(f);
  return {n, rendered:pages.length, worker:window.pdfjsLib.GlobalWorkerOptions.workerSrc.slice(0,12), first:pages[0]?.dataUrl.slice(0,22)};
})()`);
console.log('   OFFLINE',JSON.stringify(out));
await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
const ok=lib.has && lib.b64 && (out.worker.startsWith('blob:') || out.worker.startsWith('data:')) && out.n===4 && out.rendered===4 && out.first.startsWith('data:image/jpeg') && errs.length===0;
console.log(ok?'PASS 离线 PDF 解析与渲染':'FAIL 离线 PDF', errs.slice(0,3));
try{await send('Browser.close')}catch(e){}
process.exit(ok?0:2);
