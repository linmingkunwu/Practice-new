import fs from 'fs';
const PORT=process.env.CDP_PORT||'9496', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(m.error):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value};
await send('Runtime.enable'); await send('Page.enable'); await sleep(2200);
const wid=await ev(`(async()=>{const w=STATE.words.find(x=>x.word==='commit')||STATE.words[0]; w.aiContent={model:'gemini-audit',definition:'to do something wrong or illegal',distinction:'commit 强调做出行为，promise 强调承诺',collocations:['commit a crime','be committed to'],examples:[{en:'He committed a serious error.',zh:'他犯了一个严重错误。'}]}; w.aiAdded={synonyms:[],antonyms:[],derivatives:[],collocations:[],errors:[],examples:false,definition:false}; await DB.put('words',w); location.hash='#/word/'+w.id; renderRoute(); return w.id})()`);
await sleep(500);
let s=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true}); fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/ai-card.png',Buffer.from(s.data,'base64'));
await send('Emulation.setDeviceMetricsOverride',{width:390,height:900,deviceScaleFactor:2,mobile:true});
await sleep(500);
s=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true}); fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/ai-card-mobile.png',Buffer.from(s.data,'base64'));
await ev(`(async()=>{const w=STATE.words.find(x=>x.id==='${wid}'); delete w.aiContent; delete w.aiAdded; await DB.put('words',w); return true})()`);
try{await send('Browser.close')}catch(e){}
process.exit(0);
