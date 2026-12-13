import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9622, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-meaning-issues-dump.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await sleep(4500);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.words)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const o=await ev(`(async()=>{
 const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0];
 const es=await TB.entries(b.id,true); const ps=await TB.pages(b.id,true);
 const out=[];
 for(const e of es){
   const iss=(e.issues||[]).filter(i=>i.status==='open'&&i.field==='meaning');
   if(!iss.length) continue;
   const p=ps.find(x=>x.pageNo===e.pageNo);
   let cands=[];
   try{
     const raw=String(p&&p.ocrRaw||'');
     const j=JSON.parse(raw);
     const arr=(j.entries||j.items||[]);
     cands=arr.filter(x=>String(x.word||'').toLowerCase()===String(e.word).toLowerCase())
       .map(x=>({w:x.word,phon:x.phonetic,pos:x.partOfSpeech,zh:x.chineseMeaning||x.meaning||'',en:(x.englishDefinition||'').slice(0,80)}));
   }catch(err){ cands=[{err:String(err).slice(0,40)}]; }
   out.push({page:e.pageNo,word:e.word,pos:e.pos,meaning:e.meaning,issues:iss.map(i=>({id:i.issueId,type:i.issueType,sev:i.severity,desc:i.description})),cands});
 }
 return out;
})()`);
fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),items:o},null,1));
console.log('items',o.length);console.log(JSON.stringify(o.slice(0,3),null,1));
try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
