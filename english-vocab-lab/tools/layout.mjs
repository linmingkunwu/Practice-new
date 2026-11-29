import fs from 'fs';
const PORT=process.env.CDP_PORT||'9505', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(new Error(JSON.stringify(m.error))):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value};
const results=[]; const check=(n,ok,d='')=>{results.push({name:n,ok:!!ok,detail:String(d).slice(0,300)});console.log(ok?'PASS':'FAIL',n,ok?'':'| '+String(d).slice(0,220))};
await send('Runtime.enable'); await send('Page.enable'); await send('Page.navigate',{url:'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html'}); await sleep(2400);
const pages=['dashboard','vocabulary','dictation','synonyms','collocations','sentences','exercises','ocr','mistakes','review','myvocab','analytics','history','settings','textbooks'];
const widths=[[390,844],[768,1024],[1024,768],[1440,900]];
for(const [w,h] of widths){
  await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:w<900});
  for(const name of pages){
    await ev(`location.hash='#/${name}'; renderRoute()`); await sleep(120);
    const m=await ev(`({sw:document.documentElement.scrollWidth, iw:window.innerWidth, body:document.body.scrollWidth, content:document.querySelector('#content')?.scrollWidth||0, w:document.querySelector('#content')?.clientWidth||0})`);
    const over=Math.max(m.sw,m.body)-m.iw;
    check(`${w}px ${name} 无横向溢出`, over<=1, JSON.stringify(m));
  }
}
await send('Emulation.clearDeviceMetricsOverride');
try{await send('Browser.close')}catch(e){}
const failed=results.filter(x=>!x.ok);
console.log('\n===== LAYOUT SUMMARY =====');
console.log('total',results.length,'passed',results.length-failed.length,'failed',failed.length);
for(const f of failed) console.log('FAILED:',f.name,f.detail);
process.exit(failed.length?2:0);
