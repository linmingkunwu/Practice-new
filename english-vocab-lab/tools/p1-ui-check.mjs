import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9612, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map(),errs=[];
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errs.push(1);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await sleep(4500);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.words)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const bid=await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0].id`);
await ev(`location.hash='#/textbook/${bid}'`);await sleep(1200);
const o=await ev(`(()=>{const t=document.body.innerText||'';return {hasBulk:t.indexOf('批量导入')>=0,hasConfirmed:t.indexOf('已确认')>=0,sample:t.slice(0,200)}})()`);
const pool=await ev(`(()=>{const cog=new Set(STATE.words.filter(w=>w.vocabularyLayer==='cognitive').map(w=>String(w.word).toLowerCase().replace(/[^a-z]/g,'')));const off=STATE.groups.filter(g=>!(g.members||[]).some(m=>cog.has(String(m.word).toLowerCase().replace(/[^a-z]/g,''))));return {groups:off.length,exercises:off.reduce((n,g)=>n+(g.exercises||[]).length,0),allEx:STATE.groups.reduce((n,g)=>n+(g.exercises||[]).length,0)}})()`);
console.log(JSON.stringify({ui:o,pool,consoleErrors:errs.length},null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
