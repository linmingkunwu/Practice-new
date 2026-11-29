import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const list = await (await fetch(BASE + '/json/list')).json();
const target = list.find(t => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(4000);

const key = fs.readFileSync('C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt', 'utf8').trim();
await ev(`sessionStorage.setItem('evlab.key.gemini', ${JSON.stringify(key)}); SETTINGS.allowCloudUpload = true; 1`);

// 1) 真实失败：使用一个不存在的模型名，观察真实 HTTP 错误如何被分类
const realFail = await ev(`(async () => {
  const cv=document.createElement('canvas'); cv.width=40; cv.height=40;
  const cx=cv.getContext('2d'); cx.fillStyle='#fff'; cx.fillRect(0,0,40,40);
  cx.fillStyle='#000'; cx.font='12px sans-serif'; cx.fillText('test',2,20);
  const img=cv.toDataURL('image/jpeg',0.8);
  SETTINGS.geminiModel='gemini-nonexistent-model-for-error-test';
  const t0=Date.now();
  try { await tbGeminiPage({pageNo:1,id:'fail-probe'},{},img,{timeoutMs:30000}); return {ok:true,ms:Date.now()-t0}; }
  catch(e){ return {ok:false,error:String(e.message).slice(0,300),ms:Date.now()-t0}; }
})()`);

// 2) 本地错误分支：注入 429 / 503 / 超时（不发真实网络，仅验证分类与重试逻辑）
const branches = await ev(`(async () => {
  const realFetch = window.fetch;
  const cv=document.createElement('canvas'); cv.width=40; cv.height=40;
  const cx=cv.getContext('2d'); cx.fillStyle='#fff'; cx.fillRect(0,0,40,40);
  cx.fillStyle='#000'; cx.font='12px sans-serif'; cx.fillText('test',2,20);
  const img=cv.toDataURL('image/jpeg',0.8);
  SETTINGS.geminiModel='gemini-3.5-flash-lite';
  const out={};
  async function run(name, impl){
    window.fetch = impl;
    const t0=Date.now();
    try { await tbGeminiPage({pageNo:1,id:name},{},img,{timeoutMs:20000}); out[name]={ok:true,ms:Date.now()-t0}; }
    catch(e){ out[name]={ok:false,error:String(e.message).slice(0,200),ms:Date.now()-t0}; }
  }
  await run('rate429', async () => new Response(JSON.stringify({error:{message:'quota'}}), {status:429, headers:{'retry-after':'0','content-type':'application/json'}}));
  await run('server503', async () => new Response(JSON.stringify({error:{message:'overloaded'}}), {status:503, headers:{'content-type':'application/json'}}));
  await run('timeout', async (url,opt) => new Promise((res,rej)=>{ opt.signal.addEventListener('abort',()=>rej(Object.assign(new Error('aborted'),{name:'AbortError'}))); }));
  window.fetch = realFetch;
  return out;
})()`);

await ev(`sessionStorage.removeItem('evlab.key.gemini'); 1`);
const out = { realMissingModel: realFail, injectedBranches: branches, note: '真实失败用不存在的模型名触发真实 HTTP 错误；429/503/超时为本地注入的错误分支测试，不产生任何识别结果，不参与质量统计。' };
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/batch20/failure-probe.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(0);
