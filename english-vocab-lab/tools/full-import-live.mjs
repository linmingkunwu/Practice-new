const PORT = Number(process.env.CDP_PORT || 9501);
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const o = await ev(`(async()=>{
    const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
    const ps=await TB.pages(b.id,true); const es=await TB.entries(b.id,true);
    const by={}; ps.forEach(p=>{by[p.ocrStatus]=(by[p.ocrStatus]||0)+1});
    const running=(STATE.bookjobs||[]).filter(j=>j.bookId===b.id&&j.status==='running').map(j=>({p:j.processed,t:j.total,ok:j.success,f:j.failed,cur:j.currentPage}));
    const sf=ps.filter(p=>p.ocrMethod==='siliconflow');
    const models={}; sf.forEach(p=>{const m=(p.siliconflowMeta&&p.siliconflowMeta.model)||'?';models[m]=(models[m]||0)+1});
    const budget=(()=>{try{return OcrBudget.status();}catch(e){return null}})();
    return {pages:ps.length,entries:es.length,byStatus:by,models,budget,running};
  })()`);
  console.log(JSON.stringify(o, null, 1));
  try { ws.close(); } catch (e) { }
  process.exit(0);
})();
