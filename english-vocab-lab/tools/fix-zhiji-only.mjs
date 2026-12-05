import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9628, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-zhiji-only-fix-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const FIXES=[
 {p:93,w:'decorate',pos:'vt.',m:'装饰'},
 {p:93,w:'magnify',pos:'vt.',m:'放大'},
 {p:144,w:'fashion',pos:'n.',m:'方式；流行款式'},
 {p:144,w:'current',pos:'a. / n.',m:'当前的；流行的；潮流；电流；趋势'},
 {p:144,w:'internal',pos:'a.',m:'内部的；国内的；内心的'},
 {p:144,w:'incredible',pos:'a.',m:'不可信的；难以置信的'},
 {p:144,w:'incredibly',pos:'ad.',m:'难以置信地；非常地'},
 {p:144,w:'credible',pos:'a.',m:'可信的，可靠的'},
 {p:144,w:'fragile',pos:'a.',m:'易碎的；虚弱的'},
 {p:144,w:'subtle',pos:'a.',m:'微妙的，难以捉摸的；狡猾的；隐约的'},
 {p:145,w:'tentative',pos:'a.',m:'试探（性）的，试验的'},
 {p:145,w:'alternate',pos:'a. / v.',m:'交替的，轮流的；间隔的；（使）轮流'},
 {p:145,w:'alternative',pos:'a. / n.',m:'供选择的；非传统的；选择，替代方案'},
 {p:218,w:'select',pos:'vt. / a.',m:'挑选；精选的；优等的'},
 {p:218,w:'uneasy',pos:'a.',m:'心神不安的，担心的'},
 {p:218,w:'tolerate',pos:'vt.',m:'容许；容忍'},
 {p:294,w:'project',pos:'n. / vi. / vt.',m:'方案，计划；课题，项目；工程；伸出；投射；规划'},
 {p:353,w:'input',pos:'n. / vt.',m:'投入；输入；把…输入计算机'}
];
async function FIX(payload){
 const {bookId,fixes,tag}=payload;const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
 const es=await TB.entries(B.id,true);const now=Date.now();const norm=s=>String(s||'').trim().toLowerCase();
 const out={tag,changed:[],skipped:[]};
 for(const f of fixes){
   const e=es.find(x=>x.pageNo===f.p&&norm(x.word)===norm(f.w));
   if(!e){out.skipped.push({p:f.p,w:f.w});continue;}
   const before={pos:e.pos,meaning:e.meaning};
   e.meaning=f.m;e.pos=f.pos;e.updatedAt=now;
   (e.issues||[]).forEach(i=>{if(i.status==='open'&&i.field==='meaning'){i.status='resolved';i.resolvedAt=now;i.resolvedBy='assistant';i.resolution='按原页补正释义：'+f.m;}});
   await DB.put('bookentries',e);
   out.changed.push({p:f.p,w:f.w,before,after:{pos:e.pos,meaning:e.meaning}});
 }
 await DB.put('meta',{id:'zhijifix:'+tag,at:now,by:'assistant',note:'补正仅有助记的释义',changed:out.changed});
 return out;
}
(async()=>{
 const chrome=spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
 try{
  for(let i=0;i<120;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break;}catch(e){}await sleep(300);}
  const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const pg=l.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||l.find(x=>x.type==='page');
  const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
  let id=0;const pend=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}};
  const send=(me,pa={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method:me,params:pa}));});
  const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
  for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500);}
  const bookId=await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0].id`);
  const tag='zj-'+Date.now().toString(36);
  const out=await ev(`(${FIX.toString()})(${JSON.stringify({bookId,fixes:FIXES,tag})})`,300000);
  fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
  console.log(JSON.stringify({changed:out.changed.length,skipped:out.skipped.length},null,1));
  process.exit(0);
 }finally{chrome.kill();}
})();
