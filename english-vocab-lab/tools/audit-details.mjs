import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9603, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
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
 const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
 const es=await TB.entries(b.id,true);
 const off={words:visibleWords().length,ex:visibleWords().reduce((n,w)=>n+(w.examples||[]).length,0)};
 await saveSettings({includeCognitive:true});
 const on={words:visibleWords().length,ex:visibleWords().reduce((n,w)=>n+(w.examples||[]).length,0)};
 const d=await buildDictItems(Object.assign({},dictOptions(),{source:'all',includeCognitive:false,count:50,mode:'en',shuffle:true}));
 const cogIn=on.words-off.words;
 await saveSettings({includeCognitive:false});
 return {off,on,cogIn,back:visibleWords().length,
  emptyMeaning:es.filter(e=>!String(e.meaning||'').trim()).map(e=>e.pageNo+':'+e.word),
  emptyPhonetic:es.filter(e=>!String(e.phonetic||'').trim()).map(e=>e.pageNo+':'+e.word),
  emptyPos:es.filter(e=>!String(e.pos||'').trim()).map(e=>e.pageNo+':'+e.word),
  verified:es.filter(e=>e.reviewStatus==='verified').map(e=>e.pageNo+':'+e.word),
  confirmedNotReviewed:es.filter(e=>e.confirmed&&(e.reviewStatus||'not_reviewed')==='not_reviewed').length,
  issuesTotal:es.reduce((n,e)=>n+(e.issues||[]).length,0),
  hasOriginal:es.filter(e=>e.originalFields&&Object.keys(e.originalFields).length).length};
})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
