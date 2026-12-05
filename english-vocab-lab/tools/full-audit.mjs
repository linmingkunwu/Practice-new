import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9600, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-full-audit-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map(),consoleErrs=[];
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')consoleErrs.push((m.params.args||[]).map(a=>a.value||a.description||'').join(' ').slice(0,200));if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const data=await ev(`(async()=>{
 const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
 const es=await TB.entries(b.id,true); const ws=STATE.words;
 const types={}; (await TB.pages(b.id,true)).forEach(p=>types[p.pageType||'空']=(types[p.pageType||'空']||0)+1);
 const rs={}; es.forEach(e=>{const k=e.reviewStatus||'not_reviewed';rs[k]=(rs[k]||0)+1});
 const wc={}; ws.forEach(w=>{const k=w.origin||'none';wc[k]=(wc[k]||0)+1});
 const cog=ws.filter(w=>w.vocabularyLayer==='cognitive').length;
 const ph={}; STATE.phrases.forEach(p=>{const k=p.source||'seed';ph[k]=(ph[k]||0)+1});
 const gr={}; STATE.groups.forEach(g=>{const k=g.source||'seed';gr[k]=(gr[k]||0)+1});
 const duel=(await TB.studyEntries(b.id)).length;
 const cogOnly=(await TB.studyEntries(b.id,{includeCognitive:true})).length;
 let store=null; try{store=await navigator.storage.estimate()}catch(e){}
 const dictAll=await buildDictItems(Object.assign({},dictOptions(),{source:'all',includeCognitive:false,count:50,mode:'en',shuffle:false}));
 const dictCogInAll=dictAll.filter(i=>{const w=ws.find(x=>x.id===i.refId);return w&&w.vocabularyLayer==='cognitive'}).length;
 return {pages:430,pageTypes:types,entries:es.length,confirmed:es.filter(e=>e.confirmed).length,reviewStatus:rs,
  emptyMeaning:es.filter(e=>!String(e.meaning||'').trim()).length,emptyPhonetic:es.filter(e=>!String(e.phonetic||'').trim()).length,
  emptyPos:es.filter(e=>!String(e.pos||'').trim()).length,noExample:es.filter(e=>!String(e.example||'').trim()).length,
  needsReview:es.filter(e=>e.needsReview).length,openIssues:es.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open').length,0),
  words:ws.length,cognitive:cog,origins:wc,orphan:ws.filter(w=>!(w.sources||[]).length).length,
  wordsWithExamples:ws.filter(w=>(w.examples||[]).length).length,
  phrases:STATE.phrases.length,phraseSources:ph,groups:STATE.groups.length,groupSources:gr,
  groupExercises:STATE.groups.reduce((n,g)=>n+(g.exercises||[]).length,0),
  mistakes:STATE.mistakes.length,due:SRS.due().length,
  studyCore:duel,studyCog:cogOnly,
  storage:store?{usageMB:+(store.usage/1048576).toFixed(1),quotaMB:+(store.quota/1048576).toFixed(1)}:null,
  dictAllItems:dictAll.length,dictAllCognitive:dictCogInAll,
  includeCognitive:!!SETTINGS.includeCognitive};
})()`);
// 路由冒烟
const routes=await ev(`Object.keys(VIEWS)`);
const routeRes=[];
for(const r of routes){await ev(`window.__errs=[];window.onerror=(m)=>{__errs.push(String(m))};location.hash='#/${r}'`);await sleep(350);
  const s=await ev(`({len:(document.body.innerText||'').trim().length,errs:window.__errs||[]})`);routeRes.push({route:r,len:s.len,errs:s.errs});}
const out={at:new Date().toISOString(),data,consoleErrors:consoleErrs.slice(0,10),routes:routeRes};
fs.writeFileSync(OUT,JSON.stringify(out,null,1));
console.log(JSON.stringify({entries:data.entries,words:data.words,cog:data.cognitive,groups:data.groups,phrases:data.phrases,
 confirmed:data.confirmed,review:data.reviewStatus,needsReview:data.needsReview,openIssues:data.openIssues,
 dictAll:{items:data.dictAllItems,cog:data.dictAllCognitive},storage:data.storage,
 consoleErrors:out.consoleErrors.length,routeIssues:routeRes.filter(x=>x.errs.length||x.len<80)},null,1));
try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
