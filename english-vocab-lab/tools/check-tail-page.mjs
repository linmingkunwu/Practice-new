const PORT=9501;
(async()=>{
 const list=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
 const page=list.find(x=>x.type==='page'); const ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let id=0,pend=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
 const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
 const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const o=await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
  const ps=(await TB.pages(b.id,true)).filter(p=>p.ocrStatus==='done').sort((a,c)=>c.pageNo-a.pageNo).slice(0,4);
  const es=await TB.entries(b.id,true);
  return ps.map(p=>{
    const list=es.filter(e=>e.pageNo===p.pageNo);
    const dup=list.filter(e=>String(e.definition||'').replace(/\\s/g,'')===String(e.meaning||'').replace(/\\s/g,'')).length;
    return {n:p.pageNo,c:p.entriesCount,type:p.pageType,dupDef:dup,ms:p.siliconflowMeta&&p.siliconflowMeta.elapsedMs,
      sample:list.slice(0,2).map(e=>({w:e.word,m:e.meaning,d:(e.definition||'').slice(0,50)}))};
  });
 })()`);
 console.log(JSON.stringify(o,null,1)); process.exit(0);
})();
