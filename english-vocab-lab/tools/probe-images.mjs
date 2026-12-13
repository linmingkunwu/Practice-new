import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9649, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function P(){
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const ps=await TB.pages(B.id,true); const out=[];
  for(const p of ps.slice(0,5)){const img=await TB.pageImage(p.id); out.push({pageNo:p.pageNo,w:p.width,h:p.height,imgLen:(img||'').length});}
  const miss=[]; for(const p of ps){const img=await TB.pageImage(p.id); if(!img) miss.push(p.pageNo);}
  return {sample:out,total:ps.length,missingImages:miss};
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
const out=await ev(`(${P.toString()})()`,300000);console.log(JSON.stringify(out,null,1));process.exit(0);}finally{c.kill();}})();
