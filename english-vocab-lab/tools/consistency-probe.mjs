import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9601, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await sleep(4500);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.words)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const base=await ev(`(async()=>{
 const ow=STATE.words.filter(w=>!(w.sources||[]).length);
 const d=await buildDictItems(Object.assign({},dictOptions(),{source:'all',includeCognitive:false,count:50,mode:'en',shuffle:true}));
 const cog=d.filter(i=>{const w=STATE.words.find(x=>x.id===i.refId);return w&&w.vocabularyLayer==='cognitive'}).length;
 const exAll=STATE.words.reduce((n,w)=>n+(w.examples||[]).length,0);
 const exCog=STATE.words.filter(w=>w.vocabularyLayer==='cognitive').reduce((n,w)=>n+(w.examples||[]).length,0);
 return {orphans:ow.map(w=>({word:w.word,origin:w.origin,category:w.category})),dictShuffleCog:cog,exAll,exCog,
  allWords:STATE.words.length,visible:visibleWords().length};
})()`);
const routes={};
for(const r of ['vocabulary','sentences','analytics','synonyms']){
  await ev(`location.hash='#/${r}'`);await sleep(600);
  routes[r]=await ev(`(()=>{const t=(document.body.innerText||'');const m=t.match(/共\\s*([\\d,]+)\\s*(个词条|个例句|个|组)/);return {head:(document.querySelector('.page-head')||{}).innerText?document.querySelector('.page-head').innerText.slice(0,80):'',hit:m?m[0]:''}})()`);
}
console.log(JSON.stringify({base,routes},null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
