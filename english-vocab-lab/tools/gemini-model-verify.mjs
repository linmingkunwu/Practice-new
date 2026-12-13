import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

/* Gemini 真实模型列表 + 真实图片探测 + 404 一键切换 的端到端验证。
 * Key 从本机文件读入浏览器内存（不打印、不写盘、不进证据）。
 */

const ROOT = 'E:/Git/english-vocab-lab';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.CDP_PORT || 9495);
const PROFILE = process.env.PROFILE || 'E:/Git/english-vocab-lab/p-gm-model-verify';
const APP_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const KEY_FILE = 'C:/Users/琳珉琨珸/Desktop/重要/google dictation.txt';
const OUT = process.env.OUT || 'test-shots/sf/gemini-model-checks.json';
const RERUN = 'CDP_PORT=9495 node tools/gemini-model-verify.mjs';
const STALE = process.env.STALE_MODEL || 'gemini-2.5-flash';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CHECKS = [];
const ck = (name, ok, detail) => { CHECKS.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 320)); };

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--window-size=1280,1000', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--allow-file-access-from-files', APP_URL], { stdio: 'ignore' });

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
  await send('Page.enable');
  await send('Page.navigate', { url: APP_URL });
  await sleep(3600);

  /* ---------- 接口层 ---------- */
  const api = await ev(`(async()=>{
    const kt=await (await fetch('file:///'+encodeURI(${JSON.stringify(KEY_FILE)}))).text();
    const m=kt.match(/[A-Za-z0-9._-]{30,}/); if(!m) return {error:'no key in local file'};
    KeyStore.set('gemini', m[0]);
    saveSettings({geminiModel:${JSON.stringify(STALE)}});
    let list=null, listErr='';
    try{ list=await geminiListModels(); }catch(e){ listErr=e.message; }
    let stale=null, fresh=null, alts=[];
    try{ stale=await OcrProviders.testGemini({model:${JSON.stringify(STALE)}}); }catch(e){ stale={ok:false,error:e.message}; }
    if(stale && stale.suggestion){
      try{ fresh=await OcrProviders.testGemini({model:stale.suggestion}); }catch(e){ fresh={ok:false,error:e.message}; }
    }
    /* 上游建议的模型也可能瞬时 503；逐个试列表里的候选，找出「现在真的能用」的。
       这是为了证明用户有可选项，不是为了让断言好看。 */
    if(!fresh || !fresh.ok){
      for(const cand of ['gemini-3.5-flash-lite','gemini-3.5-flash','gemini-3.8-flash-lite']){
        if(!list || !list.models.some(x=>x.id===cand)) continue;
        let r=null; try{ r=await OcrProviders.testGemini({model:cand}); }catch(e){ r={ok:false,error:e.message}; }
        alts.push({model:cand, ok:!!r.ok, http:r.http, elapsedMs:r.elapsedMs, error:(r.error||'').slice(0,120), text:r.text||''});
        if(r.ok) break;
      }
    }
    return {keySource:'local-file', listErr,
      list:list?{total:list.total, ids:list.models.map(x=>x.id), hasStale:list.models.some(x=>x.id===${JSON.stringify(STALE)}), hasFresh:list.models.some(x=>x.id===(stale&&stale.suggestion))}:null,
      stale, fresh, alts};
  })()`);

  ck('1. 真实 /models 列表可拉取（≥20 个可调用生成模型）',
    !api.listErr && api.list && api.list.total >= 20, { err: api.listErr, total: api.list && api.list.total });
  ck('2. 列表里「存在」不等于「能用」：停用模型仍在列表中',
    !!(api.list && api.list.hasStale), { stale: STALE, inList: api.list && api.list.hasStale });

  ck('3. 停用模型真实图片探测失败，且保留 HTTP 404 与上游原文',
    api.stale && api.stale.ok === false && api.stale.http === 404 && /no longer available|not found|404/i.test(api.stale.detail || api.stale.error || ''),
    { http: api.stale && api.stale.http, detail: (api.stale && api.stale.detail || '').slice(0, 160) });

  ck('4. 从上游原文解析出建议模型（不是我们猜的）',
    !!(api.stale && api.stale.suggestion) && /^gemini-/.test(api.stale.suggestion),
    { suggestion: api.stale && api.stale.suggestion });

  ck('5. 建议模型（或备选模型）用真实图片探测成功，返回可读文本',
    (api.fresh && api.fresh.ok === true && String(api.fresh.text || '').length > 0) ||
    (api.alts || []).some(a => a.ok),
    {
      suggestion: api.stale && api.stale.suggestion,
      fresh: api.fresh && { ok: api.fresh.ok, http: api.fresh.http, text: api.fresh.text, error: (api.fresh.error || '').slice(0, 120) },
      alts: api.alts
    });
  const f5 = api.fresh;
  const honest5b = !f5 || f5.ok || (
    (f5.http === 0 && /超时|网络不可达/.test(f5.error || '')) ||
    (f5.http === 429 && /429|额度|限流/.test(f5.error || '')) ||
    (f5.http >= 500 && /服务端错误/.test(f5.error || '')) ||
    (f5.http === 404 && /404/.test(f5.error || ''))
  );
  ck('5b. 建议模型失败时，错误必须与真实状态一致（超时/503/429 各自如实，不笼统写成「不可用」）',
    !!honest5b, { http: f5 && f5.http, error: (f5 && f5.error || '').slice(0, 140) });
  ck('6. 建议模型确实在真实列表中（不是上游随口给的）',
    !!(api.list && api.list.hasFresh), { suggestion: api.stale && api.stale.suggestion, inList: api.list && api.list.hasFresh });

  /* ---------- 界面层 ---------- */
  const uiLoad = await ev(`(async()=>{
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    saveSettings({geminiModel:${JSON.stringify(STALE)}});
    location.hash='#/settings';
    await sleep(1200);
    document.getElementById('gm-models-load').click();
    for(let i=0;i<80;i++){ if(document.getElementById('gm-model-select')) break; await sleep(250); }
    const sel=document.getElementById('gm-model-select');
    return {hasSelect:!!sel, options:sel?[...sel.options].map(o=>o.value):[], msg:(document.getElementById('gm-model-msg')||{}).textContent||''};
  })()`);
  ck('7. 设置页「拉取可用模型」真的生成了下拉框，选项与接口一致',
    uiLoad.hasSelect && uiLoad.options.length >= 20 && uiLoad.options.includes(STALE), { count: uiLoad.options.length, hasStale: uiLoad.options.includes(STALE) });

  const uiFail = await ev(`(async()=>{
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const sel=document.getElementById('gm-model-select');
    sel.value=${JSON.stringify(STALE)};
    document.getElementById('gm-model-apply').click();
    await sleep(900);
    const sel2=document.getElementById('gm-model-select');
    if(sel2) sel2.value=${JSON.stringify(STALE)};
    document.getElementById('gm-model-test').click();
    for(let i=0;i<120;i++){ if(document.getElementById('gm-use-suggest')) break; await sleep(250); }
    const b=document.getElementById('gm-use-suggest');
    return {hasBtn:!!b, suggest:b?b.dataset.model:'', msg:(document.getElementById('gm-model-msg')||{}).textContent||''};
  })()`);
  ck('8. 页面测试失败后出现「改用 … 并保存」按钮，模型名来自上游建议',
    uiFail.hasBtn && uiFail.suggest === (api.stale && api.stale.suggestion), uiFail);

  /* 截图：错误原文 + 一键切换按钮，放在同一张卡里 */
  try {
    const box = await ev(`(()=>{const el=document.getElementById('gm-model-msg'); if(!el) return null;
      const card=el.closest('.card'); const r=(card||el).getBoundingClientRect();
      return {x:r.x+window.scrollX,y:r.y+window.scrollY,width:r.width,height:r.height};})()`);
    if (box) {
      const shot = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 }, captureBeyondViewport: true });
      fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
      fs.writeFileSync(path.join(ROOT, 'test-shots/sf/gemini-model-suggestion.png'), Buffer.from(shot.data, 'base64'));
    }
  } catch (e) { }

  const uiSwitch = await ev(`(async()=>{
    const sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const b=document.getElementById('gm-use-suggest');
    b.click();
    await sleep(1100);
    const persisted=JSON.parse(localStorage.getItem('evlab.settings.v1')||'{}');
    const input=document.getElementById('set-gemini-model');
    return {live:SETTINGS.geminiModel, persisted:persisted.geminiModel, input:input?input.value:'', msg:(document.getElementById('gm-model-msg')||{}).textContent||''};
  })()`);
  ck('9. 点击一键切换后真正保存到设置与 localStorage，并回填输入框',
    uiSwitch.live === (api.stale && api.stale.suggestion) && uiSwitch.persisted === uiSwitch.live && uiSwitch.input === uiSwitch.live, uiSwitch);

  ck('10. 切换后没有自动替用户跑识别，只停在「请再测试一次」',
    /真实图片测试/.test(uiSwitch.msg || ''), { msg: uiSwitch.msg });

  ck('11. 全程无运行时异常', errors.length === 0, errors.slice(0, 3));

  const pass = CHECKS.filter((c) => c.ok).length;
  console.log(`\nGEMINI-MODEL SUMMARY passed ${pass} failed ${CHECKS.length - pass} total ${CHECKS.length}`);
  fs.mkdirSync(path.dirname(path.join(ROOT, OUT)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify({
    at: new Date().toISOString(), rerun: RERUN, staleModel: STALE,
    keySource: 'local file (not recorded)',
    checks: CHECKS, pass, total: CHECKS.length, errors: errors.slice(0, 5),
    evidence: {
      modelCount: api.list && api.list.total,
      stale: api.stale && { http: api.stale.http, suggestion: api.stale.suggestion, detail: api.stale.detail },
      fresh: api.fresh && { http: api.fresh.http, text: api.fresh.text, elapsedMs: api.fresh.elapsedMs, error: api.fresh.error },
      alternatives: api.alts
    }
  }, null, 1));

  try { await send('Browser.close'); } catch (e) { }
  chrome.kill();
  process.exit(pass === CHECKS.length ? 0 : 1);
})().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
