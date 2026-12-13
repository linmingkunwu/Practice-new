import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9834, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MODE=(process.argv.find(x=>x.startsWith('--mode='))||'--mode=dry').split('=')[1];
const OUT='E:/Git/english-vocab-lab/p1/p1-abandon-dupes-snapshot-2026-12-13.json';
async function RUN(apply){
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);
  const all=es.filter(e=>String(e.word||'').toLowerCase()==='abandon').sort((a,b)=>(a.order||0)-(b.order||0));
  const keep=all.find(e=>e.pageNo===9)||all[0];
  const dups=all.filter(e=>e!==keep);
  const master=STATE.words.find(w=>w.id===keep.masterWordId);
  const before={entries:B.stats.entries,confirmed:B.stats.confirmed,masterSources:master?master.sources.length:0,total:es.length};
  const rows=dups.map(e=>({entry:JSON.parse(JSON.stringify(e)),pageNo:e.pageNo,lesson:e.lessonTitle||''}));
  if(apply){
    for(const e of dups){ await TB.removeSource(e.masterWordId,e.id); await DB.del('bookentries',e.id); }
    B.stats.entries=Math.max(0,(B.stats.entries||0)-dups.length);
    B.stats.confirmed=Math.max(0,(B.stats.confirmed||0)-dups.length);
    await TB.saveBook(B);
    await DB.put('meta',{id:'delabandon2:'+Date.now().toString(36),at:Date.now(),by:'assistant',note:'删除 abandon 重影（同词同义、非原页词条），保留 P9 正条',pages:dups.map(e=>e.pageNo),ids:dups.map(e=>e.id),before,rows});
    TB.invalidate(B.id);
  }
  const afterMaster=STATE.words.find(w=>w.id===keep.masterWordId);
  return {apply:!!apply,keep:{p:keep.pageNo,id:keep.id},deleted:dups.length,pages:dups.map(e=>e.pageNo),before,rows,after:{total:apply?es.length-dups.length:es.length,entries:B.stats.entries,confirmed:B.stats.confirmed,masterSources:afterMaster?afterMaster.sources.length:0}};
}
(async()=>{const c=spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
try{for(let i=0;i<120;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break}catch(e){}await sleep(300)}
const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const pg=l.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||l.find(x=>x.type==='page');
const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let id=0;const pend=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async(x,t=300000)=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const apply=MODE==='apply';
const out=await ev(`(${RUN.toString()})(${apply})`,300000);
if(apply){
  const det=await ev(`(async()=>{const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];const es=await TB.entries(B.id,true);return {abandon:es.filter(e=>String(e.word||'').toLowerCase()==='abandon').length,total:es.length};})()`);
  out.verify=det;
  fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
}
if(!apply && out.rows){ fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),keep:out.keep,before:out.before,rows:out.rows},null,1)); }
console.log(JSON.stringify({...out,rows:undefined},null,1));process.exit(0);}finally{c.kill();}})();
