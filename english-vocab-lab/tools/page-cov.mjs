// 全书页覆盖校验：页序号范围、每页条数、verified 状态
import { spawn } from 'child_process';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9820, PROFILE = 'E:/Git/english-vocab-lab/p-full-import';
const APP = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch (e) { } await sleep(300); }
    const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg = l.find(x => x.type === 'page' && /English-Vocabulary-Lab/.test(x.url)) || l.find(x => x.type === 'page');
    const ws = new WebSocket(pg.webSocketDebuggerUrl); await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); } };
    const send = (me, pa = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method: me, params: pa })); });
    const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    await send('Runtime.enable'); await send('Page.navigate', { url: APP }); await sleep(4500);
    for (let i = 0; i < 60; i++) { const ok = await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`); if (ok) break; await sleep(500); }
    const out = await ev(`(async()=>{
      const B=STATE.textbooks.filter(x=>(x.title||"").includes("整本导入"))[0]||STATE.textbooks[0];
      const es=await TB.entries(B.id,true);
      const ps=await TB.pages(B.id,true);
      const per={};for(const e of es){per[e.pageNo]=(per[e.pageNo]||0)+1;}
      const unv=es.filter(e=>e.reviewStatus!=="verified").map(e=>e.pageNo+"|"+e.word);
      const pageNos=Object.keys(per).map(Number).sort((a,b)=>a-b);
      const lowPages=pageNos.filter(n=>n<6).map(n=>n+":"+per[n]);
      const totalPages=ps.length;
      const emptyPages=ps.map(p=>p.pageNo).filter(n=>!per[n]);
      return {total:es.length,totalPages,minPage:Math.min(...pageNos),maxPage:Math.max(...pageNos),pagesWithEntries:pageNos.length,lowPages,unverifiedCount:unv.length,unverified:unv.slice(0,20),emptyPageCount:emptyPages.length,emptyPagesRange:[Math.min(...emptyPages),Math.max(...emptyPages)]};
    })()`, 300000);
    console.log(JSON.stringify(out, null, 1));
    process.exit(0);
  } finally { chrome.kill(); }
})();
