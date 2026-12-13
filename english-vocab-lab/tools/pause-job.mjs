const PORT=9501;
(async()=>{
 const list=await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
 const page=list.find(x=>x.type==='page'); const ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let id=0,pend=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
 const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
 const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const before=await ev(`(()=>({busy:!!TB_RUNTIME.busy,msg:TB_RUNTIME.message,cur:(STATE.bookjobs||[]).filter(j=>j.status==='running').map(j=>({p:j.processed,t:j.total,cur:j.currentPage}))}))()`);
 await ev(`(()=>{TB_RUNTIME.cancelled=true;return true})()`);
 console.log(JSON.stringify({before, cancelled:true}));
 process.exit(0);
})();
