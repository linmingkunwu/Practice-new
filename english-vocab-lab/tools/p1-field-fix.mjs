import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9670, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const FILE=process.argv.find(x=>x.startsWith('--file=')).split('=')[1];
const ROWS=JSON.parse(fs.readFileSync(FILE,'utf8'));
async function RUN(rows){
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);const out=[];
  for(const r of rows){
    const e=es.find(x=>x.pageNo===r.page&&String(x.word||'').toLowerCase()===String(r.word).toLowerCase());
    if(!e){out.push({...r,error:'not found'});continue;}
    const before={};const after={};
    for(const [k,v] of Object.entries(r.fields)){before[k]=e[k];if(String(e[k]||'')!==String(v)){e[k]=v;after[k]=v;}}
    if(Object.keys(after).length){e.updatedAt=Date.now();await DB.put('bookentries',e);}
    out.push({page:e.pageNo,word:e.word,before,after});
  }
  await DB.put('meta',{id:'onefix:'+Date.now().toString(36),at:Date.now(),by:'assistant',note:'按原页补正单条字段',rows:out});
  return out;
}
(async()=>{const c=spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
try{for(let i=0;i<120;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break}catch(e){}await sleep(300)}
const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const pg=l.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||l.find(x=>x.type==='page');
const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let id=0;const pend=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async(x,t=180000)=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
console.log(JSON.stringify(await ev(`(${RUN.toString()})(${JSON.stringify(ROWS)})`,180000),null,1));process.exit(0);}finally{c.kill();}})();
