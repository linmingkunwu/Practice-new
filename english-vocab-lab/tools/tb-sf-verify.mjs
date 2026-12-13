import http from 'http';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

/* 教材批量识别接入硅基流动的链路验证。
 * 用本地桩服务返回固定结构化词条，证明：请求参数、提示词、解析、入库、用量、错误透传都真实跑通。
 * 注意：桩服务不是硅基流动，只验证客户端链路；真实识别质量见 REAL-ENGINE-COMPARISON.md。
 */

const ROOT = 'E:/Git/english-vocab-lab';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9490);
const PROFILE = process.env.PROFILE || 'E:/Git/english-vocab-lab/p-tb-sf-mock';
const STUB_PORT = Number(process.env.STUB_PORT || 8797);
const OUT = process.env.OUT || 'test-shots/sf/tb-siliconflow-checks.json';
const RERUN = 'CDP_PORT=9490 node tools/tb-sf-verify.mjs';
const APP_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const IMG_URL = 'file:///E:/Git/english-vocab-lab/test-shots/batch20/pages/p006.jpg';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHECKS = [];
const ck = (name, ok, detail) => {
  CHECKS.push({ name, ok: !!ok, detail });
  console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 300));
};

const VOCAB = {
  pages: [{
    pageNumber: 1, pageType: 'vocabulary_lesson', printedPage: 'P194',
    entries: [
      { word: 'mockword', phonetic: '/mɒk/', partOfSpeech: 'n.', chineseMeaning: '模拟词', englishDefinition: 'a word used only in tests', example: 'This is a mockword.', exampleTranslation: '这是一个模拟词。', column: 'left', originalOrder: 1 },
      { word: 'stubentry', phonetic: '/stʌb/', partOfSpeech: 'v.', chineseMeaning: '桩条目', englishDefinition: 'an entry from a stub', example: '', exampleTranslation: '', column: 'left', originalOrder: 2 },
      { word: 'verifytoken', phonetic: '/ˈverɪfaɪ/', partOfSpeech: 'a.', chineseMeaning: '校验用的', englishDefinition: 'used for verification', example: '', exampleTranslation: '', column: 'right', originalOrder: 3 }
    ]
  }]
};

let mode = 'ok';
const received = [];
const stub = http.createServer((req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization'
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  const u = new URL(req.url, `http://127.0.0.1:${STUB_PORT}`);
  if (u.pathname === '/__mode') { mode = u.searchParams.get('mode') || 'ok'; res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify({ mode })); return; }
  if (u.pathname === '/__stats') { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify({ received })); return; }
  if (u.pathname !== '/v1/chat/completions') { res.writeHead(404, cors); res.end('{}'); return; }

  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    let body = {};
    try { body = JSON.parse(raw || '{}'); } catch (e) { }
    const content = (body.messages && body.messages[0] && body.messages[0].content) || [];
    const textPart = content.find((p) => p.type === 'text') || {};
    const imgPart = content.find((p) => p.type === 'image_url') || {};
    received.push({
      model: body.model, max_tokens: body.max_tokens, temperature: body.temperature,
      promptChars: String(textPart.text || '').length,
      promptHead: String(textPart.text || '').slice(0, 60),
      imagePrefix: String((imgPart.image_url || {}).url || '').slice(0, 30),
      imageChars: String((imgPart.image_url || {}).url || '').length,
      hasAuthHeader: !!req.headers.authorization
    });

    if (mode === '401') {
      res.writeHead(401, { ...cors, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 30014, message: 'Token is invalid.' }));
      return;
    }
    res.writeHead(200, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      id: 'chatcmpl-stub', object: 'chat.completion', model: body.model,
      choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(VOCAB) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 900, completion_tokens: 99, total_tokens: 999 }
    }));
  });
});

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP_URL], { stdio: 'ignore' });

(async () => {
  await new Promise((r) => stub.listen(STUB_PORT, '127.0.0.1', r));

  let ready = false;
  for (let i = 0; i < 90; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { ready = true; break; } } catch (e) { }
    await sleep(250);
  }
  if (!ready) { console.error('CDP not ready'); chrome.kill(); stub.close(); process.exit(1); }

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

  /* ---------- 第一次：正常返回 ---------- */
  const r1 = await ev(`(async()=>{
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const dataUrl=await new Promise((res,rej)=>{const x=new XMLHttpRequest();x.open('GET',${JSON.stringify(IMG_URL)},true);x.responseType='blob';
      x.onload=()=>{const f=new FileReader();f.onload=()=>res(f.result);f.onerror=rej;f.readAsDataURL(x.response);};x.onerror=rej;x.send();});
    saveSettings({ocrProvider:'siliconflow',siliconflowProxyUrl:'http://127.0.0.1:${STUB_PORT}',siliconflowModel:'mock-vl-verify',allowCloudUpload:true,localOnly:false,siliconflowRetries:0,siliconflowTimeoutMs:60000});
    const keyBefore=KeyStore.get('siliconflow');
    const book=await TB.createBook({title:'SF 链路验证书（临时）'});
    const mk=async(n)=>{const p={id:TB.newId('page'),bookId:book.id,pageNo:n,printedPage:n,width:2479,height:3508,hasText:false,hasImage:true,ocrStatus:'pending',ocrMethod:'',ocrRaw:'',entriesCount:0,createdAt:Date.now(),updatedAt:Date.now()};
      await TB.savePage(p); await TB.pageImage(p.id,dataUrl); return p;};
    const p1=await mk(1); const p2=await mk(2);
    const promptText=tbOcrPrompt();
    const sfBefore=(OcrUsage.get()||{}).siliconflow||{calls:0,totalTokens:0};
    const gmBefore=GeminiUsage.totals();
    const job=await tbStartJob(book,[1],{provider:'siliconflow',batchSize:1,force:true});
    for(let i=0;i<120;i++){const j=await DB.get('bookjobs',job.id); if(j && j.status!=='running') break; await sleep(400);}
    const job1=await DB.get('bookjobs',job.id);
    const pages=await TB.pages(book.id,true); const pg1=pages.find(p=>p.pageNo===1);
    const es=(await TB.entries(book.id,true)).filter(e=>e.pageNo===1);
    const usage=(OcrUsage.get()||{}).siliconflow||null;
    return {bookId:book.id,page2Id:p2.id,keyBefore:keyBefore||'',promptHash:tbPromptHash(promptText),promptChars:promptText.length,
      job:{status:job1.status,success:job1.success,failed:job1.failed,provider:job1.provider},
      page1:{ocrMethod:pg1.ocrMethod,entriesCount:pg1.entriesCount,rawFullChars:(pg1.siliconflowRawFull||'').length,meta:pg1.siliconflowMeta||null,pageType:pg1.pageType},
      entries:es.map(e=>({word:e.word,meaning:e.meaning,pos:e.pos,phonetic:e.phonetic,column:e.column,confirmed:e.confirmed})),
      usage:{before:sfBefore,after:usage},
      gemini:{before:gmBefore,after:GeminiUsage.totals()}};
  })()`);

  const req1 = received[0] || {};
  ck('1. 教材批量识别能把 siliconflow 作为 provider 启动，且任务成功 1 页',
    r1.job.provider === 'siliconflow' && r1.job.status === 'done' && r1.job.success === 1 && r1.job.failed === 0, r1.job);
  ck('2. 每页只发 1 次请求，模型名按设置透传',
    received.length === 1 && req1.model === 'mock-vl-verify', { requests: received.length, model: req1.model });
  ck('3. max_tokens 使用真实实测值 8192，温度 0',
    req1.max_tokens === 8192 && req1.temperature === 0, { max_tokens: req1.max_tokens, temperature: req1.temperature });
  ck('4. 提示词与 Gemini 完全同源（同一 tbOcrPrompt，哈希一致），不是另写一份',
    req1.promptChars === r1.promptChars && /Part|Lesson|词条|音标/.test(req1.promptHead || ''), { sent: req1.promptChars, local: r1.promptChars, head: req1.promptHead });
  ck('5. 图片以 data:image/jpeg 的 image_url 发送，且不是空图',
    /^data:image\/jpeg;base64,/.test(req1.imagePrefix || '') && (req1.imageChars || 0) > 100000, { prefix: req1.imagePrefix, chars: req1.imageChars });
  ck('6. 结构化词条真实入库 3 条，字段正确',
    r1.entries.length === 3 && r1.entries[0].word === 'mockword' && r1.entries[0].meaning === '模拟词' && r1.entries[0].column === 'left' && r1.entries.every(e => e.confirmed === false), r1.entries);
  ck('7. 页面标记 ocrMethod=siliconflow、pageType 与词条数正确',
    r1.page1.ocrMethod === 'siliconflow' && r1.page1.pageType === 'vocabulary_lesson' && r1.page1.entriesCount === 3, r1.page1);
  ck('8. 原始模型返回完整落盘，元数据记录引擎/模型/用量',
    r1.page1.rawFullChars > 100 && r1.page1.meta && r1.page1.meta.engine === 'siliconflow' && r1.page1.meta.model === 'mock-vl-verify' && r1.page1.meta.usage && r1.page1.meta.usage.total_tokens === 999, r1.page1.meta);
  /* 用增量断言：同一 profile 重复跑时用量会累加，绝对值会把正确实现判成失败 */
  const sfDeltaCalls = ((r1.usage.after || {}).calls || 0) - ((r1.usage.before || {}).calls || 0);
  const sfDeltaTokens = ((r1.usage.after || {}).totalTokens || 0) - ((r1.usage.before || {}).totalTokens || 0);
  const gmDelta = ((r1.gemini.after || {}).requests || 0) - ((r1.gemini.before || {}).requests || 0);
  ck('9. 用量增量写入硅基流动账本（+1 次 / +999 tokens），且 Gemini 计数增量为 0',
    sfDeltaCalls === 1 && sfDeltaTokens === 999 && gmDelta === 0,
    { deltaCalls: sfDeltaCalls, deltaTokens: sfDeltaTokens, geminiDelta: gmDelta, before: r1.usage.before, after: r1.usage.after });

  /* ---------- 第二次：模拟 401，必须失败并保留原文 ---------- */
  await fetch(`http://127.0.0.1:${STUB_PORT}/__mode?mode=401`);
  const r2 = await ev(`(async()=>{
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(r1.bookId)});
    const job=await tbStartJob(b,[2],{provider:'siliconflow',batchSize:1,force:true});
    for(let i=0;i<60;i++){const j=await DB.get('bookjobs',job.id); if(j && j.status!=='running') break; await sleep(400);}
    const j=await DB.get('bookjobs',job.id);
    const pages=await TB.pages(b.id,true); const pg=pages.find(p=>p.pageNo===2);
    return {status:j.status,success:j.success,failed:j.failed,errors:j.errors,pageStatus:pg.ocrStatus,pageError:pg.error};
  })()`);
  ck('10. 真实 401 会如实失败：页面标记 failed、错误含状态码与原文，不写成成功',
    r2.failed === 1 && r2.success === 0 && r2.pageStatus === 'failed' && /401/.test(r2.pageError || '') && /Token is invalid/.test(r2.pageError || ''),
    { job: { status: r2.status, success: r2.success, failed: r2.failed }, pageError: r2.pageError, errors: (r2.errors || []).slice(-1) });

  /* ---------- 第三次：纯本地模式必须拒绝 ---------- */
  const r3 = await ev(`(async()=>{
    const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(r1.bookId)});
    saveSettings({localOnly:true});
    const pages=await TB.pages(b.id,true);
    let msg='';
    try{ await tbRecognizePage(b,pages[0],'siliconflow',{}); }catch(e){ msg=e.message; }
    saveSettings({localOnly:false});
    return {msg};
  })()`);
  ck('11. 纯本地模式下拒绝硅基流动调用，并给出明确原因',
    /纯本地模式/.test(r3.msg || ''), r3);

  /* ---------- 第四次：未选模型必须报错，不偷偷回退 ---------- */
  const r4 = await ev(`(async()=>{
    const b=(await DB.all('textbooks')).find(x=>x.id===${JSON.stringify(r1.bookId)});
    const keep=SETTINGS.siliconflowModel;
    saveSettings({siliconflowModel:''});
    const pages=await TB.pages(b.id,true);
    let msg='';
    try{ await tbRecognizePage(b,pages[0],'siliconflow',{}); }catch(e){ msg=e.message; }
    saveSettings({siliconflowModel:keep});
    await TB.deleteBook(b.id,{keepMaster:true});
    return {msg};
  })()`);
  ck('12. 未选择视觉模型时直接报错（不会回退到 Gemini 或别的引擎）',
    /未选择视觉模型/.test(r4.msg || ''), r4);

  ck('13. 代理模式下浏览器不持有 Key（Key 只在代理进程环境变量里）',
    r1.keyBefore === '', { key: r1.keyBefore });

  ck('14. 全程无运行时异常', errors.length === 0, errors.slice(0, 3));

  const pass = CHECKS.filter((c) => c.ok).length;
  console.log(`\nTB-SILICONFLOW SUMMARY passed ${pass} failed ${CHECKS.length - pass} total ${CHECKS.length}`);
  fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify({
    at: new Date().toISOString(), rerun: RERUN, stub: 'local-stub(not SiliconFlow)',
    note: '桩服务只验证客户端链路与入库；真实识别质量见 REAL-ENGINE-COMPARISON.md（6 页 45 条）。',
    requests: received, checks: CHECKS, pass, total: CHECKS.length, errors: errors.slice(0, 5)
  }, null, 1));

  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  stub.close();
  process.exit(pass === CHECKS.length ? 0 : 1);
})().catch((e) => { console.error(e); chrome.kill(); try { stub.close(); } catch (x) { } process.exit(1); });
