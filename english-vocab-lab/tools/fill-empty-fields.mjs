import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9618, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-empty-field-fix-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

/* 逐条依据 2026-12-05 原页核对结果。phonetic:'NA' 表示原页本来就没有（派生词/短语），
   写 contentCompleteness=not_applicable，不编造音标。 */
const FIXES=[
  {page:221,word:'supreme',pos:'a.',meaning:'最高的，至上的；极度的',note:'P221：a. ①最高的，至上的 ②极度的'},
  {page:329,word:'recite',pos:'v.',meaning:'背诵，朗诵；逐一列举',note:'P329：v. ①背诵，朗诵 ②逐一说出，列举'},
  {page:23,word:'conscious',pos:'a.',note:'P23：a. ①意识到的 ②神志清醒的 ③有意的'},
  {page:218,word:'select',pos:'vt. / a.',note:'P218：vt. 挑选；a. ①精选的 ②优等的'},
  {page:218,word:'uneasy',pos:'a.',note:'P218：a. 心神不安的，担心的'},
  {page:232,word:'awful',pos:'a.',note:'P232：a. ①可怕的 ②难过的 ③非常的'},
  {page:232,word:'easygoing',pos:'a.',note:'P233：a. 随和的，随便的，随遇而安的'},
  {page:330,word:'saturate',pos:'vt.',note:'P330：vt. ①使湿透 ②使饱和'},
  {page:175,word:'in vain',phonetic:'NA',note:'P175：【短语】in vain，原页无独立音标'},
  {page:175,word:'contractor',phonetic:'NA',note:'P175：【派生】contractor n.，原页无音标'},
  {page:221,word:'undertaker',phonetic:'NA',note:'P221：【派生】undertaker n.，原页无音标'},
  {page:221,word:'election',phonetic:'NA',note:'P221：【派生】election n.，原页无音标'},
  {page:355,word:'broad grin',phonetic:'NA',pos:'NA',note:'P355：短语 broad grin，原页无音标/词性'},
  {page:356,word:'screwdriver',phonetic:'NA',note:'P356：【派生】screwdriver n.，原页无音标'},
  {page:356,word:'epoch-making',phonetic:'NA',note:'P356：【派生】epoch-making a.，原页无音标'},
  {page:407,word:'poverty-stricken',phonetic:'NA',pos:'NA',note:'P407：短语 poverty-stricken，原页无音标/词性'}
];

async function FIX(payload){
  const {bookId,fixes,tag}=payload;
  const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);
  const now=Date.now();
  const out={tag,changes:[],skipped:[],resolvedIssues:0};
  const norm=s=>String(s||'').trim().toLowerCase();
  for(const f of fixes){
    const e=es.find(x=>x.pageNo===f.page&&norm(x.word)===norm(f.word));
    if(!e){out.skipped.push({page:f.page,word:f.word,why:'词条不存在'});continue;}
    const before={pos:e.pos,phonetic:e.phonetic,meaning:e.meaning};
    if(f.meaning!==undefined && !String(e.meaning||'').trim()) e.meaning=f.meaning;
    if(f.pos!==undefined){
      if(f.pos==='NA'){
        e.contentCompleteness=e.contentCompleteness||{};
        e.contentCompleteness.pos={state:'not_applicable',note:'短语，原页无词性',by:'manual',at:now,evidence:'P'+f.page};
      }else if(!String(e.pos||'').trim()){
        e.pos=f.pos;
        e.contentCompleteness=e.contentCompleteness||{};
        e.contentCompleteness.pos={state:'complete',note:f.note,by:'manual',at:now,evidence:'P'+f.page};
      }
    }
    if(f.phonetic==='NA'){
      e.contentCompleteness=e.contentCompleteness||{};
      e.contentCompleteness.phonetic={state:'not_applicable',note:'原页无音标（派生词/短语）',by:'manual',at:now,evidence:'P'+f.page};
    }
    /* 同步解决对应的“为空”问题；音标不适用同样视为已处理 */
    const solved=[];
    (e.issues||[]).forEach(i=>{
      if(i.status!=='open') return;
      const fieldOk=(i.field==='meaning'&&f.meaning!==undefined)||(i.field==='pos'&&f.pos!==undefined)||(i.field==='phonetic'&&f.phonetic==='NA');
      if(!fieldOk) return;
      i.status='resolved';i.resolvedAt=now;i.resolvedBy='assistant';
      i.resolution=f.phonetic==='NA'&&i.field==='phonetic'?'原页无音标（派生词/短语），标记不适用':'2026-12-05 按原页补录：'+(f.meaning||f.pos||'');
      solved.push(i.issueId);out.resolvedIssues++;
    });
    e.updatedAt=now;
    await DB.put('bookentries',e);
    out.changes.push({page:f.page,word:f.word,before,after:{pos:e.pos,phonetic:e.phonetic,meaning:e.meaning},
      cc:{pos:e.contentCompleteness&&e.contentCompleteness.pos&&e.contentCompleteness.pos.state,
          phonetic:e.contentCompleteness&&e.contentCompleteness.phonetic&&e.contentCompleteness.phonetic.state},
      note:f.note,solvedIssues:solved});
  }
  await DB.put('meta',{id:'fieldfix:'+tag,at:now,by:'assistant',note:'按原页补录空字段（含 not_applicable 标记）',changes:out.changes});
  const after=await TB.entries(B.id,true);
  out.after={emptyMeaning:after.filter(e=>!String(e.meaning||'').trim()).length,
    emptyPos:after.filter(e=>!String(e.pos||'').trim()&&!((e.contentCompleteness||{}).pos||{}).state).length,
    emptyPhon:after.filter(e=>!String(e.phonetic||'').trim()&&!((e.contentCompleteness||{}).phonetic||{}).state).length,
    phonNA:after.filter(e=>((e.contentCompleteness||{}).phonetic||{}).state==='not_applicable').length,
    posNA:after.filter(e=>((e.contentCompleteness||{}).pos||{}).state==='not_applicable').length,
    openIssues:after.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open').length,0)};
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
    const tag='ff-'+Date.now().toString(36);
    const out=await ev(`(${FIX.toString()})(${JSON.stringify({bookId,fixes:FIXES,tag})})`,600000);
    fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
    console.log(JSON.stringify({changed:out.changes.length,skipped:out.skipped.length,resolved:out.resolvedIssues,after:out.after,
      sample:out.changes.slice(0,3),skippedDetail:out.skipped},null,1));
    process.exit(0);
  }finally{chrome.kill();}
})();
