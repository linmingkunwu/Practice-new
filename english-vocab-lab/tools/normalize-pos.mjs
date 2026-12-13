import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9635, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-pos-normalize-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function NORM(payload){
  const {bookId}=payload;const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);const now=Date.now();
  const VALID=new Set('n v vt vi a ad adv adj prep conj pron num art int aux abbr phr'.split(' '));
  const norm=p=>String(p||'').replace(/,/g,' / ').replace(/\s*\/\s*/g,' / ').replace(/\s+/g,' ').trim();
  const out={changed:[],skipped:0};
  for(const e of es){
    const p=String(e.pos||'').trim(); if(!p) continue;
    const n=norm(p); if(n===p) continue;
    const toks=n.split(' / ').map(x=>x.replace(/\./g,'').toLowerCase());
    if(!toks.length||toks.some(t=>!VALID.has(t))){out.skipped++;continue;}
    e.pos=n;e.updatedAt=now;await DB.put('bookentries',e);
    out.changed.push({p:e.pageNo,w:e.word,before:p,after:n});
  }
  await DB.put('meta',{id:'posnorm:'+Date.now().toString(36),at:now,by:'assistant',note:'词性分隔符统一为 \" / \"',count:out.changed.length});
  return out;
}
(async()=>{
 const chrome=spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
 try{
  for(let i=0;i<120;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break;}catch(e){}await sleep(300);}
  const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const pg=l.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||l.find(x=>x.type==='page');
  const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
  let id=0;const pend=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}};
  const send=(me,pa={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method:me,params:pa}));});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
  for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500);}
  const bookId=await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0].id`);
  const out=await ev(`(${NORM.toString()})(${JSON.stringify({bookId})})`,300000);
  fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),count:out.changed.length,skipped:out.skipped,changed:out.changed},null,1));
  console.log(JSON.stringify({changed:out.changed.length,skipped:out.skipped,sample:out.changed.slice(0,5)},null,1));
  process.exit(0);
 }finally{chrome.kill();}
})();
