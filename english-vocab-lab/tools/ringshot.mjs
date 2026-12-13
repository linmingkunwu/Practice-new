import fs from 'fs';
const PORT=process.env.CDP_PORT||'9495', BASE=`http://127.0.0.1:${PORT}`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const t=await (await fetch(BASE+'/json/list')).json(); const page=t.find(x=>x.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
let id=0; const p=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id&&p.has(m.id)){const q=p.get(m.id);p.delete(m.id);m.error?q.reject(m.error):q.resolve(m.result)}};
const send=(method,params={})=>new Promise((res,rej)=>{const i=++id;p.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value};
await send('Runtime.enable'); await send('Page.enable'); await sleep(2200);
await ev(`(async()=>{await logSession({kind:'audit',count:10,correct:9,ref:'ring'}); location.hash='#/dashboard'; renderRoute(); return true})()`);
await sleep(500);
let s=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/ring-50.png',Buffer.from(s.data,'base64'));
await ev(`(async()=>{const ss=await DB.all('sessions');for(const x of ss.filter(x=>x.ref==='ring'))await DB.del('sessions',x.id);STATE.sessions=STATE.sessions.filter(x=>x.ref!=='ring');location.hash='#/dashboard';renderRoute();return true})()`);
await sleep(300);
s=await send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/ring-0.png',Buffer.from(s.data,'base64'));
try{await send('Browser.close')}catch(e){}
process.exit(0);
