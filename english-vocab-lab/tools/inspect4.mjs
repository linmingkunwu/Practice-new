import fs from 'fs';
const PORT=process.env.CDP_PORT||'9509', BASE=`http://127.0.0.1:${PORT}`;
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
await send('Runtime.enable');
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value};
const b64=fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/big-book-4.pdf').toString('base64');
const out=await ev(`(async()=>{
  const bin=atob(${JSON.stringify(b64)}); const arr=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const f=new File([arr],'b4.pdf',{type:'application/pdf'});
  const book={id:'book-scale-4',title:'4页版式测试',level:'专四',toc:[],stats:{},files:[],createdAt:Date.now()};
  STATE.textbooks=STATE.textbooks.filter(b=>b.id!=='book-scale-4'); await TB.saveBook(book); STATE.textbooks.push(book);
  const r=await tbImportPdf(book,f,{from:1,to:4,onProgress:()=>{}});
  const ps=await TB.pages('book-scale-4',true); const es=await TB.entries('book-scale-4',true);
  const p1=ps[0];
  return {r, entries:es.length, words:es.map(e=>({w:e.word,m:e.meaning,p:e.pageNo,o:e.order})),
    lines:(p1.lines||[]).slice(0,30).map(l=>({t:l.text,x:Math.round(l.x),y:Math.round(l.y),w:Math.round(l.width)})),
    toc:book.toc.map(t=>({t:t.title,p:t.startPage}))};
})()`);
console.log(JSON.stringify(out,null,1).slice(0,7000));
try{await send('Browser.close')}catch(e){}
process.exit(0);
