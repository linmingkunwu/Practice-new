import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/* 真实 Gemini OCR：Key 从本机文件读进浏览器内存，不打印、不写入任何产物。
 * 与 SiliconFlow 使用同一提示词、同一原图、同一输出结构。
 * 用法：PAGES=6,7,10,13,20,23 node tools/gemini-real-ocr.mjs
 */

const PORT = process.env.CDP_PORT || '9472';
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = 'E:/Git/english-vocab-lab/test-shots/sf-real';
const PAGES = (process.env.PAGES || '6').split(',').map(s => +s).filter(Boolean);
const PAD = n => String(n).padStart(3, '0');
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const prompt = fs.readFileSync(path.join(OUT, 'prompt.txt'), 'utf8');
const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');

const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(3800);

const model = process.env.GEMINI_MODEL || (await ev('SETTINGS.geminiModel')) || 'gemini-3.5-flash-lite';
const endpoint = (await ev('SETTINGS.geminiEndpoint')) || 'https://generativelanguage.googleapis.com/v1beta';
const promptVersion = (() => {
  let h = 2166136261;
  for (let i = 0; i < prompt.length; i++) { h ^= prompt.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'p' + (h >>> 0).toString(16);
})();

const results = await ev(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const keyPath='C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt';
  const kres=await fetch('file:///'+encodeURI(keyPath));
  const ktext=await kres.text();
  const m=ktext.match(/[A-Za-z0-9._-]{30,}/);
  if(!m) return {error:'key-not-found'};
  const key=m[0];
  const model=${JSON.stringify(model)};
  const endpoint=${JSON.stringify(endpoint)};
  const prompt=${JSON.stringify(prompt)};
  const out=[];
  for(const p of ${JSON.stringify(PAGES)}){
    const pad=String(p).padStart(3,'0');
    const bres=await fetch('file:///E:/Git/english-vocab-lab/test-shots/batch20/pages/p'+pad+'.jpg');
    const blob=await bres.blob();
    const dataUrl=await new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=no;f.readAsDataURL(blob)});
    const b64=dataUrl.split(',')[1];
    const attempts=[];let done=null;
    for(let a=0;a<=2 && !done;a++){
      const t0=Date.now();
      try{
        const r=await fetch(endpoint+'/models/'+encodeURIComponent(model)+':generateContent',{
          method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},
          body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt},{inline_data:{mime_type:'image/jpeg',data:b64}}]}],generationConfig:{temperature:0,maxOutputTokens:8192,responseMimeType:'application/json'}})
        });
        const txt=await r.text();let j=null;try{j=JSON.parse(txt)}catch(e){}
        const cand=j&&j.candidates&&j.candidates[0];
        const content=cand&&cand.content&&cand.content.parts?cand.content.parts.map(x=>x.text||'').join(''):'';
        attempts.push({attempt:a,http:r.status,elapsedMs:Date.now()-t0,usage:j&&j.usageMetadata||null,error:j&&j.error&&j.error.message||''});
        if(r.ok&&content){done={page:p,http:r.status,at:new Date().toISOString(),model,usage:j.usageMetadata||null,elapsedMs:Date.now()-t0,content,attempts};}
        else if(r.status===429||r.status>=500){await sleep(1500*(a+1));}
        else break;
      }catch(e){attempts.push({attempt:a,http:0,elapsedMs:Date.now()-t0,error:e.message});await sleep(800*(a+1));}
    }
    out.push(done||{page:p,http:0,error:'failed',attempts});
  }
  return {model,out};
})()`);

if (results.error) { console.error(results); process.exit(1); }
const summary = { at: new Date().toISOString(), model: results.model, promptVersion, pages: [] };
for (const r of results.out) {
  if (r.content) {
    r.promptVersion = promptVersion;
    r.imageSha256 = sha256(fs.readFileSync(path.join('E:/Git/english-vocab-lab/test-shots/batch20/pages', `p${PAD(r.page)}.jpg`)).toString('base64'));
    fs.writeFileSync(path.join(OUT, `gemini-p${PAD(r.page)}.raw.json`), JSON.stringify(r, null, 1));
    fs.writeFileSync(path.join(OUT, `gemini-p${PAD(r.page)}.model-text.txt`), r.content);
    console.log(`gemini p${r.page} OK http=${r.http} chars=${r.content.length} tokens=${r.usage && (r.usage.totalTokenCount || r.usage.total_tokens)} ms=${r.elapsedMs}`);
  } else {
    console.log(`gemini p${r.page} FAIL ${JSON.stringify(r.attempts || r.error)}`);
  }
  summary.pages.push({ page: r.page, ok: !!r.content, usage: r.usage || null, elapsedMs: r.elapsedMs || 0, attempts: r.attempts || [] });
}
fs.writeFileSync(path.join(OUT, 'gemini-run-summary.json'), JSON.stringify(summary, null, 1));
console.log('summary:', summary.pages.map(x => `p${x.page}:${x.ok ? 'OK' : 'FAIL'}`).join(' '));
