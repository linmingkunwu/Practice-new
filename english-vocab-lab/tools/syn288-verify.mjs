import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9583, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4000);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const o=await ev(`(()=>{
 const gs=STATE.groups;
 const ai=gs.filter(g=>g.source==='ai_supplement');
 const ex=ai.reduce((n,g)=>n+(g.exercises||[]).length,0);
 const types={}; ai.forEach(g=>(g.exercises||[]).forEach(e=>{types[e.type]=(types[e.type]||0)+1}));
 const items=buildExItems('synonym',8).map(x=>({p:x.prompt,sub:x.promptSub,ans:x.answer,opts:(x.options||[]).length}));
 const sample=ai.filter(g=>g.exercises.some(e=>e.type==='choice')).slice(0,4).map(g=>({t:g.title,ex:(g.exercises[0]||{}).sentence}));
 const meaning=ai.filter(g=>g.exercises.every(e=>e.type==='zhchoice')).slice(0,4).map(g=>({t:g.title,ex:(g.exercises[0]||{}).sentence}));
 return {groups:gs.length,ai:ai.length,exercises:ex,types,avg:+(ex/ai.length).toFixed(2),items,sample,meaning};
})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
