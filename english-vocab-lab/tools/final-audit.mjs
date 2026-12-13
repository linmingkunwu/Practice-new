import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9830, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function A(){
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);
  const dist=f=>es.reduce((m,e)=>{const k=String(f(e));m[k]=(m[k]||0)+1;return m},{});
  const posSet=new Set(['n.','v.','vt.','vi.','a.','ad.','adv.','adj.','prep.','pron.','conj.','int.','num.','art.','aux.','pl.','abbr.','phr.']);
  const badPos=es.filter(e=>String(e.pos||'').trim()&&String(e.pos).split('/').map(x=>x.trim()).filter(Boolean).some(x=>!posSet.has(x))).map(e=>({w:e.word,p:e.pageNo,pos:e.pos}));
  const empty={word:es.filter(e=>!String(e.word||'').trim()).length,phonetic:es.filter(e=>!String(e.phonetic||'').trim()).length,meaning:es.filter(e=>!String(e.meaning||'').trim()).length,pos:es.filter(e=>!String(e.pos||'').trim()).length};
  const eng=es.filter(e=>/[A-Za-z]{2,}(?:[^A-Za-z\u4e00-\u9fa5]{1,6}[A-Za-z]{2,}){2,}/.test(String(e.meaning||''))).map(e=>({w:e.word,p:e.pageNo,m:String(e.meaning).slice(0,60)}));
  const key=e=>e.pageNo+'|'+String(e.word||'').toLowerCase();
  const m=new Map();for(const e of es){const k=key(e);(m.get(k)||m.set(k,[]).get(k)).push(e);}
  const dup=[...m.entries()].filter(([,v])=>v.length>1).map(([k,v])=>({k,n:v.length,pos:v.map(x=>x.pos),m:v.map(x=>String(x.meaning||'').slice(0,20))}));
  const added=es.filter(e=>e.provenance==='page_vision'||e.confirmedBy==='assisted_vision').map(e=>({w:e.word,p:e.pageNo,pos:e.pos,m:e.meaning,master:!!e.masterWordId}));
  const issues=es.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open').length,0);
  const noCC=es.filter(e=>!e.contentCompleteness||!e.contentCompleteness.word).length;
  return {total:es.length,bookStats:B.stats,reviewStatus:dist(e=>e.reviewStatus),verifiedBy:dist(e=>e.verifiedBy||'(none)'),confirmedBy:dist(e=>e.confirmedBy||'(none)'),empty,badPosCount:badPos.length,badPos:badPos.slice(0,20),engCount:eng.length,eng:eng.slice(0,20),dupCount:dup.length,dup:dup.slice(0,20),addedCount:added.length,added,openIssues:issues,noCC,masterCount:(STATE.words||[]).length};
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
const out=await ev(`(${A.toString()})()`,300000);
fs.writeFileSync('E:/Git/english-vocab-lab/p1/p1-final-audit-2026-12-13.json',JSON.stringify(out,null,1));
console.log(JSON.stringify({total:out.total,bookStats:out.bookStats,reviewStatus:out.reviewStatus,verifiedBy:out.verifiedBy,confirmedBy:out.confirmedBy,empty:out.empty,badPos:out.badPosCount,eng:out.engCount,dupCount:out.dupCount,dup:out.dup,addedCount:out.addedCount,added:out.added,openIssues:out.openIssues,noCC:out.noCC,masters:out.masterCount},null,1));
process.exit(0);}finally{c.kill();}})();
