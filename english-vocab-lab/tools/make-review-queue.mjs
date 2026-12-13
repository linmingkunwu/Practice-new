import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9546, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/cog-review-queue.csv';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4000);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const o=await ev(`(async()=>{
 const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
 const es=await TB.entries(b.id,true);
 const list=es.filter(e=>e.vocabularyLayer==='cognitive'&&e.reviewStatus==='in_review'&&!e.confirmed);
 return list.sort((a,c)=>(a.pageNo-c.pageNo)||(a.order-c.order)).map(e=>({page:e.pageNo,order:e.order,word:e.word,pos:e.pos,meaning:e.meaning,ipa:e.phonetic,oldIpa:(e.originalFields&&e.originalFields.phonetic)||'',corrected:(e.correctedFields&&e.correctedFields.phonetic)||'',master:!!e.masterWordId}));
})()`);
const q=s=>{const t=String(s==null?'':s);return /[",\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t};
const head=['页码','页内顺序','单词','词性','中文释义','当前音标','修正前音标','人工修正值','主档关联','待复核原因'];
const lines=[head.join(',')].concat(o.map(e=>[e.page,e.order,e.word,e.pos,e.meaning,e.ipa,e.oldIpa,e.corrected,e.master?'是':'否','音标修正后按设计未确认，等待复核'].map(q).join(',')));
fs.writeFileSync(OUT,'\ufeff'+lines.join('\n'),'utf8');
console.log(JSON.stringify({rows:o.length,file:OUT},null,1));
try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
