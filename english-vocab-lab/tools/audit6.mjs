import fs from 'fs';
const PORT=process.env.CDP_PORT||'9497', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map(); const evs=[];
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)} else if(m.method) evs.push(m)};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('EVAL: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value};
const results=[]; const check=(n,ok,d='')=>{results.push({name:n,ok:!!ok,detail:String(d).slice(0,500)});console.log(ok?'PASS':'FAIL',n,ok?'':'| '+String(d).slice(0,400))};
await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2600);

const setup=await ev(`(async()=>{
  PAPER_OPTS.title='重批审计卷'; PAPER_OPTS.count=2; PAPER_OPTS.type='zh'; PAPER_OPTS.source='all';
  await generatePaper(Object.assign({},PAPER_OPTS));
  const a=STATE.assignments[STATE.assignments.length-1];
  location.hash='#/ocr'; renderRoute();
  OCRV.assignmentId=a.id; OCRV.stage='setup'; OCRV.provider='bridge';
  const typo=a.items[1].answer.slice(0,-1);
  OCRV.bridgeText=JSON.stringify({pages:[{pageNumber:1,items:[
    {questionNumber:1,recognizedText:a.items[0].answer,confidence:0.95},
    {questionNumber:2,recognizedText:typo,confidence:0.95}
  ]}]});
  OCRV.items=normalizeOcrItems(OCRV.bridgeText).map(x=>({...x,confirmed:true}));
  OCRV.stage='confirm';
  doGradeOcr();
  await archiveHomework();
  const m=STATE.mistakes.find(x=>x.type==='word'&&x.answer===a.items[1].answer);
  return {aid:a.id, hw:OCRV.homeworkId, word:a.items[1].answer, wrong:m?.wrongCount, status:m?.status, mistakes:STATE.mistakes.length, hwCount:STATE.homework.length, reportStatus:OCRV.report.rows.map(r=>r.status)};
})()`);
console.log('   SETUP',JSON.stringify(setup));
check('首次归档累计 1 次错误', setup.wrong===1 && setup.reportStatus[1]==='wrong', JSON.stringify(setup));

const regrade=await ev(`(async()=>{
  const hw=STATE.homework.find(h=>h.id==='${setup.hw}');
  OCRV={stage:'confirm',assignmentId:hw.assignmentId,customKey:'',pages:[],active:0,provider:'bridge',items:hw.items.map(x=>({...x,confirmed:true})),raw:'',error:'',busy:false,progress:'',report:null,homeworkId:hw.id,manualText:'',bridgeText:'',testMsg:'',zoom:1};
  doGradeOcr();
  await archiveHomework();
  const m=STATE.mistakes.find(x=>x.type==='word'&&x.answer==='${setup.word}');
  return {wrong:m?.wrongCount, mistakes:STATE.mistakes.length, hwCount:STATE.homework.length, rows:OCRV.report.rows.map(r=>({s:r.status,sync:!!r.syncDone}))};
})()`);
console.log('   REGRADE',JSON.stringify(regrade));
check('重新批改不重复累计错误次数', regrade.wrong===1, JSON.stringify(regrade));
check('重新批改更新原作业而非新建', regrade.hwCount===setup.hwCount, JSON.stringify(regrade));

const judge=await ev(`(async()=>{
  const i=1; const row=OCRV.report.rows[i];
  row.status='ocr_error'; row.knowledgeError=false; row.confirmedKnowledge=false; row.notes=['审计：OCR 误识别'];
  recomputeReport(OCRV.report); await archiveHomework();
  const m=STATE.mistakes.find(x=>x.type==='word'&&x.answer==='${setup.word}');
  return {status:OCRV.report.rows[i].status, rate:OCRV.report.rate, wrong:m?.wrongCount, mistakes:STATE.mistakes.length};
})()`);
console.log('   OCR-ERROR',JSON.stringify(judge));
check('改判 OCR 误识别后不计入成绩', judge.status==='ocr_error' && judge.rate===1, JSON.stringify(judge));

const allSkip=await ev(`(()=>{
  const a=STATE.assignments.find(x=>x.id==='${setup.aid}');
  const r=gradeHomework(a,[]);
  OCRV.report=r; OCRV.stage='report'; renderRoute();
  const txt=document.querySelector('#content').innerText;
  return {rate:r.rate, total:r.total, text:txt.includes('正确率')&&txt.includes('—')};
})()`);
check('全部未识别时正确率显示为 —', allSkip.rate===0 && allSkip.text, JSON.stringify(allSkip));

// cleanup
await ev(`(async()=>{
  for(const h of STATE.homework.filter(h=>h.title==='重批审计卷')) await DB.del('homework',h.id);
  STATE.homework=STATE.homework.filter(h=>h.title!=='重批审计卷');
  const m=STATE.mistakes.find(x=>x.type==='word'&&x.answer==='${setup.word}'); if(m){await DB.del('mistakes',m.id); STATE.mistakes=STATE.mistakes.filter(x=>x.id!==m.id);}
  const a=STATE.assignments.find(x=>x.id==='${setup.aid}'); if(a){await DB.del('assignments',a.id); STATE.assignments=STATE.assignments.filter(x=>x.id!==a.id);}
  OCRV={stage:'setup',assignmentId:'',customKey:'',pages:[],active:0,provider:'gemini',items:[],raw:'',error:'',busy:false,progress:'',report:null,homeworkId:null,manualText:'',bridgeText:'',testMsg:'',zoom:1};
  location.hash='#/dashboard'; renderRoute(); return true;
})()`);
const failed=results.filter(r=>!r.ok);
console.log('\n===== AUDIT6 SUMMARY =====');
console.log('total',results.length,'passed',results.length-failed.length,'failed',failed.length);
for(const f of failed) console.log('FAILED:',f.name,'|',f.detail);
try{await send('Browser.close')}catch(e){}
process.exit(failed.length?2:0);
