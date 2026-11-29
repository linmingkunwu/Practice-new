import fs from 'fs';
import path from 'path';

/* 硅基流动接入 + 多引擎选项 + 防伪验收
 * 真实网络：probeSiliconFlowCors（无 Key，401 原文）
 * mock 代理：仅验证客户端链路（请求构造/缓存/预算/降级），不冒充真实识别
 */

const PORT = process.env.CDP_PORT || '9461';
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = 'E:/Git/english-vocab-lab/test-shots/sf';
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: URL }); await sleep(4000);

const checks = [];
const ck = (name, ok, detail, evidence, rerun) => {
  checks.push({ name, ok: !!ok, detail, evidence: evidence || '', rerun: rerun || '' });
  console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 320));
};
const RERUN = 'CDP_PORT=9461 node tools/sf-verify.mjs  (先启动 SILICONFLOW_MOCK=1 PROXY_PORT=8790 node tools/siliconflow-proxy.mjs)';

/* A1 真实 CORS */
const cors = await ev(`(async()=>{try{return await probeSiliconFlowCors();}catch(e){return {error:e.message};}})()`);
fs.writeFileSync(path.join(OUT, 'sf-cors-real.json'), JSON.stringify(cors, null, 1));
ck('A1. file:// 下硅基流动直连实测（无 Key，401 原文；CORS 可读性有结论）',
  !!cors && !!cors.get && !!cors.post && typeof cors.get.readable === 'boolean' &&
  (cors.get.readable || !!cors.get.error) && (cors.post.readable || !!cors.post.error) && !!cors.conclusion,
  cors, 'test-shots/sf/sf-cors-real.json', RERUN);

/* 代理健康（mock） */
const health = await (await fetch('http://127.0.0.1:8790/health')).json();
ck('A1b. 本地代理分支可用（/health 返回 mock/真实模式与 Key 状态）',
  health.ok === true && health.mock === true && health.hasKey === false,
  health, 'test-shots/sf/proxy-health.json', 'curl -s http://127.0.0.1:8790/health');
fs.writeFileSync(path.join(OUT, 'proxy-health.json'), JSON.stringify(health, null, 1));

/* 配置为 mock 代理 */
await ev(`(()=>{KeyStore.clear('siliconflow');saveSettings({siliconflowProxyUrl:'http://127.0.0.1:8790',siliconflowModel:'Qwen/Qwen2.5-VL-72B-Instruct',localOnly:false,allowCloudUpload:true,ocrCacheEnabled:true,siliconflowBudgetTokens:0,siliconflowPriceIn:0,siliconflowPriceOut:0});return true})()`);

const models = await ev(`(async()=>{try{return await sfListModels();}catch(e){return {error:e.message};}})()`);
fs.writeFileSync(path.join(OUT, 'sf-models.json'), JSON.stringify(models, null, 1));
ck('A2. 模型列表可拉取（mock 代理）且手填模型名可保存、Key 可清除',
  models.ok === true && models.count >= 2 &&
  await ev(`(()=>{saveSettings({siliconflowModel:'my/custom-vl'});const a=SETTINGS.siliconflowModel;KeyStore.set('siliconflow','sk-test-1234');const b=KeyStore.get('siliconflow');KeyStore.clear('siliconflow');return a==='my/custom-vl'&&b==='sk-test-1234'&&KeyStore.get('siliconflow')===''})()`),
  models, 'test-shots/sf/sf-models.json', RERUN);

/* A3 未配置 Key 不发请求 */
const noKey = await ev(`(async()=>{KeyStore.clear('siliconflow');saveSettings({siliconflowProxyUrl:''});const before=OcrCalls.get('siliconflow');let err='';try{await recognizeSiliconFlow([{dataUrl:'data:image/png;base64,AA=='}],'x',()=>{});}catch(e){err=e.message;}return {err,before,after:OcrCalls.get('siliconflow'),status:tbEngineStatus('siliconflow')};})()`);
ck('A3. 未配置 Key 时明确「未配置」且不发起请求（调用计数不变）',
  /未配置/.test(noKey.err) && noKey.before === noKey.after && noKey.status.status === 'unconfigured',
  noKey, 'test-shots/sf/no-key.json', RERUN);
fs.writeFileSync(path.join(OUT, 'no-key.json'), JSON.stringify(noKey, null, 1));

const clouds = await ev(`(()=>{
  const out={};
  ['gemini','siliconflow','space'].forEach(p=>{out[p]=tbEngineStatus(p);});
  out.calls={gemini:OcrCalls.get('gemini'),siliconflow:OcrCalls.get('siliconflow'),ocrspace:OcrCalls.get('ocrspace')};
  return out;
})()`);
fs.writeFileSync(path.join(OUT, 'cloud-status.json'), JSON.stringify(clouds, null, 1));
ck('A3b. 三家云端引擎在未配置时都显示「未配置」，调用计数均为 0',
  ['gemini', 'siliconflow', 'space'].every(p => clouds[p].status === 'unconfigured') &&
  clouds.calls.gemini === 0 && clouds.calls.ocrspace === 0 && clouds.calls.siliconflow === 0,
  clouds, 'test-shots/sf/cloud-status.json', RERUN);

/* A4 401 / 429 / 超时 + 降级链 */
const sim = await ev(`(async()=>{
  const realFetch=window.fetch; const out={};
  const resp=(status,obj)=>Promise.resolve(new Response(JSON.stringify(obj),{status,headers:{'Content-Type':'application/json'}}));
  try{
    window.fetch=()=>resp(401,{error:{message:'invalid token'}});
    try{await sfFetchJson('/chat/completions',{}, {retries:0});out.e401='no-error';}catch(e){out.e401=e.message;}
    window.fetch=()=>resp(429,{error:{message:'rate limited'}});
    try{await sfFetchJson('/chat/completions',{}, {retries:0});out.e429='no-error';}catch(e){out.e429=e.message;}
    window.fetch=()=>new Promise((_,rej)=>setTimeout(()=>{const x=new Error('aborted');x.name='AbortError';rej(x);},10));
    try{await sfFetchJson('/chat/completions',{}, {retries:0,timeoutMs:5000});out.eTimeout='no-error';}catch(e){out.eTimeout=e.message;}
  } finally { window.fetch=realFetch; }
  /* 必须让主引擎处于「已配置」状态，才能走到 401，而不是被状态检查直接跳过 */
  saveSettings({siliconflowProxyUrl:'http://127.0.0.1:8790',ocrAllowCloudFallback:true});
  const fb=await tbOcrWithFallback({providers:['siliconflow','manual'],run:async p=>{if(p==='siliconflow')throw new Error('401 invalid token');return {items:[{text:'fallback-ok'}],provider:'manual'};}});
  saveSettings({ocrAllowCloudFallback:false});
  /* 两项都是云端：第一项虽已配置但默认不允许“降级到云端”，应在调用前被拦 */
  const noCloud=await tbOcrWithFallback({providers:['siliconflow','gemini'],run:async p=>({items:[]}),primaryIsFallback:true});
  return {e401:out.e401,e429:out.e429,eTimeout:out.eTimeout,fb,noCloud};
})()`);
fs.writeFileSync(path.join(OUT, 'fallback-sim.json'), JSON.stringify(sim, null, 1));
ck('A4. 人为制造 401/429/超时并逐步记录；降级链生效，云端降级默认被拒',
  /鉴权/.test(sim.e401) && /额度|429/.test(sim.e429) && /超时/.test(sim.eTimeout) &&
  sim.fb.ok === true && sim.fb.provider === 'manual' && sim.fb.attempts.length === 2 && sim.fb.attempts[0].ok === false &&
  sim.noCloud.ok === false && sim.noCloud.attempts.some(a => /允许降级到云端/.test(a.skipped || '')),
  sim, 'test-shots/sf/fallback-sim.json', RERUN);

/* B5 双引擎对比（SF mock vs Paddle 未配置） */
const cmp = await ev(`(async()=>{
  location.hash='#/ocr'; await new Promise(r=>setTimeout(r,900));
  const img=document.createElement('canvas');img.width=420;img.height=220;const c=img.getContext('2d');
  c.fillStyle='#fff';c.fillRect(0,0,420,220);c.fillStyle='#111';c.font='28px serif';c.fillText('1. example',30,70);c.fillText('2. significant',30,130);
  OCRV.pages=[{dataUrl:img.toDataURL('image/jpeg',0.9),name:'synthetic.jpg'}];
  saveSettings({siliconflowProxyUrl:'http://127.0.0.1:8790',ocrCacheEnabled:true});
  await runCompare('siliconflow','paddle');
  const x=OCRV.compare;
  const hasAdopt=!!document.querySelector('[data-cmp-adopt="a"]');
  if(hasAdopt) document.querySelector('[data-cmp-adopt="a"]').click();
  await new Promise(r=>setTimeout(r,200));
  return {a:x.a.provider,aItems:x.a.items.length,b:x.b.provider,bError:x.b.error,diff:x.diff.length,diffRows:x.diff.filter(r=>!r.same).length,hasAdopt,adopted:OCRV.items.length,stage:OCRV.stage};
})()`);
fs.writeFileSync(path.join(OUT, 'compare.json'), JSON.stringify(cmp, null, 1));
ck('B5. 同一页双引擎并排 + 差异逐行 + 可分别采用（一侧失败显示真实原因）',
  cmp.a === 'siliconflow' && cmp.aItems === 2 && cmp.b === 'paddle' && /配置|连接|refused|Failed/i.test(cmp.bError || '') &&
  cmp.diff >= 2 && cmp.diffRows >= 2 && cmp.hasAdopt === true && cmp.adopted === 2 && cmp.stage === 'confirm',
  cmp, 'test-shots/sf/compare.json', RERUN);

/* B6 预处理真实生效且原图不变 */
const pp = await ev(`(async()=>{
  const img=document.createElement('canvas');img.width=200;img.height=120;const c=img.getContext('2d');
  c.fillStyle='#eee';c.fillRect(0,0,200,120);c.fillStyle='#222';c.font='20px serif';c.fillText('TEST 123',20,60);
  const src=img.toDataURL('image/png');
  const r=await tbPreprocessImage(src,{rotate:90,deshadow:true,binarize:true,perspective:false});
  const cols=await tbPreprocessPages([{dataUrl:src}],{columns:true});
  return {sameSrc:src===img.toDataURL('image/png'),changed:r.dataUrl!==src,notes:r.notes,cols:cols.length,colsLabels:cols.map(x=>x.column)};
})()`);
fs.writeFileSync(path.join(OUT, 'preprocess.json'), JSON.stringify(pp, null, 1));
ck('B6. 预处理真实改变发送副本、原图未变；按栏裁切产出左右两张',
  pp.sameSrc === true && pp.changed === true && pp.notes.includes('旋转 90°') && pp.notes.includes('二值化') &&
  pp.cols === 2 && pp.colsLabels.join(',') === 'left,right',
  pp, 'test-shots/sf/preprocess.json', RERUN);

/* B7 模板版本化 + 回滚 */
const tpl = await ev(`(()=>{
  const v0=tbPromptPack().version;
  saveSettings({promptActive:'exam',promptTemplates:{...SETTINGS.promptTemplates,exam:'第一版模板'},promptHistory:[]});
  const v1=tbPromptPack().version;
  const hist=(SETTINGS.promptHistory||[]).slice();hist.push({id:'ph-test',at:Date.now(),key:'exam',text:'第一版模板'});
  saveSettings({promptTemplates:{...SETTINGS.promptTemplates,exam:'第二版模板'},promptHistory:hist});
  const v2=tbPromptPack().version;
  const last=(SETTINGS.promptHistory||[]).slice().pop();
  saveSettings({promptTemplates:{...SETTINGS.promptTemplates,[last.key]:last.text},promptHistory:(SETTINGS.promptHistory||[]).slice(0,-1)});
  const v3=tbPromptPack().version;
  return {v0,v1,v2,v3,rolledBack:v3===v1,changed:v1!==v2};
})()`);
fs.writeFileSync(path.join(OUT, 'prompt-version.json'), JSON.stringify(tpl, null, 1));
ck('B7. 模板修改立即生效（版本变化）且可回滚到上一版',
  tpl.changed === true && tpl.rolledBack === true, tpl, 'test-shots/sf/prompt-version.json', RERUN);

const tplRes = await ev(`(async()=>{
  saveSettings({siliconflowProxyUrl:'http://127.0.0.1:8790',promptActive:'exam',promptTemplates:{...SETTINGS.promptTemplates,exam:'PROMPT-VERSION-PROBE'}});
  const img=document.createElement('canvas');img.width=260;img.height=140;const c=img.getContext('2d');
  c.fillStyle='#fff';c.fillRect(0,0,260,140);c.fillStyle='#111';c.font='20px serif';c.fillText('prompt probe',20,70);
  const r=await recognizeSiliconFlow([{dataUrl:img.toDataURL('image/jpeg',0.9)}],'probe',()=>{});
  return {version:tbPromptPack().version,resultVersion:r.promptVersion,model:r.model};
})()`);
fs.writeFileSync(path.join(OUT, 'prompt-in-result.json'), JSON.stringify(tplRes, null, 1));
ck('B7b. 识别结果里带 promptVersion，且与当前模板版本一致',
  tplRes.version && tplRes.resultVersion === tplRes.version, tplRes, 'test-shots/sf/prompt-in-result.json', RERUN);

/* B8 缓存命中：请求计数为证 */
const cache = await ev(`(async()=>{
  saveSettings({siliconflowProxyUrl:'http://127.0.0.1:8790',ocrCacheEnabled:true});
  OcrCache.clear();
  await fetch('http://127.0.0.1:8790/__stats?reset=1');
  const img=document.createElement('canvas');img.width=300;img.height=160;const c=img.getContext('2d');
  c.fillStyle='#fff';c.fillRect(0,0,300,160);c.fillStyle='#000';c.font='22px serif';c.fillText('cache test',20,80);
  const page={dataUrl:img.toDataURL('image/jpeg',0.9)};
  const before=OcrCalls.get('siliconflow');
  const r1=await recognizeSiliconFlow([page],'cache test prompt',()=>{});
  const r2=await recognizeSiliconFlow([page],'cache test prompt',()=>{});
  const st=await (await fetch('http://127.0.0.1:8790/__stats')).json();
  return {before,after:OcrCalls.get('siliconflow'),hits1:r1.cacheHits,hits2:r2.cacheHits,proxyChat:st.chat,items:r1.items.length,usage:r1.usage};
})()`);
fs.writeFileSync(path.join(OUT, 'cache-proof.json'), JSON.stringify(cache, null, 1));
ck('B8. 同图+同模型+同模板+同参数第二次不请求（缓存命中，代理计数只增 1）',
  cache.hits1 === 0 && cache.hits2 === 1 && cache.proxyChat === 1 && cache.after === cache.before + 1,
  cache, 'test-shots/sf/cache-proof.json', RERUN);

/* B8b 批大小真实生效：2 页 + batch=2 只发 1 次请求 */
const batch = await ev(`(async()=>{
  saveSettings({siliconflowProxyUrl:'http://127.0.0.1:8790',siliconflowBatch:2,siliconflowConcurrency:1,ocrCacheEnabled:true});
  OcrCache.clear();
  await fetch('http://127.0.0.1:8790/__stats?reset=1');
  const mk=(t)=>{const c=document.createElement('canvas');c.width=280;c.height=150;const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,280,150);g.fillStyle='#000';g.font='20px serif';g.fillText(t,15,70);return c.toDataURL('image/jpeg',0.9)};
  const r=await recognizeSiliconFlow([{dataUrl:mk('batch page one')},{dataUrl:mk('batch page two')}],'batch probe',()=>{});
  const st=await (await fetch('http://127.0.0.1:8790/__stats')).json();
  saveSettings({siliconflowBatch:1});
  return {batchSize:r.batchSize,requestCount:r.requestCount,proxyChat:st.chat,items:r.items.length};
})()`);
fs.writeFileSync(path.join(OUT, 'batch-proof.json'), JSON.stringify(batch, null, 1));
ck('B8b. 批大小真实生效：2 页 batch=2 只发 1 次请求（代理计数为证）',
  batch.batchSize === 2 && batch.requestCount === 1 && batch.proxyChat === 1,
  batch, 'test-shots/sf/batch-proof.json', RERUN);

/* B9 预算上限 */
const budget = await ev(`(async()=>{
  saveSettings({siliconflowBudgetTokens:1,ocrAllowCloudFallback:true});
  const b=OcrBudget.status();
  const r=await tbOcrWithFallback({providers:['siliconflow'],run:async()=>({items:[]})});
  saveSettings({siliconflowBudgetTokens:0,ocrAllowCloudFallback:false});
  return {status:b,result:r};
})()`);
fs.writeFileSync(path.join(OUT, 'budget.json'), JSON.stringify(budget, null, 1));
ck('B9. 预算上限触发后不再调用并给出原因',
  budget.status.ok === false && budget.result.ok === false && budget.result.attempts.some(a => /预算上限/.test(a.skipped || '')),
  budget, 'test-shots/sf/budget.json', RERUN);

/* B10 纯本地模式 */
const local = await ev(`(async()=>{
  saveSettings({localOnly:true,siliconflowProxyUrl:'http://127.0.0.1:8790'});
  const st=tbEngineStatus('siliconflow');
  const before=OcrCalls.get('siliconflow');
  let err='';try{await recognizeSiliconFlow([{dataUrl:'data:image/png;base64,AA=='}],'x',()=>{});}catch(e){err=e.message;}
  const after=OcrCalls.get('siliconflow');
  saveSettings({localOnly:false});
  return {st,err,before,after};
})()`);
fs.writeFileSync(path.join(OUT, 'local-only.json'), JSON.stringify(local, null, 1));
ck('B10. 纯本地模式拒绝云端调用并提示，调用计数不变',
  local.st.status === 'unavailable' && /纯本地/.test(local.err) && local.before === local.after,
  local, 'test-shots/sf/local-only.json', RERUN);

/* D16 既有 4 种 OCR 模式仍在 */
const modes = await ev(`(async()=>{OCRV.stage='setup';renderRoute();await new Promise(r=>setTimeout(r,700));const keys=[...document.querySelectorAll('[data-ocr-provider]')].map(b=>b.dataset.ocrProvider);const adv=!!document.querySelector('#adv-local-only');const cmp=!!document.querySelector('#cmp-run');return {keys,adv,cmp};})()`);
fs.writeFileSync(path.join(OUT, 'ui-modes.json'), JSON.stringify(modes, null, 1));
ck('D16. 既有 4 种 OCR 模式仍在（另加硅基流动），高级选项与对比入口已渲染',
  ['gemini', 'paddle', 'space', 'bridge', 'manual', 'siliconflow'].every(k => modes.keys.includes(k)) && modes.adv && modes.cmp,
  modes, 'test-shots/sf/ui-modes.json', RERUN);

/* 安全：备份/导出不含 Key 或 Authorization */
const sec = await ev(`(async()=>{
  KeyStore.set('siliconflow','sk-SECRET-VERIFY-1234');
  KeyStore.set('gemini','AIza-SECRET-VERIFY-5678');
  const p=await buildBackupPayload(false);
  const txt=JSON.stringify(p);
  return {hasSk:/sk-SECRET/.test(txt),hasAiza:/AIza-SECRET/.test(txt),hasBearer:/Bearer\\s/i.test(txt),settingsKeys:Object.keys(p.settings||{}).filter(k=>/key|authorization/i.test(k))};
})()`);
fs.writeFileSync(path.join(OUT, 'export-safety.json'), JSON.stringify(sec, null, 1));
ck('S1. 备份/导出剔除 Key 与 Authorization（用假 Key 实测）',
  sec.hasSk === false && sec.hasAiza === false && sec.hasBearer === false && sec.settingsKeys.length === 0,
  sec, 'test-shots/sf/export-safety.json', RERUN);

/* 截图 + HTML 摘录 */
await ev(`(()=>{location.hash='#/ocr';return true})()`); await sleep(1200);
const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
fs.writeFileSync(path.join(OUT, 'ocr-settings.png'), Buffer.from(shot.data, 'base64'));
const excerpt = await ev(`(()=>{const c=[...document.querySelectorAll('.card')].find(x=>x.textContent.includes('多引擎与高级选项'));return c?c.outerHTML.slice(0,20000):''})()`);
fs.writeFileSync(path.join(OUT, 'advanced-ui-excerpt.html'), excerpt);

ck('无未捕获运行时异常', errors.length === 0, errors.slice(0, 5), 'test-shots/sf/sf-checks.json', RERUN);

const pass = checks.filter(c => c.ok).length;
console.log(`\nSF SUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
fs.writeFileSync(path.join(OUT, 'sf-checks.json'), JSON.stringify({ checks, pass, total: checks.length, cors, errors: errors.slice(0, 5) }, null, 1));
process.exit(pass === checks.length ? 0 : 1);
