import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9531, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-library-snapshot-2026-11-26.json';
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
 const es=await TB.entries(b.id,true); const words=STATE.words||[];
 const orphans=words.filter(w=>!(w.sources||[]).length).map(w=>({word:w.word,origin:w.origin}));
 return {at:new Date().toISOString(),bookId:b.id,words,entries:es.map(e=>({id:e.id,pageNo:e.pageNo,word:e.word,confirmed:e.confirmed,masterWordId:e.masterWordId||'',reviewStatus:e.reviewStatus||null,bulkImport:!!e.bulkImport,needsReview:!!e.needsReview})),orphans};
})()`);
fs.writeFileSync(OUT,JSON.stringify(o));
console.log(JSON.stringify({ok:true,bytes:fs.statSync(OUT).size,words:o.words.length,entries:o.entries.length,orphans:o.orphans},null,1));
try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
