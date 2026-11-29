import fs from 'fs';
const PORT=process.env.CDP_PORT||'9499', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('EVAL: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value};
const results=[]; const check=(n,ok,d='')=>{results.push({name:n,ok:!!ok,detail:String(d).slice(0,500)});console.log(ok?'PASS':'FAIL',n,ok?'':'| '+String(d).slice(0,400))};
await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2600);

const r=await ev(`(async()=>{
  const w1=STATE.words.find(w=>w.word==='abandon')||STATE.words[0];
  const w2=STATE.words.find(w=>w.id!==w1.id&&w.word!=='commit')||STATE.words[1];
  // 清理并制造一条错题
  for(const w of [w1,w2]){ const k='word:'+w.id; const old=STATE.mistakes.find(m=>m.id===k); if(old) await DB.del('mistakes',k); STATE.mistakes=STATE.mistakes.filter(m=>m.id!==k); w.stats={seen:0,correct:0,wrong:0,streak:0,lastAt:0}; await DB.put('words',w); }
  await SRS.recordResult({type:'word',refId:w1.id,prompt:w1.meaning,answer:w1.word},false,{given:'zzz',source:'audit'});
  const before={w1Seen:w1.stats.seen,w1Wrong:w1.stats.wrong,w2Seen:w2.stats.seen,m1:STATE.mistakes.find(m=>m.id==='word:'+w1.id)};
  const a={id:'asg-audit7',taskId:'AUDIT7',title:'正确更新审计',createdAt:Date.now(),items:[
    {no:1,prompt:w1.meaning,answer:w1.word,type:'word',refId:w1.id,kind:'word'},
    {no:2,prompt:w2.meaning,answer:w2.word,type:'word',refId:w2.id,kind:'word'}
  ],count:2,perPage:10,showNumber:true,blanks:true,includeAnswerSheet:true,source:'all'};
  STATE.assignments.push(a); await DB.put('assignments',a);
  OCRV={stage:'setup',assignmentId:a.id,customKey:'',pages:[],active:0,provider:'manual',items:[],raw:'',error:'',busy:false,progress:'',report:null,homeworkId:null,manualText:'',bridgeText:'',testMsg:'',zoom:1};
  OCRV.items=[{qno:1,text:w1.word,confidence:1,needsReview:false,confirmed:true,page:1},{qno:2,text:w2.word,confidence:1,needsReview:false,confirmed:true,page:1}];
  doGradeOcr();
  await archiveHomework();
  const m1=STATE.mistakes.find(m=>m.id==='word:'+w1.id);
  const m2=STATE.mistakes.find(m=>m.id==='word:'+w2.id);
  const after={m1Interval:m1?.interval,m1Status:m1?.status,m1Wrong:m1?.wrongCount,m1Correct:m1?.correctCount,dueDays:m1?(m1.dueAt-Date.now())/86400000:null,
    w2Mistake:!!m2,w2Seen:w2.stats.seen,w2Correct:w2.stats.correct,w1Seen:w1.stats.seen,w1Correct:w1.stats.correct,before};
  // 再次归档同一报告
  await archiveHomework();
  const m1b=STATE.mistakes.find(m=>m.id==='word:'+w1.id);
  return {after, again:{interval:m1b?.interval,correct:m1b?.correctCount}, hw:STATE.homework.length};
})()`);
console.log('   RESULT',JSON.stringify(r,null,1));
check('批改正确会推进错题复习间隔', r.after.m1Interval===1 && Math.abs(r.after.dueDays-1)<0.02 && r.after.m1Correct===1, JSON.stringify(r.after));
check('正确批改更新单词答题统计', r.after.w1Correct===1 && r.after.w2Correct===1 && r.after.w2Seen>=1, JSON.stringify(r.after));
check('无错题的正确答案不创建错题', r.after.w2Mistake===false, JSON.stringify(r.after));
check('重复归档不重复推进间隔', r.again.interval===1 && r.again.correct===1, JSON.stringify(r.again));
check('作业仍只有一份', r.hw===1, r.hw);
// cleanup
await ev(`(async()=>{
  const a=STATE.assignments.find(x=>x.id==='asg-audit7'); if(a){await DB.del('assignments',a.id);STATE.assignments=STATE.assignments.filter(x=>x.id!==a.id);}
  for(const h of STATE.homework.filter(h=>h.taskId==='AUDIT7')) await DB.del('homework',h.id);
  STATE.homework=STATE.homework.filter(h=>h.taskId!=='AUDIT7');
  for(const id of ['word:'+STATE.words.find(w=>w.word==='abandon')?.id, 'word:'+STATE.words.find(w=>w.word==='ability')?.id]){ if(id==='word:undefined')continue; const m=STATE.mistakes.find(x=>x.id===id); if(m){await DB.del('mistakes',id);STATE.mistakes=STATE.mistakes.filter(x=>x.id!==id);} }
  OCRV={stage:'setup',assignmentId:'',customKey:'',pages:[],active:0,provider:'gemini',items:[],raw:'',error:'',busy:false,progress:'',report:null,homeworkId:null,manualText:'',bridgeText:'',testMsg:'',zoom:1};
  location.hash='#/dashboard'; renderRoute(); return true;
})()`);
const failed=results.filter(x=>!x.ok);
console.log('\n===== AUDIT7 SUMMARY =====');
console.log('total',results.length,'passed',results.length-failed.length,'failed',failed.length);
for(const f of failed) console.log('FAILED:',f.name,'|',f.detail);
try{await send('Browser.close')}catch(e){}
process.exit(failed.length?2:0);
