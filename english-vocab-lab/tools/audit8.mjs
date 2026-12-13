import fs from 'fs';
const PORT=process.env.CDP_PORT||'9500', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('EVAL: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value};
const results=[]; const check=(n,ok,d='')=>{results.push({name:n,ok:!!ok,detail:String(d).slice(0,500)});console.log(ok?'PASS':'FAIL',n,ok?'':'| '+String(d).slice(0,400))};
await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2600);

/* 1. 辨析错题复习后类型不变 */
const syn=await ev(`(async()=>{
  for(const id of ['synonym:g-important','word:g-important']){ const m=STATE.mistakes.find(x=>x.id===id); if(m){await DB.del('mistakes',id);STATE.mistakes=STATE.mistakes.filter(x=>x.id!==id);} }
  await SRS.recordResult({type:'synonym',refId:'g-important',prompt:'语境选择',answer:'important'},false,{given:'significant',source:'audit'});
  const before=STATE.mistakes.find(m=>m.id==='synonym:g-important');
  REVIEW=null; location.hash='#/review'; renderRoute();
  startReview('all');
  const i=REVIEW.items.findIndex(x=>x.mistake&&x.mistake.id==='synonym:g-important');
  if(i>0){REVIEW.items.unshift(REVIEW.items.splice(i,1)[0]);REVIEW.idx=0;renderRoute();}
  const it=REVIEW.items[0];
  const input=document.querySelector('#rv-input'); input.value=it.answer; input.dispatchEvent(new Event('input'));
  checkReview();
  await new Promise(r=>setTimeout(r,400));
  const oldM=STATE.mistakes.find(m=>m.id==='synonym:g-important');
  const newWord=STATE.mistakes.find(m=>m.id==='word:g-important');
  return {kind:it.kind, answer:it.answer, beforeInterval:before?.interval, afterInterval:oldM?.interval, afterCorrect:oldM?.correctCount, wrongWord:!!newWord};
})()`);
console.log('   SYNONYM',JSON.stringify(syn));
check('辨析错题复习后仍为 synonym 类型', syn.afterInterval===1 && !syn.wrongWord, JSON.stringify(syn));
check('辨析错题答对后计数正确', syn.afterCorrect===1, JSON.stringify(syn));

/* 2. 整句听写错题记为 sentence，不污染单词错题 */
const sent=await ev(`(async()=>{
  const w=STATE.words.find(x=>(x.examples||[]).length>=1);
  const id='sentence:'+w.id;
  const old=STATE.mistakes.find(m=>m.id===id); if(old){await DB.del('mistakes',id);STATE.mistakes=STATE.mistakes.filter(m=>m.id!==id);}
  const wordMist=STATE.mistakes.find(m=>m.id==='word:'+w.id);
  location.hash='#/sentences'; renderRoute();
  await new Promise(r=>setTimeout(r,350));
  openSentenceDictation(w.examples[0]);
  await new Promise(r=>setTimeout(r,200));
  const input=document.querySelector('#sd-input'); input.value='zzz'; 
  document.querySelector('#sd-check').click();
  await new Promise(r=>setTimeout(r,700));
  const sentM=STATE.mistakes.find(m=>m.id===id);
  const wordAfter=STATE.mistakes.find(m=>m.id==='word:'+w.id);
  return {wid:w.id, sentence:!!sentM, sentenceAnswer:sentM?.answer, wordWrongBefore:wordMist?.wrongCount||0, wordWrongAfter:wordAfter?.wrongCount||0};
})()`);
console.log('   SENTENCE',JSON.stringify(sent));
check('整句听写错误记为 sentence 类型', sent.sentence===true, JSON.stringify(sent));
check('整句错误不增加单词错题次数', sent.wordWrongAfter===sent.wordWrongBefore, JSON.stringify(sent));

await ev(`(async()=>{
  for(const id of ['synonym:g-important','sentence:'+'${sent.wid}']){ const m=STATE.mistakes.find(x=>x.id===id); if(m){await DB.del('mistakes',id);STATE.mistakes=STATE.mistakes.filter(x=>x.id!==id);} }
  REVIEW=null; location.hash='#/dashboard'; renderRoute(); return true;
})()`);
const failed=results.filter(x=>!x.ok);
console.log('\n===== AUDIT8 SUMMARY =====');
console.log('total',results.length,'passed',results.length-failed.length,'failed',failed.length);
for(const f of failed) console.log('FAILED:',f.name,'|',f.detail);
try{await send('Browser.close')}catch(e){}
process.exit(failed.length?2:0);
