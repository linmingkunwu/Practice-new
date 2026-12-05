import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9632, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-pos-word-fix-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const POS=[
 ['14','halt','n. / v.'],['14','cease','v. / n.'],['24','editorial','a. / n.'],['24','apply','vi. / vt.'],
 ['30','institute','n. / vt.'],['50','conflict','n. / vi.'],['135','tone','n. / vt.'],['160','legitimate','a. / vt.'],
 ['160','abuse','vt. / n.'],['235','contest','n. / vt.'],['305','invalid','a. / n.'],['307','compact','a. / vt. / n.'],
 ['331','discount','n. / vt.'],['361','torment','n. / vt.'],['381','desktop','n. / a.'],['381','telegraph','n. / v.'],
 ['382','discourse','n. / vi.'],['385','jolly','a. / vt.'],['385','brute','n. / a.'],['385','daring','n. / a.'],['393','ultimatum','n.']
].map(([p,w,pos])=>({p:+p,w,pos}));

const MEANING=[
 [41,'attendant','服务人员；乘务员'],[93,'domain','领域；领地'],[110,'mood','心情；语气'],
 [173,'agent','代理商；政府代表；动因'],[216,'tough','困难的；坚韧的；强硬的'],[237,'professional','职业的；专业人员'],
 [262,'flutter','拍翅而飞；飘动；颤动'],[262,'wreck','破坏；使失事；残骸'],[262,'chase','追捕；追求'],
 [292,'suppress','镇压；查禁；抑制'],[294,'rag','破布，抹布；破旧衣服'],[312,'beam','束；梁；笑容'],
 [353,'sector','部门；防御地段'],[358,'naked','赤身的；赤裸的；无遮蔽的'],[358,'paddle','桨；用桨划'],
 [370,'legacy','遗产；遗留问题'],[370,'sour','酸的；馊的；乖戾的'],[388,'sitcom','情景喜剧']
].map(([p,w,m])=>({p:+p,w,m}));

const DISMISS_WORD=[
 [175,'bound','同形异义：p174 a. 一定的，p175 vi. 跳跃，各有独立义项，保留'],
 [175,'in vain','词组，含空格合理'],[236,'nature trail','词组，含空格合理'],[355,'broad grin','词组，含空格合理'],
 [389,'zip code','词组，含空格合理'],[398,'Grand Prix','专名，含空格合理'],[398,'kung fu','专名，含空格合理'],
 [403,'et al','拉丁缩写，含空格合理'],[403,'et cetera','拉丁短语，含空格合理']
].map(([p,w,reason])=>({p:+p,w,reason}));

async function FIX(payload){
  const {bookId,pos,meaning,dismissWord,tag}=payload;
  const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
  const es=await TB.entries(B.id,true); const now=Date.now(); const norm=s=>String(s||'').trim().toLowerCase();
  const out={tag,pos:[],meaning:[],renamed:[],dismissed:[],resolved:0,skipped:[]};

  for(const f of pos){
    const e=es.find(x=>x.pageNo===f.p&&norm(x.word)===norm(f.w));
    if(!e){out.skipped.push({type:'pos',...f});continue;}
    const before=e.pos; e.pos=f.pos; e.updatedAt=now;
    if(f.w==='conflict'&&!/抵触/.test(e.meaning||'')) e.meaning=String(e.meaning||'')+'；抵触';
    if(f.w==='tone'&&!/增强/.test(e.meaning||'')) e.meaning=String(e.meaning||'')+'；增强';
    (e.issues||[]).forEach(i=>{if(i.status==='open'&&i.field==='pos'){i.status='resolved';i.resolvedAt=now;i.resolvedBy='assistant';i.resolution='规范词性标记：'+f.pos;out.resolved++;}});
    await DB.put('bookentries',e);
    out.pos.push({p:f.p,w:f.w,before,after:f.pos});
  }

  for(const f of meaning){
    const e=es.find(x=>x.pageNo===f.p&&norm(x.word)===norm(f.w));
    if(!e){out.skipped.push({type:'meaning',...f});continue;}
    const before=e.meaning; e.meaning=f.m; e.updatedAt=now;
    (e.issues||[]).forEach(i=>{if(i.status==='open'&&i.field==='meaning'){i.status='resolved';i.resolvedAt=now;i.resolvedBy='assistant';i.resolution='去英文例句，保留中文义项';out.resolved++;}});
    await DB.put('bookentries',e);
    out.meaning.push({p:f.p,w:f.w,before,after:f.m});
  }

  /* rebuke 拼写修复（词条 + 主档） */
  const re=es.find(x=>x.pageNo===35&&norm(x.word)==='rebu ke');
  if(re){
    const before=re.word; re.word='rebuke'; re.updatedAt=now;
    for(const k of ['normalized','norm','wordKey']) if(k in re) re[k]='rebuke';
    (re.issues||[]).forEach(i=>{if(i.status==='open'&&i.field==='word'){i.status='resolved';i.resolvedAt=now;i.resolvedBy='assistant';i.resolution='词头空格误拆，修正为 rebuke';out.resolved++;}});
    await DB.put('bookentries',re);
    const mw=STATE.words.find(x=>x.id===re.masterWordId);
    if(mw){mw.word='rebuke';for(const k of ['normalized','norm','wordKey']) if(k in mw) mw[k]='rebuke';await DB.put('words',mw);}
    out.renamed.push({p:35,before,after:'rebuke',master:re.masterWordId});
  }

  for(const f of dismissWord){
    const e=es.find(x=>x.pageNo===f.p&&norm(x.word)===norm(f.w));
    if(!e){out.skipped.push({type:'word',...f});continue;}
    let n=0;
    (e.issues||[]).forEach(i=>{if(i.status==='open'&&i.field==='word'){i.status='resolved';i.resolvedAt=now;i.resolvedBy='assistant';i.resolution=f.reason;n++;out.resolved++;}});
    if(n){e.updatedAt=now;await DB.put('bookentries',e);}
    out.dismissed.push({p:f.p,w:f.w,n});
  }

  await DB.put('meta',{id:'posword:'+tag,at:now,by:'assistant',note:'规范词性、修正 rebuke 拼写、清理英文释义',pos:out.pos,meaning:out.meaning,renamed:out.renamed});
  const after=await TB.entries(B.id,true);
  out.after={openPos:after.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open'&&i.field==='pos').length,0),
    openWord:after.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open'&&i.field==='word').length,0),
    openAll:after.reduce((n,e)=>n+(e.issues||[]).filter(i=>i.status==='open').length,0)};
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
  const tag='pw-'+Date.now().toString(36);
  const out=await ev(`(${FIX.toString()})(${JSON.stringify({bookId,pos:POS,meaning:MEANING,dismissWord:DISMISS_WORD,tag})})`,300000);
  fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
  console.log(JSON.stringify({pos:out.pos.length,meaning:out.meaning.length,renamed:out.renamed,dismissed:out.dismissed.length,resolved:out.resolved,after:out.after,skipped:out.skipped},null,1));
  process.exit(0);
 }finally{chrome.kill();}
})();
