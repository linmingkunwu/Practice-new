import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9637, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-field-sources-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const read=p=>JSON.parse(fs.readFileSync('E:/Git/english-vocab-lab/p1/'+p,'utf8'));
const manual={};
const add=(p,w,f)=>{const k=p+'|'+String(w||'').trim().toLowerCase();(manual[k]=manual[k]||[]).push(f);};

const empty=read('p1-empty-field-fix-2026-12-05.json');
for(const c of empty.changes){
  if(c.before.meaning!==c.after.meaning) add(c.page,c.word,'meaning');
  if(c.before.pos!==c.after.pos) add(c.page,c.word,'pos');
  if(c.cc&&c.cc.pos==='not_applicable') add(c.page,c.word,'pos');
  if(c.cc&&c.cc.phonetic==='not_applicable') add(c.page,c.word,'phonetic');
}
const mc=read('p1-meaning-clean-2026-12-05.json');
for(const c of mc.changed) add(c.p,c.w,'meaning');
const zj=read('p1-zhiji-only-fix-2026-12-05.json');
for(const c of zj.changed){add(c.p,c.w,'meaning');add(c.p,c.w,'pos');}
const pw=read('p1-pos-word-fix-2026-12-05.json');
for(const x of pw.pos) add(x.p,x.w,'pos');
for(const x of pw.meaning) add(x.p,x.w,'meaning');
for(const x of pw.renamed) add(x.p,x.after,'word');
const pn=read('p1-pos-normalize-2026-12-05.json');
for(const x of pn.changed) add(x.p,x.w,'pos');

const COG_BATCH='bulk-mwxlnn2f-x7s';
async function FILL(payload){
  const {bookId,manual,manualKeys,cogBatch}=payload;
  const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);const now=Date.now();
  const out={cog:0,manual:0,skipped:0,bySource:{}};
  for(const e of es){
    let fs=e.fieldSources?Object.assign({},e.fieldSources):{};
    let dirty=false;
    if(e.bulkImportBatch===cogBatch){
      for(const f of ['word','phonetic','pos','meaning','definition','example']){
        if(String(e[f]||'').trim() && fs[f]!=='user_added'){fs[f]='textbook';dirty=true;}
      }
      if(dirty) out.cog++;
    }
    if(e.originalFields) for(const k of Object.keys(e.originalFields)){ if(fs[k]!=='textbook'){fs[k]='user_added';dirty=true;} }
    if(e.correctedFields) for(const k of Object.keys(e.correctedFields)){ fs[k]='user_added';dirty=true; }
    const mf=manual[e.pageNo+'|'+String(e.word||'').toLowerCase()];
    if(mf&&mf.length){ for(const f of mf){fs[f]='user_added';dirty=true;} out.manual++; }
    if(!dirty) continue;
    e.fieldSources=fs;e.updatedAt=now;
    await DB.put('bookentries',e);
    for(const v of Object.values(fs)) out.bySource[v]=(out.bySource[v]||0)+1;
  }
  const after=await TB.entries(B.id,true);
  out.withFieldSources=after.filter(e=>e.fieldSources&&Object.keys(e.fieldSources).length).length;
  out.total=after.length;
  await DB.put('meta',{id:'fieldsrc:'+Date.now().toString(36),at:now,by:'assistant',note:'为新增（认知词表）与修改过的条目补 fieldSources',summary:out});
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
  const payload={bookId,manual,cogBatch:COG_BATCH};
  const out=await ev(`(${FILL.toString()})(${JSON.stringify(payload)})`,600000);
  fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out,manualEntries:Object.keys(manual).length},null,1));
  console.log(JSON.stringify(out,null,1));
  process.exit(0);
 }finally{chrome.kill();}
})();
