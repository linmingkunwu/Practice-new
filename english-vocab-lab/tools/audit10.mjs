import fs from 'fs';
const PORT=process.env.CDP_PORT||'9506', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true,userGesture:true}); if(r.exceptionDetails) throw new Error('EVAL: '+(r.exceptionDetails.exception?.description||r.exceptionDetails.text)); return r.result.value};
const results=[]; const check=(n,ok,d='')=>{results.push({name:n,ok:!!ok,detail:String(d).slice(0,500)});console.log(ok?'PASS':'FAIL',n,ok?'':'| '+String(d).slice(0,400))};
await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2600);

const bad=await ev(`(async()=>{
  window.__xss=0;
  const evil='x\\" onerror=\\"window.__xss=1';
  const payload={app:'English Vocabulary Lab',version:2,
    settings:{dailyGoal:'\\"><img src=x onerror="window.__xss=2">',theme:'dark',geminiEndpoint:'javascript:alert(1)',geminiModel:'<svg onload=alert(1)>'},
    words:[{id:evil,word:'xssword',meaning:'<img src=x onerror="window.__xss=3">',pos:'n.',phonetic:'',category:['<b>x</b>'],examples:[],collocations:[],synonyms:[],antonyms:[],derivatives:[],senses:[],errors:[],tags:[],difficulty:'基础',status:'new',stats:{seen:0,correct:0,wrong:0,streak:0,lastAt:0}}],
    phrases:[],groups:[],mistakes:[{id:'word:'+evil,type:'word',refId:evil,prompt:'p',answer:'a',wrongCount:1,correctCount:0,streak:0,lastAt:Date.now(),dueAt:Date.now(),interval:0,ease:2.5,firstAt:Date.now(),history:[],status:'shaky'}],
    assignments:[],homework:[{id:'hw-'+evil,createdAt:Date.now(),title:'<img src=x onerror="window.__xss=4">',taskId:'X',pages:[{dataUrl:evil}],report:{rows:[],total:0,correct:0,wrong:0,rate:0,uncertain:0,skipped:0,title:'x',taskId:'X'},items:[],ocrRaw:'',provider:'manual'}]};
  importBackup(payload).then(()=>window.__imp=true).catch(e=>window.__impErr=e.message);
  await new Promise(r=>setTimeout(r,400));
  const dlg=document.querySelector('#cf-ok'); if(!dlg) return {noDialog:true};
  dlg.click();
  for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,200)); if(window.__imp||window.__impErr) break;}
  location.hash='#/vocabulary'; renderRoute();
  await new Promise(r=>setTimeout(r,300));
  const w=STATE.words.find(x=>x.word==='xssword');
  return {xss:window.__xss||0, ok:!!window.__imp, err:window.__impErr||'', id:w?.id, idSafe:w?/^[A-Za-z0-9_:.~-]+$/.test(w.id):false, goal:SETTINGS.dailyGoal, theme:SETTINGS.theme, ep:SETTINGS.geminiEndpoint, model:SETTINGS.geminiModel, hw:STATE.homework[0]?.title, injected:!!document.querySelector('#content img[src="x"]')};
})()`);
console.log('   IMPORT',JSON.stringify(bad));
check('恶意备份可被拒绝或安全导入', bad.ok===true || !!bad.err, JSON.stringify(bad));
if(bad.ok){
  check('恶意 ID 被替换为安全 ID', bad.idSafe===true, JSON.stringify(bad));
  check('恶意图片与事件不执行', bad.xss===0 && !bad.injected, JSON.stringify(bad));
  check('恶意设置被净化', bad.goal===20 && bad.ep.includes('generativelanguage'), JSON.stringify(bad));
}

// 合法备份恢复冒烟（用当前状态导出一份再导入）
const good=await ev(`(async()=>{
  const payload={app:'English Vocabulary Lab',version:2,settings:{...SETTINGS},
    words:JSON.parse(JSON.stringify(STATE.words)),phrases:JSON.parse(JSON.stringify(STATE.phrases)),groups:[],mistakes:[],assignments:[],homework:[],sessions:[],textbooks:[],bookpages:[],bookentries:[],bookjobs:[],bookimages:[]};
  const before=STATE.words.length;
  importBackup(payload).then(()=>window.__imp2=true).catch(e=>window.__imp2Err=e.message);
  await new Promise(r=>setTimeout(r,300));
  const dlg=document.querySelector('#cf-ok'); if(dlg) dlg.click();
  for(let i=0;i<30;i++){await new Promise(r=>setTimeout(r,200)); if(window.__imp2||window.__imp2Err) break;}
  return {ok:!!window.__imp2, err:window.__imp2Err||'', before, after:STATE.words.length};
})()`);
check('合法备份可正常恢复', good.ok && good.after===good.before && good.after>0, JSON.stringify(good));

const failed=results.filter(x=>!x.ok);
console.log('\n===== AUDIT10 SUMMARY =====');
console.log('total',results.length,'passed',results.length-failed.length,'failed',failed.length);
for(const f of failed) console.log('FAILED:',f.name,'|',f.detail);
try{await send('Browser.close')}catch(e){}
process.exit(failed.length?2:0);
