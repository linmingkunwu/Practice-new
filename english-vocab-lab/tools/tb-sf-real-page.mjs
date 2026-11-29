import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

/* 真实硅基流动 + 教材批量识别路径（单页 p6）。
 * 走应用内 tbStartJob(siliconflow) → tbSiliconFlowPage，不是外部脚本。
 * Key 只在本地代理环境变量里，浏览器不接触。
 */

const ROOT = 'E:/Git/english-vocab-lab';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9491);
const PROFILE = process.env.PROFILE || 'E:/Git/english-vocab-lab/p-tb-sf-real';
const APP_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const IMG_URL = 'file:///E:/Git/english-vocab-lab/test-shots/batch20/pages/p006.jpg';
const OUT = process.env.OUT || 'test-shots/sf-real/tb-siliconflow-p006.json';
const RERUN = 'CDP_PORT=9491 node tools/tb-sf-real-page.mjs';
const PROC = process.env.PROXY || 'http://127.0.0.1:8790';
const MODEL = process.env.SF_MODEL || 'Qwen/Qwen3-VL-32B-Instruct';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ref = JSON.parse(fs.readFileSync(path.join(ROOT, 'test-shots/sf-real/reference-pages.json'), 'utf8'));
const expected = ref.pages['6'].entries.map((e) => e.word);
const nw = (w) => String(w || '').toLowerCase().replace(/[^a-z]/g, '');

const CHECKS = [];
const ck = (name, ok, detail) => { CHECKS.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 300)); };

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
  await sleep(3800);

  console.log(`真实调用：${MODEL} · p6 · 通过 ${PROC}`);
  const out = await ev(`(async()=>{
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const dataUrl=await new Promise((res,rej)=>{const x=new XMLHttpRequest();x.open('GET',${JSON.stringify(IMG_URL)},true);x.responseType='blob';
      x.onload=()=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=rej;f.readAsDataURL(x.response);};x.onerror=rej;x.send();});
    saveSettings({ocrProvider:'siliconflow',siliconflowProxyUrl:${JSON.stringify(PROC)},siliconflowModel:${JSON.stringify(MODEL)},
      allowCloudUpload:true,localOnly:false,siliconflowRetries:1,siliconflowTimeoutMs:300000});
    const book=await TB.createBook({title:'SF 真实单页验证（临时）'});
    const p={id:TB.newId('page'),bookId:book.id,pageNo:1,printedPage:6,width:2479,height:3508,hasText:false,hasImage:true,
      ocrStatus:'pending',ocrMethod:'',ocrRaw:'',entriesCount:0,createdAt:Date.now(),updatedAt:Date.now()};
    await TB.savePage(p); await TB.pageImage(p.id,dataUrl);
    const t0=Date.now();
    const job=await tbStartJob(book,[1],{provider:'siliconflow',batchSize:1,force:true});
    let j=null;
    for(let i=0;i<600;i++){ j=await DB.get('bookjobs',job.id); if(j && j.status!=='running') break; await sleep(1000); }
    const pages=await TB.pages(book.id,true); const pg=pages.find(p=>p.pageNo===1);
    const es=(await TB.entries(book.id,true)).filter(e=>e.pageNo===1).sort((a,b)=>(a.order||0)-(b.order||0));
    const usage=(OcrUsage.get()||{}).siliconflow||null;
    const result={bookId:book.id,wallMs:Date.now()-t0,
      job:{status:j.status,success:j.success,failed:j.failed,errors:(j.errors||[]).slice(-3),callMessage:j.callMessage||''},
      page:{ocrMethod:pg.ocrMethod,pageType:pg.pageType,entriesCount:pg.entriesCount,error:pg.error||'',
        rawChars:(pg.siliconflowRawFull||'').length,meta:pg.siliconflowMeta||null},
      entries:es.map(e=>({word:e.word,phonetic:e.phonetic,pos:e.pos,meaning:e.meaning,definition:e.definition,column:e.column,order:e.order,confidence:e.confidence,confirmed:e.confirmed})),
      usage};
    await TB.deleteBook(book.id,{keepMaster:true});
    return result;
  })()`);

  const got = out.entries.map((e) => e.word);
  const expectedSet = new Set(expected.map(nw));
  const gotSet = new Set(got.map(nw));
  const hit = [...expectedSet].filter((w) => gotSet.has(w));
  const missing = expected.filter((w) => !gotSet.has(nw(w)));
  const extra = got.filter((w) => !expectedSet.has(nw(w)));

  ck('1. 真实模型调用成功：任务 done、页面 ocrMethod=siliconflow',
    out.job.status === 'done' && out.job.success === 1 && out.page.ocrMethod === 'siliconflow', { job: out.job, page: out.page });
  ck('2. 真实用量与耗时被记录（不是 mock 的 999）',
    out.usage && out.usage.calls === 1 && out.usage.totalTokens > 1000 && out.page.meta && out.page.meta.elapsedMs > 10000,
    { usage: out.usage, elapsedMs: out.page.meta && out.page.meta.elapsedMs, wallMs: out.wallMs });
  ck('3. 原始返回完整落盘（未被截断为 20 万字符以内的一次性字段）',
    out.page.rawChars > 2000, { rawChars: out.page.rawChars });
  ck('4. 词条数与人工参照一致（5 条）',
    out.entries.length === expected.length, { got: out.entries.length, expected: expected.length, words: got });
  ck('5. 词集召回 ≥ 4/5，逐词列出缺漏与多出',
    hit.length >= 4, { expected, got, missing, extra, hit: hit.length });
  ck('6. 全部词条 confirmed=false，不因识别成功自动入库',
    out.entries.every((e) => e.confirmed === false), out.entries.map((e) => e.confirmed));
  ck('7. 字段结构完整（词头/音标/词性/释义都有值）',
    out.entries.filter((e) => e.word && e.phonetic && e.pos && e.meaning).length >= 4,
    out.entries.map((e) => ({ w: e.word, p: e.phonetic, pos: e.pos, m: String(e.meaning).slice(0, 20) })));
  ck('8. 无运行时异常', errors.length === 0, errors.slice(0, 3));

  const pass = CHECKS.filter((c) => c.ok).length;
  console.log(`\nTB-SF-REAL SUMMARY passed ${pass} failed ${CHECKS.length - pass} total ${CHECKS.length}`);
  fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify({
    at: new Date().toISOString(), rerun: RERUN, proxy: PROC, model: MODEL, page: 6,
    expected, checks: CHECKS, pass, total: CHECKS.length, errors: errors.slice(0, 5), result: out
  }, null, 1));

  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(pass === CHECKS.length ? 0 : 1);
})().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
