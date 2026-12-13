import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9838, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MODE=(process.argv.find(x=>x.startsWith('--mode='))||'--mode=dry').split('=')[1];
const OUT='E:/Git/english-vocab-lab/p1/p1-master-sync-2026-12-13.json';
async function RUN(apply){
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);
  const words=STATE.words||[];
  const byId=new Map(words.map(w=>[w.id,w]));
  const FIELDS=['word','phonetic','pos','meaning'];
  const rows=[],skipped=[];
  let updated=0,noop=0,curatedFields=0,multiSkipped=0;
  const pending=[];
  for(const e of es){
    const w=byId.get(e.masterWordId); if(!w) continue;
    const srcs=Array.isArray(w.sources)?w.sources:[];
    if(srcs.length!==1||srcs[0].entryId!==e.id){multiSkipped++;continue;}
    const src=srcs[0];
    const diff=FIELDS.filter(f=>String(w[f]||'').trim()!==String(e[f]||'').trim());
    if(!diff.length){noop++;continue;}
    const before={},after={},curated=[];
    for(const f of diff){
      const cur=String(w[f]||'').trim(), orig=String(src[f]||'').trim();
      if(!cur||cur===orig){ before[f]=w[f]||''; after[f]=e[f]||''; }
      else curated.push(f);
    }
    if(curated.length){ curatedFields+=curated.length; skipped.push({w:e.word,p:e.pageNo,fields:curated,master:String(w.meaning||'').slice(0,50),src:String(src.meaning||'').slice(0,50)}); }
    if(!Object.keys(after).length) continue;
    rows.push({id:w.id,word:e.word,pageNo:e.pageNo,before,after});
    updated++;
    if(apply){
      for(const f of Object.keys(after)) w[f]=after[f];
      Object.assign(src,{meaning:e.meaning||'',pos:e.pos||'',phonetic:e.phonetic||'',word:e.word||'',lessonId:e.lessonId||'',lessonTitle:e.lessonTitle||'',pageNo:e.pageNo,order:e.order});
      pending.push(w);
    }
  }
  if(apply){
    for(let i=0;i<pending.length;i+=200) await DB.bulk('words',pending.slice(i,i+200));
    await DB.put('meta',{id:'mastersync:'+Date.now().toString(36),at:Date.now(),by:'assistant',note:'教材逐页核对后，把单来源且主档仍为导入原值的条目同步到全局词库',updated,skipped:skipped.length,rows});
  }
  return {apply:!!apply,entries:es.length,updated,noop,curatedSkippedEntries:skipped.length,curatedFields,multiSkipped,samples:rows.slice(0,15),skippedSamples:skipped.slice(0,10)};
}
(async()=>{const c=spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
try{for(let i=0;i<120;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break}catch(e){}await sleep(300)}
const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const pg=l.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||l.find(x=>x.type==='page');
const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let id=0;const pend=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async(x,t=300000)=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const apply=MODE==='apply';
const out=await ev(`(${RUN.toString()})(${apply})`,300000);
fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
console.log(JSON.stringify(out,null,1));process.exit(0);}finally{c.kill();}})();
