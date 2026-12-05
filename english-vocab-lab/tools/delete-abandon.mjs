import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9624, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-delete-abandon-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function DEL(payload){
  const {bookId,tag}=payload;
  const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);
  const target=es.filter(e=>e.pageNo===209&&String(e.word).toLowerCase()==='abandon');
  const war=STATE.words.find(w=>w.word.toLowerCase()==='abandon');
  const before={entries:es.length,words:STATE.words.length,abandonSources:war?(war.sources||[]).length:0};
  const snap=target.map(e=>JSON.parse(JSON.stringify(e)));
  const removed=[];
  for(const e of target){
    const wid=e.masterWordId;
    if(wid){ try{ await TB.removeSource(wid,e.id); }catch(err){} }
    removed.push({id:e.id,pageNo:e.pageNo,word:e.word,master:wid||'',meaning:e.meaning});
  }
  if(target.length) await TB.deleteEntries(target.map(e=>e.id));
  const ps=await TB.pages(B.id,true);
  const p=ps.find(x=>x.pageNo===209);
  if(p){ p.entriesCount=(await TB.entries(B.id,true)).filter(e=>e.pageNo===209).length; p.updatedAt=Date.now(); await TB.savePage(p); }
  await TB.recount(B);
  const after=await TB.entries(B.id,true);
  const war2=STATE.words.find(w=>w.word.toLowerCase()==='abandon');
  const out={tag,before,removed,after:{entries:after.length,words:STATE.words.length,abandonSources:war2?(war2.sources||[]).length:0},
    page209:p?p.entriesCount:null,openIssues:after.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open').length,0),
    blocking:after.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open'&&i.severity==='blocking').length,0)};
  await DB.put('meta',{id:'delabandon:'+tag,at:Date.now(),by:'assistant',note:'删除 p209 abandon 幻觉词条（原页不存在）',snapshot:snap});
  return out;
}
(async()=>{
  const chrome=spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
  try{
    for(let i=0;i<120;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break;}catch(e){}await sleep(300);}
    const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg=l.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||l.find(x=>x.type==='page');
    const ws=new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
    let id=0;const pend=new Map();
    ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}};
    const send=(me,pa={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method:me,params:pa}));});
    const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
    await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
    for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500);}
    const bookId=await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0].id`);
    const tag='ab-'+Date.now().toString(36);
    const out=await ev(`(${DEL.toString()})(${JSON.stringify({bookId,tag})})`,300000);
    fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
    console.log(JSON.stringify(out,null,1));
    process.exit(0);
  }finally{chrome.kill();}
})();
