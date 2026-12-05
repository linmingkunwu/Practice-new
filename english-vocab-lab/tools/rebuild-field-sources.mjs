import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9640, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-field-sources-rebuild-2026-12-05.json';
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
for(const c of read('p1-meaning-clean-2026-12-05.json').changed) add(c.p,c.w,'meaning');
for(const c of read('p1-zhiji-only-fix-2026-12-05.json').changed){add(c.p,c.w,'meaning');add(c.p,c.w,'pos');}
const pw=read('p1-pos-word-fix-2026-12-05.json');
for(const x of pw.pos) add(x.p,x.w,'pos');
for(const x of pw.meaning) add(x.p,x.w,'meaning');
for(const x of pw.renamed) add(x.p,x.after,'word');
for(const x of read('p1-pos-normalize-2026-12-05.json').changed) add(x.p,x.w,'pos');

const COG='bulk-mwxlnn2f-x7s';
const FIELDS=['word','phonetic','pos','meaning','definition','example','exampleTranslation'];
async function REBUILD(payload){
  const {bookId,manual,cog}=payload;
  const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);const now=Date.now();
  const out={changed:0,cleared:0,bySource:{},samples:{}};
  for(const e of es){
    const fs={};
    if(e.bulkImportBatch===cog) for(const f of ['word','phonetic','pos','meaning','definition','example','exampleTranslation']) if(String(e[f]||'').trim()) fs[f]='textbook';
    if(e.correctedFields) for(const k of Object.keys(e.correctedFields)) fs[k]='user_added';
    if(e.originalFields) for(const k of Object.keys(e.originalFields)){
      /* 只把“当前有值且与快照不同”的字段算人工改写；被清空的字段不冒充人工成果 */
      if(String(e[k]||'').trim() && String(e[k]||'')!==String(e.originalFields[k]||'')) fs[k]='user_added';
    }
    const mf=manual[e.pageNo+'|'+String(e.word||'').toLowerCase()];
    if(mf) for(const f of mf) fs[f]='user_added';
    const cur=e.fieldSources||{};
    const same=Object.keys(fs).length===Object.keys(cur).length&&Object.keys(fs).every(k=>cur[k]===fs[k]);
    if(same) continue;
    if(!Object.keys(fs).length){ delete e.fieldSources; out.cleared++; }
    else { e.fieldSources=fs; out.changed++; for(const v of Object.values(fs)) out.bySource[v]=(out.bySource[v]||0)+1; }
    e.updatedAt=now; await DB.put('bookentries',e);
  }
  const after=await TB.entries(B.id,true);
  out.withSources=after.filter(e=>e.fieldSources&&Object.keys(e.fieldSources).length).length;
  out.total=after.length;
  await DB.put('meta',{id:'fieldsrcfix:'+Date.now().toString(36),at:now,by:'assistant',note:'按当前值与快照差异重算 fieldSources',summary:out});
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
  const out=await ev(`(${REBUILD.toString()})(${JSON.stringify({bookId,manual,cog:COG})})`,600000);
  fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
  console.log(JSON.stringify(out,null,1));
  process.exit(0);
 }finally{chrome.kill();}
})();
