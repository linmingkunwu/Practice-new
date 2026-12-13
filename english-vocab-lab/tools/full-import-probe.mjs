import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

/* 整本 PDF 导入前的真实探测：不写任何数据。
 * 目的：确认 216MB 文件能否在 file:// 下读取、页数、文字层质量、单页渲染耗时与图片大小。 */

const ROOT = 'E:/Git/english-vocab-lab';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9500);
const PROFILE = process.env.PROFILE || 'E:/Git/english-vocab-lab/p-probe-full';
const APP_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const PDF_URL = 'file:///D:/qqdownloads/' + encodeURIComponent('HY新版专四词汇8000.pdf');
const OUT = 'test-shots/full-import/probe.json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP_URL], { stdio: 'ignore' });

(async () => {
  let ready = false;
  for (let i = 0; i < 90; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { ready = true; break; } } catch (e) { }
    await sleep(250);
  }
  if (!ready) { console.error('CDP not ready'); chrome.kill(); process.exit(1); }
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((x) => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const i = ++id; pend.set(i, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  await send('Runtime.enable');
  await send('Page.navigate', { url: APP_URL });
  await sleep(3500);

  const out = await ev(`(async()=>{
    const t0=Date.now();
    let blob=null, err='';
    try{ blob=await (await fetch(${JSON.stringify(PDF_URL)})).blob(); }catch(e){ err=e.message; }
    if(!blob) return {stage:'fetch', error:err, elapsedMs:Date.now()-t0};
    const file=new File([blob], 'HY新版专四词汇8000.pdf', {type:'application/pdf'});
    const pdfjsLib=await tbEnsurePdfJs();
    const t1=Date.now();
    const buf=await file.arrayBuffer();
    const tBuf=Date.now()-t1;
    const t2=Date.now();
    let doc=null, openErr='';
    try{ doc=await pdfjsLib.getDocument({data:buf}).promise; }catch(e){ openErr=e.message; }
    const tOpen=Date.now()-t2;
    if(!doc) return {stage:'open', error:openErr, size:blob.size, tBuf, tOpen};
    /* 采样第 2、6、13、100 页：文字层质量 + 渲染耗时 + 图片体积 */
    const samples=[];
    for(const n of [2,6,13,100].filter(x=>x<=doc.numPages)){
      const t3=Date.now();
      const p=await tbReadPage(doc,n);
      samples.push({n, chars:p.chars, hasText:p.hasText, quality:p.textQuality&&p.textQuality.reason,
        textHead:(p.text||'').slice(0,80).replace(/\\n/g,' / '),
        width:p.width, height:p.height, jpegChars:p.dataUrl.length, ms:Date.now()-t3});
    }
    return {stage:'ok', size:blob.size, numPages:doc.numPages, tBuf, tOpen, totalMs:Date.now()-t0, samples};
  })()`);

  console.log(JSON.stringify(out, null, 1));
  fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify({ at: new Date().toISOString(), probe: out, errors: errors.slice(0, 5) }, null, 1));
  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(0);
})().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
