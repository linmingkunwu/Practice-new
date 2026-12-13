import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9594, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html#/dictation';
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
 const l1=es.filter(e=>e.lessonId==='L1').filter(e=>e.confirmed&&e.masterWordId).sort((a,c)=>(a.pageNo-c.pageNo)||(a.order-c.order));
 const last=l1[l1.length-1];
 const base=Object.assign({},dictOptions(),{source:'textbook',textbookId:b.id,tbPart:'',tbLessonIds:['L1'],tbLessonFrom:'',tbLessonTo:'',tbOrder:'original',mode:'en',count:60,includeCognitive:false,tbLevel:'',tbMistakeWordIds:[]});
 const msgs=[]; const oldToast=toast; try{ toast=(m)=>{msgs.push(String(m));}; }catch(e){}
 const A1=await buildDictItems({...base,tbLessonHalf:'first',tbMistakeWordIds:[last.masterWordId],count:5});
 const A2=await buildDictItems({...base,tbLessonHalf:'all',tbLevel:'',includeCognitive:true,tbMistakeWordIds:[last.masterWordId],count:5});
 const C=await buildDictItems({...base,tbLessonHalf:'first'});
 const D=await buildDictItems({...base,tbLessonHalf:'second'});
 const E=await buildDictItems({...base,tbLessonIds:['L10'],tbLessonHalf:'first'});
 const F=await buildDictItems({...base,tbLessonIds:['L10'],tbLessonHalf:'second'});
 const G=await buildDictItems({...base,tbLessonIds:['L27'],tbLessonHalf:'all',includeCognitive:false});
 const H=await buildDictItems({...base,tbLessonIds:['L27'],tbLessonHalf:'all',includeCognitive:true,count:60});
 const I=await buildDictItems({...base,tbLessonIds:['L27'],tbLessonHalf:'first',includeCognitive:false});
 try{ toast=oldToast; }catch(e){}
 return {secondHalfWord:last.word,A1:A1.length,A2:A2.length,C:C.length,D:D.length,E:E.length,F:F.length,G:G.length,H:H.length,I:I.length,msgs:msgs.slice(-5)};
})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
