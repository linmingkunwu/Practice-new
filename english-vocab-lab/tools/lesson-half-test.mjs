import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9590, PROFILE='E:/Git/english-vocab-lab/p-full-import';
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
 const all=await TB.studyEntries(b.id,{lessonIds:['L1']});
 const f=await TB.studyEntries(b.id,{lessonIds:['L1'],lessonHalf:'first'});
 const s=await TB.studyEntries(b.id,{lessonIds:['L1'],lessonHalf:'second'});
 const fr=await TB.studyEntries(b.id,{lessonIds:['L1'],lessonHalf:'first',mode:'random'});
 const r2=await TB.studyEntries(b.id,{lessonIds:['L1','L2'],lessonHalf:'first'});
 const ids=x=>x.map(e=>e.id);
 const set=new Set([...ids(f),...ids(s)]);
 return {L1:all.length,first:f.length,second:s.length,union:set.size,overlap:ids(f).filter(i=>ids(s).includes(i)).length,
  randomFirst:fr.length,sameSet:fr.map(e=>e.id).sort().join()===ids(f).sort().join(),
  L1L2first:r2.length,firstSample:f.slice(0,3).map(e=>e.word+' p'+e.pageNo),secondSample:s.slice(0,3).map(e=>e.word+' p'+e.pageNo),
  label:TB.scopeLabel(b,{lessonIds:['L1'],lessonHalf:'first'}),
  hasSelect:!!document.querySelector('#dict-tb-half')};
})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
