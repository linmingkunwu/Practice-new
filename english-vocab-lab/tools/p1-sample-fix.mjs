import { spawn } from 'child_process';
import fs from 'fs';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9655, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MODE=(process.argv.find(x=>x.startsWith('--mode='))||'--mode=dry').split('=')[1];
const FIX={
  '48|initiative':{meaning:'①主动性 ②倡议；带头 ③主动权'},
  '142|obscure':{phonetic:"/əb'skjuə/",pos:'a. / vt.',meaning:'a. ①不著名的，不重要的 ②费解的，模糊不清的 vt. 使模糊，掩盖'},
  '319|miniature':{pos:'a. / n.',meaning:'a. 小的 n. ①微小的模型 ②微型画'},
  '110|slim':{pos:'a. / vi.',meaning:'a. ①苗条的【同 slender】②薄的 ③（机会、希望等）微小的，少的 vi. 减肥'},
  '95|curse':{pos:'vi. / n.',meaning:'vi. 咒骂 n. ①咒骂 ②祸害'}
};
async function RUN(payload){
  const {fix,apply}=payload;
  const B=STATE.textbooks.filter(x=>(x.title||'').includes('整本导入'))[0]||STATE.textbooks[0];
  const es=await TB.entries(B.id,true);const rows=[];const changed=[];
  for(const e of es){
    const k=e.pageNo+'|'+String(e.word||'').toLowerCase(); const f=fix[k]; if(!f)continue;
    const before={phonetic:e.phonetic,pos:e.pos,meaning:e.meaning};
    const after={...before,...f};
    if(after.phonetic===before.phonetic&&after.pos===before.pos&&after.meaning===before.meaning)continue;
    rows.push({word:e.word,pageNo:e.pageNo,before,after,evidence:`原页 P${e.pageNo} 印刷词条`});
    if(apply){Object.assign(e,f);e.updatedAt=Date.now();changed.push(e);}
  }
  if(apply&&changed.length){for(let i=0;i<changed.length;i+=100)await TB.saveEntries(changed.slice(i,i+100));
    await DB.put('meta',{id:'psampfix:'+Date.now().toString(36),at:Date.now(),by:'assistant',note:'抽样对照原页补正截断的义项/词性',rows});}
  return {apply:!!apply,rows};
}
(async()=>{const c=spawn(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
try{for(let i=0;i<120;i++){try{const r=await fetch(`http://127.0.0.1:${PORT}/json/version`);if(r.ok)break}catch(e){}await sleep(300)}
const l=await(await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();const pg=l.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||l.find(x=>x.type==='page');
const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let id=0;const pend=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async(x,t=300000)=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4500);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`);if(ok)break;await sleep(500)}
const apply=MODE==='apply';const out=await ev(`(${RUN.toString()})(${JSON.stringify({fix:FIX,apply})})`,300000);
fs.writeFileSync('E:/Git/english-vocab-lab/p1/p1-sample-fix-2026-12-05.json',JSON.stringify(out,null,1));
console.log(JSON.stringify(out,null,1));process.exit(0);}finally{c.kill();}})();
