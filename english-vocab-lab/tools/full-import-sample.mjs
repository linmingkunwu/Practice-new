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
  const es=(await TB.entries(b.id,true)).sort((a,c)=>(c.pageNo-a.pageNo)||((a.order||0)-(c.order||0)));
  const ps=await TB.pages(b.id,true);
  const last=ps.filter(p=>p.ocrStatus==='done').sort((a,c)=>c.pageNo-a.pageNo).slice(0,3).map(p=>({n:p.pageNo,type:p.pageType,c:p.entriesCount,model:(p.siliconflowMeta&&p.siliconflowMeta.model)||''}));
  return {last, sample:es.slice(0,6).map(e=>({p:e.pageNo,w:e.word,ipa:e.phonetic,pos:e.pos,m:e.meaning}))};
 })()`);
 console.log(JSON.stringify(o,null,1)); process.exit(0);
})();
