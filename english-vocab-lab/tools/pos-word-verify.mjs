import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9633, PROFILE='E:/Git/english-vocab-lab/p-full-import';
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
const o=await ev(`(async()=>{const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0];const es=await TB.entries(b.id,true);
 const g=(p,w)=>es.filter(e=>e.pageNo===p&&String(e.word).toLowerCase()===w).map(e=>({pos:e.pos,m:e.meaning}));
 const badPos=es.filter(e=>/[,\\;]\\s*(n|v|vt|vi|a|ad|adv)\\./.test(String(e.pos||''))||/\\//.test(String(e.pos||''))&&/\\/[^ ]*\\//.test(String(e.pos||'')));
 const eng=es.filter(e=>/[A-Za-z]{4,}\\s+[A-Za-z]{3,}/.test(String(e.meaning||'')));
 const rebuke=STATE.words.filter(w=>String(w.word).toLowerCase().includes('rebuk'));
 return {entries:es.length,words:STATE.words.length,openAll:es.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open').length,0),
  conflict:g(50,'conflict'),tone:g(135,'tone'),halt:g(14,'halt'),abuse:g(160,'abuse'),compact:g(307,'compact'),
  rebuke:rebuke.map(w=>w.word),rebukeEntries:es.filter(e=>String(e.word).toLowerCase().includes('rebuk')).map(e=>e.pageNo+':'+e.word),
  badPosCount:badPos.length,badPosSample:badPos.slice(0,5).map(e=>e.word+':'+e.pos),engCount:eng.length,engSample:eng.slice(0,5).map(e=>e.word+':'+e.meaning.slice(0,30)),
  sample:{domain:g(93,'domain'),rag:g(294,'rag'),beam:g(312,'beam'),sitcom:g(388,'sitcom')}};
})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
