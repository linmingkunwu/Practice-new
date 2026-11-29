import fs from 'fs';
const PORT=process.env.CDP_PORT||'9507', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('EVAL: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value};
const results=[]; const check=(n,ok,d='')=>{results.push({name:n,ok:!!ok,detail:String(d).slice(0,600)});console.log(ok?'PASS':'FAIL',n,ok?'':'| '+String(d).slice(0,500))};
await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2600);
const b64=fs.readFileSync('E:/Git/english-vocab-lab/test-fixtures/big-book.pdf').toString('base64');
const out=await ev(`(async()=>{
  const bin=atob(${JSON.stringify(b64)}); const arr=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)arr[i]=bin.charCodeAt(i);
  const f=new File([arr],'big-book.pdf',{type:'application/pdf'});
  const book={id:'book-scale-120',title:'120 页压力教材',publisher:'审计',edition:'1',level:'专四',pageCount:0,stats:{},toc:[],createdAt:Date.now()};
  STATE.textbooks=STATE.textbooks.filter(b=>b.id!==book.id);
  await TB.saveBook(book); STATE.textbooks.push(book);
  const t0=performance.now();
  const r=await tbImportPdf(book,f,{from:1,to:120,onProgress:()=>{}});
  const ms=Math.round(performance.now()-t0);
  const entries=await TB.entries(book.id,true);
  const pages=await TB.pages(book.id,true);
  const lessons=TB.lessons(book);
  const byPage={}; entries.forEach(e=>byPage[e.pageNo]=(byPage[e.pageNo]||0)+1);
  const sample=[1,60,120].map(n=>({p:pages.find(x=>x.pageNo===n)?.printedPage, es:entries.filter(e=>e.pageNo===n).slice(0,3).map(e=>({w:e.word,m:e.meaning,l:e.lessonTitle}))}));
  const est=navigator.storage?.estimate?await navigator.storage.estimate():null;
  location.hash='#/textbooks/'+book.id+'?tab=proofread'; renderRoute();
  const tp0=performance.now(); renderRoute(); const proofMs=Math.round(performance.now()-tp0);
  return {r, ms, pages:pages.length, entries:entries.length, lessons:lessons.length, toc:book.toc.length,
    first:entries[0], last:entries[entries.length-1], byPageKeys:Object.keys(byPage).length,
    maxPerPage:Math.max(...Object.values(byPage)), minPerPage:Math.min(...Object.values(byPage)),
    sample, proofMs, usageMB:est?Math.round(est.usage/1048576):null, dup:entries.length-new Set(entries.map(e=>TB.normalize(e.word))).size};
})()`);
console.log('   SCALE',JSON.stringify(out,null,1).slice(0,2200));
check('120 页 PDF 全部导入', out.pages===120 && out.r.pages===120, JSON.stringify({pages:out.pages,r:out.r}));
check('每页均提取到词条', out.byPageKeys===120 && out.minPerPage>=2, JSON.stringify({byPageKeys:out.byPageKeys,max:out.maxPerPage,min:out.minPerPage}));
check('词条数量达到规模', out.entries>=700, out.entries);
check('正文 Lesson 标题回退成目录', out.lessons>=100, JSON.stringify({lessons:out.lessons,toc:out.toc}));
check('首尾页词条与页码对应', !!(out.first && out.last) && out.first.pageNo===1 && out.last.pageNo===120, JSON.stringify({first:out.first?.pageNo,last:out.last?.pageNo}));
check('词条带 Lesson 归属', !!(out.first.lessonTitle||out.last.lessonTitle) || out.lessons===0, JSON.stringify({first:out.first.lessonTitle,last:out.last.lessonTitle}));
check('无重复词条', out.dup===0, out.dup);
check('导入耗时在可接受范围', out.ms<240000, out.ms+'ms');
check('大教材校对页可渲染', out.proofMs<3000, out.proofMs+'ms');
// cleanup
await ev(`(async()=>{const b=STATE.textbooks.find(x=>x.id==='book-scale-120'); if(b) await TB.deleteBook(b.id); location.hash='#/textbooks'; renderRoute(); return true})()`);
const failed=results.filter(x=>!x.ok);
console.log('\n===== SCALE SUMMARY =====');
console.log('total',results.length,'passed',results.length-failed.length,'failed',failed.length);
for(const f of failed) console.log('FAILED:',f.name,'|',f.detail);
try{await send('Browser.close')}catch(e){}
process.exit(failed.length?2:0);
