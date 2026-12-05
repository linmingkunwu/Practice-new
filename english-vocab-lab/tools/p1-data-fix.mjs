import { spawn } from 'child_process';
import fs from 'fs';

const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9610, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUT='E:/Git/english-vocab-lab/p1/p1-data-fix-2026-12-05.json';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

const csv=fs.readFileSync('E:/Git/english-vocab-lab/audit/entry-anomalies.csv','utf8').replace(/^\uFEFF/,'');
const lines=csv.split(/\r?\n/).filter(Boolean);
const head=lines[0].split(',');
const rows=lines.slice(1).map(l=>{
  const cells=[]; let cur='', q=false;
  for(let i=0;i<l.length;i++){const c=l[i];
    if(c==='"'){ if(q&&l[i+1]==='"'){cur+='"';i++;} else q=!q; }
    else if(c===','&&!q){cells.push(cur);cur='';}
    else cur+=c;}
  cells.push(cur);
  const o={}; head.forEach((h,i)=>o[h]=(cells[i]||'').trim()); return o;
});
console.log('csv rows',rows.length);

async function FIX(payload){
  const {bookId, rows, tag}=payload;
  const B=STATE.textbooks.find(x=>x.id===bookId)||STATE.textbooks[0];
  let es=await TB.entries(B.id,true);
  const out={tag, before:{entries:es.length,words:STATE.words.length}, marked:0, userMarked:0, deleted:[], issuesAdded:0, issueRows:0, skippedRows:[]};

  /* 1) 批量导入标记 */
  const now=Date.now();
  for(const e of es){
    if(!e.confirmed) continue;
    if((e.reviewStatus||'not_reviewed')==='verified'){
      if(e.confirmedBy!=='user'){ e.confirmedBy='user'; await DB.put('bookentries',e); out.userMarked++; }
    }else{
      if(e.confirmedBy!=='bulk_import'){
        e.confirmedBy='bulk_import';
        e.confirmedAt=e.bulkImportAt||e.updatedAt||now;
        await DB.put('bookentries',e); out.marked++;
      }
    }
  }

  /* 2) 删除垃圾词头 vi / vt. */
  const junk=es.filter(e=>(e.pageNo===270&&String(e.word).trim().toLowerCase()==='vi')||(e.pageNo===407&&String(e.word).trim().toLowerCase()==='vt.'));
  const snap=junk.map(e=>JSON.parse(JSON.stringify(e)));
  const affectedPages=[...new Set(junk.map(e=>e.pageNo))];
  for(const e of junk){
    if(e.masterWordId){ try{ await TB.removeSource(e.masterWordId,e.id); }catch(err){} }
  }
  if(junk.length) await TB.deleteEntries(junk.map(e=>e.id));
  out.deleted=snap.map(e=>({id:e.id,pageNo:e.pageNo,word:e.word,pos:e.pos,meaning:e.meaning,master:e.masterWordId||''}));

  /* 3) 98 条异常写入 issues[] */
  const norm=s=>String(s||'').trim().toLowerCase();
  const fieldMap={'释义':'meaning','音标':'phonetic','词性':'pos','例句':'example','词头':'word','单词':'word','翻译':'meaning'};
  const typeOf=(field,problem)=>{
    const p=String(problem||'');
    if(/幻觉|不存在|无此词/.test(p)) return 'hallucination';
    if(/重复/.test(p)) return 'duplicate';
    if(/为空|缺失|缺少|未识别/.test(p)) return 'missing_field';
    if(/混入|残留|串行/.test(p)) return 'content_pollution';
    if(/错误|不符|误/.test(p)) return 'incorrect';
    return 'other';
  };
  es=await TB.entries(B.id,true);
  const byKey=new Map();
  for(const e of es){ const k=e.pageNo+'|'+norm(e.word); if(!byKey.has(k))byKey.set(k,[]); byKey.get(k).push(e); }
  for(const r of rows){
    const page=Number(r['PDF页码']);
    const word=r['单词'];
    const list=byKey.get(page+'|'+norm(word))||[];
    if(!list.length){ out.skippedRows.push({page,word,why:'词条不存在'}); continue; }
    out.issueRows++;
    const field=fieldMap[r['字段']]||r['字段']||'other';
    const problem=r['问题']||'';
    const type=typeOf(field,problem);
    const sev=(r['严重度']==='高')?'blocking':'normal';
    for(const e of list){
      const issueId='iss-'+Math.abs([page,word,field,problem].join('|').split('').reduce((h,c)=>((h<<5)-h+c.charCodeAt(0))|0,0)).toString(36);
      e.issues=e.issues||[];
      if(e.issues.some(i=>i.issueId===issueId)) continue;
      e.issues.push({issueId,issueType:type,field,status:'open',severity:sev,
        description:problem+(r['证据']?`（证据：${r['证据']}）`:''),
        createdAt:now,resolvedAt:0,resolvedBy:'',resolution:'',
        source:'audit-2026-11-26',row:Number(r['页内序号'])||0});
      e.needsReview=true;
      await DB.put('bookentries',e);
      out.issuesAdded++;
    }
  }

  /* 4) 页计数与统计 */
  const ps=await TB.pages(B.id,true);
  for(const n of affectedPages){
    const p=ps.find(x=>x.pageNo===n); if(!p) continue;
    p.entriesCount=es.filter(e=>e.pageNo===n&&!e.deleted).length;
    p.updatedAt=Date.now();
    await TB.savePage(p);
  }
  await TB.recount(B);
  const after=await TB.entries(B.id,true);
  out.after={entries:after.length,words:STATE.words.length,confirmed:after.filter(e=>e.confirmed).length,
    withIssues:after.filter(e=>(e.issues||[]).length).length,issueCount:after.reduce((n,e)=>n+(e.issues||[]).length,0),
    bulkMarked:after.filter(e=>e.confirmedBy==='bulk_import').length,userMarked:after.filter(e=>e.confirmedBy==='user').length};
  await DB.put('meta',{id:'p1fix:'+tag,at:Date.now(),by:'assistant',note:'确认来源标记 + 删除垃圾词头 + 审计异常入 issues',snapshot:snap,summary:out});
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
    const bookId=await ev(`STATE.textbooks.filter(x=>(x.title||'').includes('整本导入')).sort((a,c)=>(c.createdAt||0)-(a.createdAt||0))[0].id`);
    const tag='fix-'+Date.now().toString(36);
    const out=await ev(`(${FIX.toString()})(${JSON.stringify({bookId,rows,tag})})`,900000);
    fs.writeFileSync(OUT,JSON.stringify({at:new Date().toISOString(),...out},null,1));
    console.log(JSON.stringify({before:out.before,marked:out.marked,userMarked:out.userMarked,deleted:out.deleted,
      issueRows:out.issueRows,issuesAdded:out.issuesAdded,skipped:out.skippedRows.length,after:out.after},null,1));
    process.exit(0);
  }finally{chrome.kill();}
})();
