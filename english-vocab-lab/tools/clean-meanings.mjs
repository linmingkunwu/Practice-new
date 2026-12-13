import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9623, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-meaning-clean-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const FIXES=[
  {p:15,w:'overall',pos:'a. / n. / ad.',m:'总体的；全部的；总的说来；工装裤'},
  {p:84,w:'economy',m:'经济；节约'},
  {p:93,w:'occupy',m:'占用；占领；使忙于'},
  {p:93,w:'occupation',m:'职业；消遣；占领'},
  {p:93,w:'ornament',pos:'n. / vt.',m:'装饰品；装饰'},
  {p:168,w:'individual',pos:'a. / n.',m:'个别的；独特的；个人'},
  {p:168,w:'symbol',m:'符号，标志；象征'},
  {p:168,w:'strengthen',m:'加强，巩固'},
  {p:168,w:'communicate',m:'交流，沟通；传达；连接，相通；传染'},
  {p:168,w:'bravery',m:'勇敢，无畏'},
  {p:168,w:'applaud',m:'鼓掌；称赞'},
  {p:216,w:'moral',m:'道德的'},
  {p:216,w:'mortal',m:'终有一死的；致命的；不共戴天的'},
  {p:216,w:'cradle',m:'摇篮；发源地'},
  {p:216,w:'stable',m:'稳定的，稳固的；沉稳的'},
  {p:216,w:'steady',m:'（使）平稳；稳定下来'},
  {p:216,w:'interrupt',m:'打断，插嘴'},
  {p:216,w:'tension',m:'紧张；紧张局势；绷紧；张力'},
  {p:232,w:'awful',m:'可怕的；难过的；非常的'},
  {p:232,w:'easygoing',m:'随和的，随便的，随遇而安的'},
  {p:237,w:'heal',m:'愈合，使康复；调停，消除（分歧）'},
  {p:237,w:'profession',m:'职业；同行；公开表示'},
  {p:237,w:'decree',m:'法令；判决'},
  {p:237,w:'statute',m:'法令，法规；章程'},
  {p:330,w:'saturate',m:'使湿透；使饱和'},
  {p:358,w:'sheer',m:'完全的；陡峭的；极薄的，几乎透明的'},
  {p:358,w:'bald',m:'秃头的；磨光的；直截了当的'},
  {p:358,w:'peddle',m:'叫卖，兜售'},
  {p:358,w:'pedal',pos:'n. / vi. / vt.',m:'踏板；踩踏板'},
  {p:358,w:'persecute',m:'迫害；纠缠'},
  {p:358,w:'consecutive',m:'连续的'},
  {p:358,w:'envisage',m:'想象，设想'},
  {p:88,w:'slash',pos:'v. / n.',m:'砍；大幅削减；斜线号'},
  {p:135,w:'tune',pos:'n. / vt.',m:'曲子；调音；调整'},
  {p:308,w:'yawn',pos:'vi. / n.',m:'打呵欠；呵欠'}
];
const DISMISS=['audiovisuals','machinery','renaissance','memoir','sidewalk','majesty','forefather','intestine','whisker'];

async function FIX(payload){
  const {bookId,fixes,dismiss,tag}=payload;
  const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
  const es=await TB.entries(B.id,true); const now=Date.now(); const norm=s=>String(s||'').trim().toLowerCase();
  const out={tag,changed:[],skipped:[],dismissed:[],resolved:0};
  for(const f of fixes){
    const e=es.find(x=>x.pageNo===f.p&&norm(x.word)===norm(f.w));
    if(!e){out.skipped.push({p:f.p,w:f.w});continue;}
    const before={pos:e.pos,meaning:e.meaning};
    e.meaning=f.m; if(f.pos) e.pos=f.pos; e.updatedAt=now;
    (e.issues||[]).forEach(i=>{ if(i.status==='open'&&i.field==='meaning'){i.status='resolved';i.resolvedAt=now;i.resolvedBy='assistant';i.resolution='2026-12-05 按原页重写释义：'+f.m;out.resolved++;} });
    await DB.put('bookentries',e);
    out.changed.push({p:f.p,w:f.w,before,after:{pos:e.pos,meaning:e.meaning}});
  }
  for(const w of dismiss){
    const e=es.find(x=>norm(x.word)===norm(w));
    if(!e){out.skipped.push({w});continue;}
    let n=0;
    (e.issues||[]).forEach(i=>{ if(i.status==='open'&&i.field==='meaning'){i.status='resolved';i.resolvedAt=now;i.resolvedBy='assistant';i.resolution='词典必要标注（[pl.]/[总称]/[R-] 等），非污染，保留原释义';n++;out.resolved++;} });
    if(n){ e.updatedAt=now; await DB.put('bookentries',e); }
    out.dismissed.push({w,n});
  }
  await DB.put('meta',{id:'meaningfix:'+tag,at:now,by:'assistant',note:'按原页清理释义污染并重写',changed:out.changed});
  const after=await TB.entries(B.id,true);
  out.after={openMeaning:after.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open'&&i.field==='meaning').length,0),
    openAll:after.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open').length,0)};
  return out;
}

(async()=>{
  const chrome=spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
  try{
    for(let i=0;i<120;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break;}catch(e){}await sleep(300);}
    const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pg=l.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||l.find(x=>x.type==='page');
    const ws=new WebSocket(pg.webSocketDebuggerUrl);
    await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
    let id=0;const pend=new Map();
    ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}};
    const send=(me,pa={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method:me,params:pa}));});
    const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
    await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
    for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500);}
    const bookId=await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0].id`);
    const tag='mf-'+Date.now().toString(36);
    const out=await ev(`(${FIX.toString()})(${JSON.stringify({bookId,fixes:FIXES,dismiss:DISMISS,tag})})`,600000);
    fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
    console.log(JSON.stringify({changed:out.changed.length,skipped:out.skipped.length,dismissed:out.dismissed.length,resolved:out.resolved,after:out.after},null,1));
    process.exit(0);
  }finally{chrome.kill();}
})();
