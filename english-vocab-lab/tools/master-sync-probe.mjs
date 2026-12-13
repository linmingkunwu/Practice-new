import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9836, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function P(){
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);
  const words=STATE.words||[];
  const byId=new Map(words.map(w=>[w.id,w]));
  let diff=0,noMaster=0,multi=0,same=0;
  const samples=[];
  for(const e of es){
    const w=byId.get(e.masterWordId);
    if(!w){noMaster++;continue;}
    const d=[];
    if(String(w.meaning||'').trim()!==String(e.meaning||'').trim()) d.push('meaning');
    if(String(w.pos||'').trim()!==String(e.pos||'').trim()) d.push('pos');
    if(String(w.phonetic||'').trim()!==String(e.phonetic||'').trim()) d.push('phonetic');
    if(String(w.word||'').trim()!==String(e.word||'').trim()) d.push('word');
    if(!d.length){same++;continue;}
    diff++;
    if((w.sources||[]).length>1)multi++;
    if(samples.length<15) samples.push({w:e.word,p:e.pageNo,fields:d,masterMeaning:String(w.meaning||'').slice(0,40),entryMeaning:String(e.meaning||'').slice(0,40),sources:(w.sources||[]).length});
  }
  return {entries:es.length,masters:words.length,diff,noMaster,multiSourceDiff:multi,same,samples};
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
console.log(JSON.stringify(await ev(`(${P.toString()})()`,300000),null,1));process.exit(0);}finally{c.kill();}})();
