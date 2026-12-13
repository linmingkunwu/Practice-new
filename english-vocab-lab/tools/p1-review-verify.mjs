import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9656, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function V(){
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);
  const dist=(f)=>es.reduce((m,e)=>{const k=String(f(e));m[k]=(m[k]||0)+1;return m},{});
  const keys=['initiative|48','obscure|142','miniature|319','slim|110'];
  const samples=es.filter(e=>keys.includes(e.word+'|'+e.pageNo)).map(e=>({w:e.word,p:e.pageNo,pos:e.pos,meaning:e.meaning,phonetic:e.phonetic,rs:e.reviewStatus,by:e.verifiedBy,cc:e.contentCompleteness&&e.contentCompleteness.meaning}));
  const human=es.filter(e=>e.verifiedBy==='user');
  const logs=await DB.getAll?null:null;
  return {total:es.length,confirmed:es.filter(e=>e.confirmed).length,confirmedBy:dist(e=>e.confirmedBy||'(none)'),reviewStatus:dist(e=>e.reviewStatus||'(none)'),verifiedBy:dist(e=>e.verifiedBy||'(none)'),checkedBy:dist(e=>e.checkedBy||'(none)'),humanCount:human.length,humanSample:human.slice(0,3).map(e=>({w:e.word,p:e.pageNo,rs:e.reviewStatus})),openIssues:es.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open').length,0),samples,ccMeaningStates:dist(e=>e.contentCompleteness&&e.contentCompleteness.meaning&&e.contentCompleteness.meaning.state||'(none)')};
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
const data=await ev(`(${V.toString()})()`,300000);
const bid=await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0].id`);
await ev(`location.hash='#/textbooks/${bid}?tab=progress'`);await sleep(1800);
const progressText=await ev(`document.querySelector('.app').innerText.slice(0,1800)`);
await ev(`location.hash='#/textbooks/${bid}?tab=proofread'`);await sleep(1500);
const proofText=await ev(`document.querySelector('.app').innerText.slice(0,1200)`);
fs.writeFileSync('E:/Git/english-vocab-lab/p1/p1-review-verify.json',JSON.stringify({data,progressText,proofText},null,1));
console.log(JSON.stringify({data,progressHas:progressText.includes('自动核对'),proofHas:proofText.includes('自动核对'),progressSnippet:progressText.slice(0,700)},null,1));
process.exit(0);}finally{c.kill();}})();
