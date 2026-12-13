import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9543, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-cog-cleanup-2026-11-26.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4000);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const o=await ev(`(async()=>{
 const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
 const before={words:(STATE.words||[]).length,studyDefault:(await TB.studyEntries(b.id)).length,studyCog:(await TB.studyEntries(b.id,{includeCognitive:true})).length};
 const es=await TB.entries(b.id,true);
 const targets=es.filter(e=>e.pageNo===407&&(e.order===4070026||e.word==='n.'));
 const snap=targets.map(e=>JSON.parse(JSON.stringify(e)));
 const log={id:'p1cleanup:'+Date.now().toString(36),at:Date.now(),by:'user-approved',reason:'删除 2 条垃圾词头（短语栏内容 / 词性标记）',entries:snap,removedMasters:[]};
 for(const e of targets){
   if(e.masterWordId){ try{ await TB.removeSource(e.masterWordId,e.id); log.removedMasters.push({word:e.word,master:e.masterWordId}); }catch(err){} }
 }
 await TB.deleteEntries(targets.map(e=>e.id));
 await DB.put('meta',log);
 await TB.recount(b);
 const after={words:(STATE.words||[]).length,studyDefault:(await TB.studyEntries(b.id)).length,studyCog:(await TB.studyEntries(b.id,{includeCognitive:true})).length,
   cogEntries:(await TB.entries(b.id,true)).filter(e=>e.vocabularyLayer==='cognitive').length};
 return {deleted:snap.map(e=>({page:e.pageNo,order:e.order,word:e.word,pos:e.pos,meaning:e.meaning,master:e.masterWordId||''})),logId:log.id,before,after};
})()`);
console.log(JSON.stringify(o,null,1));fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...o},null,1));
try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
