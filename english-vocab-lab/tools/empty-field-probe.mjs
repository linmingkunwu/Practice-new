import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9615, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const TARGETS=[[221,'supreme'],[329,'recite'],[175,'in vain'],[175,'contractor'],[221,'undertaker'],[221,'election'],[355,'broad grin'],[356,'screwdriver'],[356,'epoch-making'],[407,'poverty-stricken'],[23,'conscious'],[218,'select'],[218,'uneasy'],[232,'awful'],[232,'easygoing'],[330,'saturate']];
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
 const T=${JSON.stringify(TARGETS)};
 return T.map(([page,word])=>{
   const e=es.find(x=>x.pageNo===page&&String(x.word).toLowerCase()===word.toLowerCase());
   const p=ps.find(x=>x.pageNo===page);
   const raw=String(p&&p.ocrRaw||'');
   const i=raw.toLowerCase().indexOf(word.toLowerCase());
   const snip=i>=0?raw.slice(Math.max(0,i-80),i+120).replace(/\\s+/g,' '):'';
   return {page,word,found:!!e,pos:e&&e.pos,meaning:e&&e.meaning,phon:e&&e.phonetic,
     orig:e&&e.phoneticOriginalBook,ipa:e&&e.phoneticIPA,of:e&&e.originalFields&&e.originalFields.phonetic,
     snippet:snip};
 });
})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
