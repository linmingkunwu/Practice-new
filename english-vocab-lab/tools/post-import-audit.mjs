import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9530, PROFILE='E:/Git/english-vocab-lab/p-full-import';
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
 const es=await TB.entries(b.id,true); const words=STATE.words||[];
 const tb=words.filter(w=>w.origin==='textbook');
 const byWord=new Map();
 es.forEach(e=>{const k=(e.word||'').toLowerCase();byWord.set(k,(byWord.get(k)||0)+1)});
 const multi=[...byWord.entries()].filter(([k,c])=>c>1).sort((a,b)=>b[1]-a[1]);
 const orphanWords=words.filter(w=>!(w.sources||[]).length);
 const missingWord=es.filter(e=>e.masterWordId&&!words.find(w=>w.id===e.masterWordId));
 const study=await TB.studyEntries(b.id);
 return {pages:b.pageCount,entries:es.length,confirmed:es.filter(e=>e.confirmed).length,
   withMaster:es.filter(e=>e.masterWordId).length, reviewNotReviewed:es.filter(e=>(e.reviewStatus||'not_reviewed')==='not_reviewed').length,
   bulk:es.filter(e=>e.bulkImport).length,
   emptyMeaning:es.filter(e=>!String(e.meaning||'').trim()).length,
   emptyPhonetic:es.filter(e=>!String(e.phonetic||'').trim()).length,
   emptyPos:es.filter(e=>!String(e.pos||'').trim()).length,
   needsReview:es.filter(e=>e.needsReview).length,
   words:words.length, textbookWords:tb.length, seedWords:words.length-tb.length,
   studyEntries:study.length, uniqueStudyWords:new Set(study.map(e=>e.masterWordId)).size,
   multiCount:multi.length, topMulti:multi.slice(0,12),
   orphanWords:orphanWords.length, missingWord:missingWord.length,
   models:es.reduce((m,e)=>{const p=(e.provenance||'?');m[p]=(m[p]||0)+1;return m},{}),
   pageTypes:STATE.textbooks.find(x=>x.id===b.id)?'':''
 };
})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
