import fs from 'fs';
const PORT=process.env.CDP_PORT||'9502', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('EVAL: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value};
const results=[]; const check=(n,ok,d='')=>{results.push({name:n,ok:!!ok,detail:String(d).slice(0,500)});console.log(ok?'PASS':'FAIL',n,ok?'':'| '+String(d).slice(0,400))};
await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2600);

const setup=await ev(`(async()=>{
  // 两本教材，各有 Lesson
  for(const bid of ['audit-book-A','audit-book-B']){ const old=STATE.textbooks.find(b=>b.id===bid); if(old){STATE.textbooks=STATE.textbooks.filter(b=>b.id!==bid);await DB.del('textbooks',bid);} }
  const mk=(id,title,lessons)=>({id,title,publisher:'审计',edition:'1',level:'专四',toc:lessons.map((l,i)=>({id:id+'-L'+i,type:'lesson',title:l,number:String(i+1),startPage:10+i*10,endPage:19+i*10,order:i+1,partId:''})),stats:{},createdAt:Date.now()});
  const A=mk('audit-book-A','专四审计教材',['Lesson 1','Lesson 2','Lesson 3']);
  const B=mk('audit-book-B','专八审计教材',['Lesson 1','Lesson 2']);
  STATE.textbooks.push(A,B); await DB.put('textbooks',A); await DB.put('textbooks',B);
  const w=STATE.words.find(x=>x.word==='abandon')||STATE.words[0];
  const key='word:'+w.id;
  const old=STATE.mistakes.find(m=>m.id===key); if(old) await DB.del('mistakes',key); STATE.mistakes=STATE.mistakes.filter(m=>m.id!==key);
  await SRS.recordResult({type:'word',refId:w.id,prompt:w.meaning,answer:w.word},false,{given:'x',source:'audit',bookId:'audit-book-A',bookTitle:A.title,lessonId:'audit-book-A-L2',lessonTitle:'Lesson 3',entryId:'e1'});
  await SRS.recordResult({type:'word',refId:w.id,prompt:w.meaning,answer:w.word},false,{given:'x',source:'audit',bookId:'audit-book-B',bookTitle:B.title,lessonId:'audit-book-B-L0',lessonTitle:'Lesson 1',entryId:'e2'});
  const m=STATE.mistakes.find(x=>x.id===key);
  location.hash='#/mistakes'; renderRoute();
  const opts=[...document.querySelectorAll('#mk-lesson option')].map(o=>({v:o.value,t:o.textContent}));
  return {wid:w.id, bookId:m.bookId, lessonId:m.lessonId, sources:m.bookSources.map(x=>x.bookId+'::'+x.lessonId), opts};
})()`);
console.log('   SETUP',JSON.stringify(setup));
check('错题保留两个教材来源', setup.sources.includes('audit-book-A::audit-book-A-L2') && setup.sources.includes('audit-book-B::audit-book-B-L0'), JSON.stringify(setup.sources));
check('错题本提供 Lesson 筛选', setup.opts.some(o=>o.v==='audit-book-A::audit-book-A-L2'&&/专四/.test(o.t)) && setup.opts.some(o=>o.v==='audit-book-B::audit-book-B-L0'), JSON.stringify(setup.opts));

const filterA=await ev(`(()=>{
  const s=document.querySelector('#mk-lesson'); s.value='audit-book-A::audit-book-A-L2'; s.dispatchEvent(new Event('change'));
  return {book:document.querySelector('#mk-book').value, rows:document.querySelectorAll('.table tbody tr').length, text:document.querySelector('.table tbody')?.innerText.slice(0,160)};
})()`);
await sleep(300);
check('按 Lesson 筛选命中多来源错题', filterA.rows===1 && /Lesson 3/.test(filterA.text) && /Lesson 1/.test(filterA.text), JSON.stringify(filterA));
check('选择 Lesson 时教材同步切换', filterA.book==='audit-book-A', JSON.stringify(filterA));

const filterB=await ev(`(()=>{
  const s=document.querySelector('#mk-lesson'); s.value='audit-book-B::audit-book-B-L0'; s.dispatchEvent(new Event('change'));
  return {rows:document.querySelectorAll('.table tbody tr').length};
})()`);
await sleep(300);
check('切换到另一教材的 Lesson 仍命中同一错题', filterB.rows===1, JSON.stringify(filterB));

const noMatch=await ev(`(()=>{
  MISTAKE_FILTER.book='audit-book-A'; MISTAKE_FILTER.lesson='audit-book-A-L0'; renderRoute();
  return {rows:document.querySelectorAll('.table tbody tr').length, empty:document.body.innerText.includes('没有匹配')};
})()`);
check('无匹配时显示空状态', noMatch.rows===0, JSON.stringify(noMatch));

const status=await ev(`(()=>{
  MISTAKE_FILTER.book=''; MISTAKE_FILTER.lesson=''; MISTAKE_FILTER.status='shaky'; renderRoute();
  const rows=document.querySelectorAll('.table tbody tr').length;
  MISTAKE_FILTER.status='全部'; MISTAKE_FILTER.book='audit-book-A'; renderRoute();
  const bookRows=document.querySelectorAll('.table tbody tr').length;
  return {shaky:rows, bookRows};
})()`);
check('尚未掌握筛选可用', status.shaky>=1, JSON.stringify(status));
check('教材筛选包含多来源错题', status.bookRows>=1, JSON.stringify(status));

// cleanup
await ev(`(async()=>{
  const key='word:${setup.wid}'; const m=STATE.mistakes.find(x=>x.id===key); if(m){await DB.del('mistakes',key);STATE.mistakes=STATE.mistakes.filter(x=>x.id!==key);}
  for(const b of STATE.textbooks.filter(b=>b.id.startsWith('audit-book-'))) await DB.del('textbooks',b.id);
  STATE.textbooks=STATE.textbooks.filter(b=>!b.id.startsWith('audit-book-'));
  MISTAKE_FILTER={type:'全部',status:'全部',q:'',book:'',lesson:''};
  location.hash='#/dashboard'; renderRoute(); return true;
})()`);
const failed=results.filter(x=>!x.ok);
console.log('\n===== AUDIT9 SUMMARY =====');
console.log('total',results.length,'passed',results.length-failed.length,'failed',failed.length);
for(const f of failed) console.log('FAILED:',f.name,'|',f.detail);
try{await send('Browser.close')}catch(e){}
process.exit(failed.length?2:0);
