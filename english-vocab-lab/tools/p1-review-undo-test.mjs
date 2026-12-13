import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9657, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function T(){
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);
  const e=es.find(x=>x.reviewStatus==='auto_checked');
  const before={id:e.id,rs:e.reviewStatus,at:e.checkedAt};
  const log=await p1AssistedReview(B,{ids:[e.id]});
  const mid=await TB.entries(B.id,true).then(a=>a.find(x=>x.id===e.id));
  const midState={rs:mid.reviewStatus,at:mid.checkedAt};
  const undo=await p1AssistedReviewUndo(log.batchId);
  const after=await TB.entries(B.id,true).then(a=>a.find(x=>x.id===e.id));
  return {entry:e.word,before,midState,undo,after:{rs:after.reviewStatus,at:after.checkedAt,by:after.checkedBy},
    same:after.reviewStatus===before.rs&&after.checkedAt===before.at};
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
const out=await ev(`(${T.toString()})()`,300000);
const bid=await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0].id`);
await ev(`location.hash='#/textbooks/${bid}?tab=proofread'`);await sleep(1500);
const full=await ev(`document.querySelector('.app').innerText`);
const badges={auto:(full.match(/自动核对/g)||[]).length,bulk:(full.match(/批量导入/g)||[]).length,human:(full.match(/人工核对/g)||[]).length};
await ev(`location.hash='#/textbooks/${bid}?tab=overview'`);await sleep(1200);
const ov=await ev(`document.querySelector('.app').innerText`);
fs.writeFileSync('E:/Git/english-vocab-lab/p1/p1-review-ui-verify.json',JSON.stringify({undoTest:out,badges,overview:ov.slice(0,900)},null,1));
console.log(JSON.stringify({undoTest:out,badges,overviewSnippet:ov.slice(0,500)},null,1));process.exit(0);}finally{c.kill();}})();
