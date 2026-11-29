import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9517, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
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
 const ps=await TB.pages(b.id,true); const es=await TB.entries(b.id,true);
 const methods={}; const models={}; let ms=0;
 ps.forEach(p=>{methods[p.ocrMethod||'?']=(methods[p.ocrMethod||'?']||0)+1;
   const m=(p.siliconflowMeta&&p.siliconflowMeta.model)||(p.geminiMeta&&p.geminiMeta.model)||(p.ocrMethod==='text'?'text':'?');
   models[m]=(models[m]||0)+1; ms+=(p.siliconflowMeta&&p.siliconflowMeta.elapsedMs)||(p.geminiMeta&&p.geminiMeta.elapsedMs)||0;});
 let gem=null,sf=null; try{gem=GeminiUsage.totals();}catch(e){} try{sf=OcrUsage.get();}catch(e){}
 const periods={}; ps.forEach(p=>{if(p.pageType)periods[p.pageType]=(periods[p.pageType]||0)+1});
 const perPage=ps.map(p=>({n:p.pageNo,c:p.entriesCount||0,t:p.pageType||''}));
 const dist={}; perPage.forEach(x=>{const k=x.c===0?'0':x.c<3?'1-2':x.c<6?'3-5':x.c<11?'6-10':x.c<21?'11-20':'21+';dist[k]=(dist[k]||0)+1});
 return {title:b.title,pages:ps.length,entries:es.length,methods,models,totalOcrMs:ms,geminiUsage:gem,ocrUsage:sf,pageTypes:periods,entryDistribution:dist,
   maxEntries:Math.max(...perPage.map(x=>x.c)),avgEntries:+(es.length/ps.length).toFixed(1)};
})()`);
console.log(JSON.stringify(o,null,1));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/full-import/final-summary.json',JSON.stringify({at:new Date().toISOString(),summary:o},null,1));
try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
