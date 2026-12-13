const PORT=process.env.CDP_PORT||'9508', BASE=`http://127.0.0.1:${PORT}`;
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
await send('Runtime.enable');
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value};
const out=await ev(`(async()=>{
  const b=TB.getBook('book-scale-120');
  const es=await TB.entries('book-scale-120',true);
  const ps=await TB.pages('book-scale-120',true);
  const bad=[];
  for(const store of ['textbooks','bookpages','bookimages','bookentries','bookjobs','bookfiles']){
    const all=await DB.all(store);
    all.forEach(x=>{ if(x.id==null || (typeof x.id!=='string'&&typeof x.id!=='number')) bad.push({store,id:x.id,keys:Object.keys(x).slice(0,8)}); });
  }
  const words=es.map(e=>e.word);
  const counts={}; words.forEach(w=>counts[w]=(counts[w]||0)+1);
  const dup=Object.entries(counts).filter(([k,v])=>v>1).slice(0,12);
  return {book:!!b, entries:es.length, pages:ps.length, sample:es.slice(0,12).map(e=>({w:e.word,m:e.meaning,p:e.pageNo,o:e.order,l:e.lessonTitle})),
    dup, bad, files:(await TB.files('book-scale-120')).map(f=>({id:f.id,name:f.name})),
    lines:(ps[0]?.lines||[]).slice(0,24).map(l=>({t:l.text,x:Math.round(l.x),y:Math.round(l.y),w:Math.round(l.width)})),
    printed:ps[0]?.printedPage};
})()`);
console.log(JSON.stringify(out,null,1).slice(0,6000));
try{await send('Browser.close')}catch(e){}
process.exit(0);
