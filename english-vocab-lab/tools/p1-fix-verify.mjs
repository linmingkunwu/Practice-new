import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9611, PROFILE='E:/Git/english-vocab-lab/p-full-import';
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
const o=await ev(`(async()=>{
 const b=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0];
 const es=await TB.entries(b.id,true);
 const cog=new Set(STATE.words.filter(w=>w.vocabularyLayer==='cognitive').map(w=>String(w.word).toLowerCase().replace(/[^a-z]/g,'')));
 const visibleGroups=STATE.groups.filter(g=>!(g.members||[]).some(m=>cog.has(String(m.word).toLowerCase().replace(/[^a-z]/g,''))));
 const off=buildExItems('synonym',10).map(x=>x.refId);
 const offCog=off.filter(id=>{const g=STATE.groups.find(x=>x.id===id);return g&&g.members.some(m=>cog.has(String(m.word).toLowerCase().replace(/[^a-z]/g,'')))}).length;
 await saveSettings({includeCognitive:true});
 const onGroups=STATE.groups.length; const onItems=buildExItems('synonym',10).length;
 await saveSettings({includeCognitive:false});
 const sample=es.find(e=>e.pageNo===221&&e.word==='supreme');
 const junk=es.filter(e=>(e.pageNo===270&&e.word==='vi')||(e.pageNo===407&&e.word==='vt.'));
 const ps=await TB.pages(b.id,true);
 return {entries:es.length,words:STATE.words.length,visible:visibleWords().length,confirmed:es.filter(e=>e.confirmed).length,
  bulk:es.filter(e=>e.confirmedBy==='bulk_import').length,user:es.filter(e=>e.confirmedBy==='user').length,
  issues:es.reduce((n,e)=>n+(e.issues||[]).length,0),withIssues:es.filter(e=>(e.issues||[]).length).length,
  junkLeft:junk.length,page270:ps.find(p=>p.pageNo===270)?.entriesCount,page407:ps.find(p=>p.pageNo===407)?.entriesCount,
  groupsAll:STATE.groups.length,groupsVisible:visibleGroups.length,itemsOff:off.length,itemsOffCog:offCog,itemsOn:onItems,
  badgeBulk:tbEntryStatus(es.find(e=>e.confirmedBy==='bulk_import')),badgeUser:tbEntryStatus(es.find(e=>e.confirmedBy==='user')),
  supremeIssues:(sample.issues||[]).map(i=>i.issueType+'/'+i.field+'/'+i.severity)};
})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
