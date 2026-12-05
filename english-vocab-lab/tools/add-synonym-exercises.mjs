import { spawn } from 'child_process';
const CHROME='C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT=9573, PROFILE='E:/Git/english-vocab-lab/p-full-import';
const APP='file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const c=spawn(CHROME,['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+PROFILE,'--no-first-run','--no-default-browser-check','--disable-gpu','--allow-file-access-from-files',APP],{stdio:'ignore'});
const ADD={
 'decent / respectable':[
  {type:'choice',sentence:'He earns a _____ salary, enough to support his family comfortably.',zh:'他的薪水还不错，足够让家人过得舒适。',options:['decent','respectable'],answer:0,explanation:'“足够维持体面生活、达到基本标准”用 decent；respectable 强调受人尊敬。'},
  {type:'choice',sentence:'She comes from a _____ family known for its charity work.',zh:'她出身于一个因慈善而受人尊敬的家庭。',options:['decent','respectable'],answer:1,explanation:'“因品行或社会贡献受尊重”用 respectable。'}
 ],
 'confess / acknowledge':[
  {type:'choice',sentence:'He decided to _____ that he had taken the money.',zh:'他决定坦白自己拿了那笔钱。',options:['confess','acknowledge'],answer:0,explanation:'承认过错或秘密用 confess。'},
  {type:'choice',sentence:'The company must _____ responsibility for the accident.',zh:'公司必须承认对事故负有责任。',options:['confess','acknowledge'],answer:1,explanation:'承认事实或责任用 acknowledge，不一定是认罪。'}
 ],
 'leaflet / booklet / brochure':[
  {type:'zhchoice',sentence:'街头派发的单页宣传品，应选：',options:['leaflet','booklet','brochure'],answer:0,explanation:'leaflet 指单页或少量页的传单。'},
  {type:'zhchoice',sentence:'旅游或产品介绍的精美宣传册，应选：',options:['leaflet','booklet','brochure'],answer:2,explanation:'brochure 指印刷精美的宣传册或指南。'}
 ],
 'fort / fortress / stronghold':[
  {type:'zhchoice',sentence:'大型坚固的防御工事，应选：',options:['fort','fortress','stronghold'],answer:1,explanation:'fortress 指大型坚固的要塞。'},
  {type:'zhchoice',sentence:'武装势力盘踞的据点或根据地，应选：',options:['fort','fortress','stronghold'],answer:2,explanation:'stronghold 可指势力或武装的据点。'}
 ]
};
(async()=>{for(let i=0;i<120;i++){try{const r=await fetch('http://127.0.0.1:'+PORT+'/json/version');if(r.ok)break}catch(e){}await sleep(300)}
const t=await(await fetch('http://127.0.0.1:'+PORT+'/json/list')).json();const pg=t.find(x=>x.type==='page');const ws=new WebSocket(pg.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
let id=0,pend=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}};
const send=(me,pa={})=>new Promise((r,j)=>{const i=++id;pend.set(i,{resolve:r,reject:j});ws.send(JSON.stringify({id:i,method:me,params:pa}))});
const ev=async x=>{const r=await send('Runtime.evaluate',{expression:x,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
await send('Runtime.enable');await send('Page.navigate',{url:APP});await sleep(4000);
for(let i=0;i<60;i++){const ok=await ev(`(()=>{try{return !!(window.STATE&&STATE.textbooks&&STATE.textbooks.length)}catch(e){return false}})()`,5000);if(ok)break;await sleep(500)}
const o=await ev(`(async()=>{const ADD=${JSON.stringify(ADD)};const out=[];
 for(const g of STATE.groups.filter(x=>x.source==='ai_supplement')){
   if((g.exercises||[]).length) continue; const add=ADD[g.title]; if(!add) continue;
   g.exercises=add; await DB.put('groups',g); out.push({t:g.title,n:add.length});
 }
 return out;})()`);
console.log(JSON.stringify(o,null,1));try{await send('Browser.close')}catch(e){};c.kill();process.exit(0)})();
