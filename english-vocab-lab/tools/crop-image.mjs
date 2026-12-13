import { spawn } from 'child_process';
import fs from 'fs';
/* 用 Chrome canvas 裁剪放大图片：node tools/crop-image.mjs p221.jpg 60 80 380 190 2 out.jpg */
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9616, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const [,,file,x,y,w,h,scale,out]=process.argv;
const APP='file:///E:/Git/english-vocab-lab/audit/pages/'+file;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<80;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await sleep(1500);
const data=await ev(`(async()=>{const im=document.querySelector('img'); await im.decode(); const cv=document.createElement('canvas'); cv.width=${w}*${scale}; cv.height=${h}*${scale}; cv.getContext('2d').drawImage(im,${x},${y},${w},${h},0,0,cv.width,cv.height); return cv.toDataURL('image/jpeg',0.95);})()`);
fs.writeFileSync(out,Buffer.from(data.split(',')[1],'base64'));
console.log('saved',out,fs.statSync(out).size);try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
