import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9550, PROFILE='E:/Git/english-vocab-lab/p-restore-test';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--allow-file-access-from-files',APP],{stdio:'ignore'});
(async()=>{for(let i=0;i<80;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page'&&/English-Vocabulary-Lab/.test(x.url))||t.find(x=>x.type==='page');
const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await sleep(4000);
const o=await ev(`(async()=>{
 const list=()=>speechSynthesis.getVoices().map(v=>({name:v.name,lang:v.lang,local:v.localService}));
 let v=list();
 if(!v.length){await new Promise(r=>{const f=()=>{speechSynthesis.removeEventListener('voiceschanged',f);r()};speechSynthesis.addEventListener('voiceschanged',f);setTimeout(r,3000)});v=list();}
 const en=v.find(x=>x.lang.replace('_','-').toLowerCase().startsWith('en'));
 let started=false,ended=false,err=null;
 if(en){const u=new SpeechSynthesisUtterance('hello vocabulary');u.voice=speechSynthesis.getVoices().find(x=>x.name===en.name);u.lang=en.lang;u.rate=0.9;
  u.onstart=()=>started=true;u.onend=()=>ended=true;u.onerror=e=>err=e.error;
  speechSynthesis.speak(u);await new Promise(r=>setTimeout(r,4000));}
 return {voices:v,en:en||null,started,ended,err,speaking:speechSynthesis.speaking};
})()`);
console.log(JSON.stringify(o,null,1));
try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
