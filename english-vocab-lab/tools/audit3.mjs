import fs from 'fs';
const PORT = process.env.CDP_PORT || '9430';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const events = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); }
  else if (m.method) events.push(m);
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' });
await sleep(2600);
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
const errs = [];
function drain() {
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') errs.push(e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails?.text || 'exception');
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') errs.push(e.params.args.map(a => a.value || a.description || '').join(' '));
  }
  events.length = 0;
}
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail).slice(0, 600) }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : '| ' + String(detail).slice(0, 500)); };

/* 准备：测试图片、mock fetch */
await ev(`(()=>{
  const c=document.createElement('canvas'); c.width=40; c.height=30;
  const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,40,30); x.fillStyle='#000'; x.font='14px serif'; x.fillText('Ab',5,20);
  window.__imgUrl=c.toDataURL('image/png');
  window.__origFetch=window.fetch; window.__calls=[];
  window.__mock=null;
  window.fetch=async (url, opts)=>{
    window.__calls.push({url:String(url), method:opts&&opts.method||'GET', body:opts&&opts.body?(opts.body instanceof FormData?Array.from(opts.body.keys()).join(','):String(opts.body).slice(0,4000)):''});
    if(!window.__mock) throw new Error('no mock');
    const m=window.__mock;
    return { ok:m.ok!==false, status:m.status||200, json:async()=>m.json, text:async()=>m.text||JSON.stringify(m.json||'') };
  };
  return true;
})()`);

/* 1. 无 Key 明确拒绝 */
const noKey = await ev(`(async()=>{
  KeyStore.clear('gemini'); saveSettings({allowCloudUpload:true});
  try { await OcrProviders.recognizeGemini([{dataUrl:window.__imgUrl}], 'p', ()=>{}); return {ok:false}; }
  catch(e){ return {ok:true, msg:e.message}; }
})()`);
check('Gemini 无 Key 明确报错', noKey.ok && /API Key/.test(noKey.msg), JSON.stringify(noKey));

/* 2. 仅本地模式拦截云端 */
const localOnly = await ev(`(async()=>{
  KeyStore.set('gemini','test-key'); saveSettings({allowCloudUpload:false});
  try { await OcrProviders.recognizeGemini([{dataUrl:window.__imgUrl}], 'p', ()=>{}); return {ok:false}; }
  catch(e){ return {ok:true, msg:e.message}; }
})()`);
check('仅本地模式阻止云端上传', localOnly.ok && /本地/.test(localOnly.msg), JSON.stringify(localOnly));

/* 3. Gemini 请求结构与 JSON 解析 */
const gem = await ev(`(async()=>{
  KeyStore.set('gemini','test-key');
  saveSettings({allowCloudUpload:true, geminiEndpoint:'https://example.test/v1beta', geminiModel:'gemini-test'});
  window.__calls=[];
  window.__mock={ok:true, json:{candidates:[{content:{parts:[{text:JSON.stringify({pages:[{pageNumber:1,items:[
    {questionNumber:1,recognizedText:'abandon',confidence:0.93,uncertainCharacters:['a/o'],alternatives:['abandan'],needsReview:false},
    {questionNumber:2,recognizedText:'ability',confidence:82}
  ]}]})}]}}]}};
  const r=await OcrProviders.recognizeGemini([{dataUrl:window.__imgUrl}],'识别提示词',()=>{});
  const call=window.__calls[0]||{};
  let body={}; try{body=JSON.parse(call.body||'{}')}catch(e){}
  return {items:r.items.map(x=>({qno:x.qno,text:x.text,conf:x.confidence})), url:call.url, hasInline:JSON.stringify(body).includes('inline_data'), hasPrompt:JSON.stringify(body).includes('识别提示词'), method:call.method};
})()`);
console.log('   GEMINI', JSON.stringify(gem));
check('Gemini 使用设置中的模型与地址', /gemini-test/.test(gem.url) && /example\.test\/v1beta/.test(gem.url), gem.url);
check('Gemini 请求包含图片与提示词', gem.hasInline && gem.hasPrompt && gem.method === 'POST', JSON.stringify(gem));
check('Gemini 返回按题号解析', gem.items[0].qno === 1 && gem.items[0].text === 'abandon' && Math.abs(gem.items[0].conf - 0.93) < 1e-9, JSON.stringify(gem.items));
check('百分比置信度归一化', Math.abs(gem.items[1].conf - 0.82) < 1e-9, JSON.stringify(gem.items[1]));

/* 4. 429 额度提示且不自动切换 */
const quota = await ev(`(async()=>{
  window.__calls=[];
  window.__mock={ok:false, status:429, text:'{"error":{"message":"quota exceeded"}}'};
  try { await OcrProviders.recognizeGemini([{dataUrl:window.__imgUrl}],'p',()=>{}); return {ok:false}; }
  catch(e){ return {ok:true, msg:e.message, calls:window.__calls.length}; }
})()`);
check('429 提示免费额度且不自动切换', quota.ok && /429/.test(quota.msg) && /免费额度/.test(quota.msg) && quota.calls === 1, JSON.stringify(quota));

/* 5. 模型不存在 404 提示可修改模型名 */
const notFound = await ev(`(async()=>{
  window.__mock={ok:false, status:404, text:'{"error":{"message":"model not found"}}'};
  try { await OcrProviders.recognizeGemini([{dataUrl:window.__imgUrl}],'p',()=>{}); return {ok:false}; }
  catch(e){ return {ok:true, msg:e.message}; }
})()`);
check('404 提示修改模型名称', notFound.ok && /模型名称/.test(notFound.msg), JSON.stringify(notFound));

/* 6. 非 JSON 但带题号的纯文本可降级解析 */
const plain = await ev(`(async()=>{
  window.__mock={ok:true, json:{candidates:[{content:{parts:[{text:'1. apple\\n2. banana\\n3. cherry'}]}}]}};
  const r=await OcrProviders.recognizeGemini([{dataUrl:window.__imgUrl}],'p',()=>{});
  return {n:r.items.length, items:r.items.map(x=>({q:x.qno,t:x.text,conf:x.confidence,review:x.needsReview}))};
})()`);
check('非 JSON 纯文本降级解析并标记复核', plain.n === 3 && plain.items[0].q === 1 && plain.items.every(x => x.review), JSON.stringify(plain));

/* 7. OCR.space 请求参数与结果 */
const space = await ev(`(async()=>{
  KeyStore.set('ocrspace','space-key');
  window.__calls=[];
  window.__mock={ok:true, json:{IsErroredOnProcessing:false, ParsedResults:[{ParsedText:'1. apple\\n2. banana'}]}};
  const r=await OcrProviders.recognizeSpace([{dataUrl:window.__imgUrl}],'p',()=>{});
  const call=window.__calls[0]||{};
  return {n:r.items.length, warning:r.warning, url:call.url, hasEngine:/OCREngine/.test(call.body), hasOverlay:/isOverlayRequired/.test(call.body)};
})()`);
check('OCR.space 请求包含必要参数', space.n === 2 && space.hasEngine && space.hasOverlay, JSON.stringify(space));
check('OCR.space 明确标注手写精度有限', /手写/.test(space.warning || ''), space.warning);

/* 8. PaddleOCR 解析与错误 */
const paddle = await ev(`(async()=>{
  saveSettings({paddleUrl:'http://127.0.0.1:9/ocr'});
  saveSettings({paddleUrl:''});
  let noUrl=''; try { await OcrProviders.recognizePaddle([{dataUrl:window.__imgUrl}],'p',()=>{}); } catch(e){ noUrl=e.message; }
  saveSettings({paddleUrl:'http://127.0.0.1:8765/ocr'});
  window.__mock={ok:true, json:{result:[[[0,0,10,10],['ability',0.91]],[[0,10,10,20],['abandon',0.87]]]}};
  const r=await OcrProviders.recognizePaddle([{dataUrl:window.__imgUrl}],'p',()=>{});
  return {noUrl, n:r.items.length, items:r.items.map(x=>({q:x.qno,t:x.text,conf:x.confidence})), url:window.__calls[window.__calls.length-1]?.url};
})()`);
check('PaddleOCR 未配置地址明确提示', /请先在设置|未配置/.test(paddle.noUrl), paddle.noUrl);
check('PaddleOCR 返回结构可解析', paddle.n === 2 && paddle.items[0].q === 1 && paddle.items[0].t === 'ability', JSON.stringify(paddle));

/* 9. 教材 OCR JSON 解析边界 */
const tbParse = await ev(`(()=>{
  const out={};
  const tick=String.fromCharCode(96).repeat(3);
  const good=tick+'json\\n'+JSON.stringify({pages:[{pageNumber:1,printedPage:57,headings:['Lesson 3 核心动词'],entries:[{word:'abandon',phonetic:'/əˈbændən/',pos:'v.',meaning:'放弃',confidence:93},{word:'',meaning:'空词条'},{word:'ability',meaning:'能力',confidence:0.7}]}]})+'\\n'+tick;
  const p1=tbParseOcrJson(good, 12, {level:'专四'});
  out.p1={n:p1.entries.length, printed:p1.printedPage, lesson:p1.entries[0].lessonTitle, conf:p1.entries[0].confidence, needs:p1.entries[1]?p1.entries[1].needsReview:null};
  let bad=''; try { tbParseOcrJson('not json',1,{}) } catch(e){ bad=e.message; }
  out.bad=bad;
  return out;
})()`);
console.log('   TB PARSE', JSON.stringify(tbParse));
check('教材 OCR JSON 去围栏并过滤空词', tbParse.p1.n === 2, JSON.stringify(tbParse.p1));
check('教材 OCR 印刷页码与 Lesson 保留', tbParse.p1.printed === 57 && /Lesson 3/.test(tbParse.p1.lesson || ''), JSON.stringify(tbParse.p1));
check('教材 OCR 非 JSON 明确报错', /JSON/.test(tbParse.bad), tbParse.bad);

/* 10. 教材 Gemini 页面识别请求 */
const tbGem = await ev(`(async()=>{
  KeyStore.set('gemini','test-key'); saveSettings({allowCloudUpload:true, geminiModel:'gemini-test', geminiEndpoint:'https://example.test/v1beta'});
  window.__calls=[];
  window.__mock={ok:true, json:{candidates:[{content:{parts:[{text:JSON.stringify({pages:[{pageNumber:1,entries:[{word:'ability',phonetic:'/əˈbɪləti/',pos:'n.',meaning:'能力',confidence:0.91}]}]})}]}}]}};
  const book={id:'audit-book', title:'审计教材', level:'专四'};
  const page={id:'p1', pageNo:7, dataUrl:window.__imgUrl};
  await DB.put('bookimages',{id:'p1',bookId:'audit-book',dataUrl:window.__imgUrl});
  const r=await tbRecognizePage(book,page,'gemini');
  const body=JSON.parse(window.__calls[0].body||'{}');
  return {n:r.parsed.entries.length, word:r.parsed.entries[0]?.word, hasImage:JSON.stringify(body).includes('inline_data'), hasPrompt:/词条|音标|Lesson/.test(JSON.stringify(body)), method:r.method};
})()`);
check('教材 Gemini 识别携带图片与词条提示词', tbGem.n === 1 && tbGem.word === 'ability' && tbGem.hasImage && tbGem.hasPrompt && tbGem.method === 'gemini', JSON.stringify(tbGem));

/* 11. AI 补充不覆盖教材原文，并可清除 */
const enrich = await ev(`(async()=>{
  const book={id:'audit-book', title:'审计教材', level:'专四'};
  const e={id:'audit-entry-1', bookId:'audit-book', word:'ability', phonetic:'/əˈbɪləti/', pos:'n.', meaning:'能力（教材原文）', definition:'', synonyms:['capacity'], antonyms:[], derivatives:[], collocations:[], examples:[], errors:[], confidence:1, confirmed:true, order:1, pageNo:7};
  await DB.put('bookentries', e);
  const w={id:'audit-master-1', word:'ability', phonetic:'/ə/', pos:'n.', meaning:'能力（主档）', definition:'', synonyms:['capacity'], antonyms:[], derivatives:[], collocations:[], examples:[], errors:[], category:[], tags:[], difficulty:'进阶', status:'new', stats:{seen:0,correct:0,wrong:0,streak:0,lastAt:0}, origin:'textbook', sources:[]};
  STATE.words.push(w); await DB.put('words',w);
  e.masterWordId=w.id; await DB.put('bookentries',e);
  window.__mock={ok:true, json:{candidates:[{content:{parts:[{text:JSON.stringify({items:[{word:'ability',definition:'the power to do something',synonyms:['capacity','competence'],antonyms:['inability'],root:'habil-',derivatives:['able'],collocations:['the ability to do sth'],examples:[{en:'She has the ability to lead.',zh:'她有领导能力。'}],errors:[],distinction:'ability 强调实际能力'}]})}]}}]}};
  const n=await tbEnrichEntries(book,[e]);
  const after=await DB.get('bookentries','audit-entry-1');
  const master=await DB.get('words','audit-master-1');
  const beforeClear={meaning:after.meaning, masterMeaning:master.meaning, ai:!!after.ai, syn:master.synonyms.length, added:master.aiAdded?.synonyms};
  await tbClearAi(after);
  const cleared=await DB.get('words','audit-master-1');
  const e2=await DB.get('bookentries','audit-entry-1');
  return {n, beforeClear, afterClear:{syn:cleared.synonyms, ai:!!cleared.aiContent, entryAi:!!e2.ai, meaning:cleared.meaning}};
})()`);
console.log('   ENRICH', JSON.stringify(enrich));
check('AI 补充不改写教材释义', enrich.beforeClear.meaning.includes('教材原文') && enrich.n === 1, JSON.stringify(enrich.beforeClear));
check('AI 补充标记来源且不重复已有同义词', enrich.beforeClear.ai && enrich.beforeClear.syn === 2 && JSON.stringify(enrich.beforeClear.added) === JSON.stringify(['competence']), JSON.stringify(enrich.beforeClear));
check('清除 AI 补充只移除 AI 新增内容', JSON.stringify(enrich.afterClear.syn) === JSON.stringify(['capacity']) && !enrich.afterClear.ai && !enrich.afterClear.entryAi && enrich.afterClear.meaning.includes('主档'), JSON.stringify(enrich.afterClear));

/* 12. 无 Key 时 AI 补充被拒绝 */
const enrichNoKey = await ev(`(async()=>{
  KeyStore.clear('gemini');
  try { await tbEnrichEntries({id:'x',title:'x'},[{id:'y',word:'ability'}]); return {ok:false}; }
  catch(e){ return {ok:true,msg:e.message}; }
})()`);
check('无 Key 时 AI 补充明确拒绝', enrichNoKey.ok && /API Key/.test(enrichNoKey.msg), JSON.stringify(enrichNoKey));

/* 清理 mock 与测试数据 */
await ev(`(async()=>{
  window.fetch=window.__origFetch; window.__mock=null; await DB.del('bookimages','p1');
  await DB.del('words','audit-master-1'); await DB.del('bookentries','audit-entry-1');
  STATE.words=STATE.words.filter(w=>w.id!=='audit-master-1');
  saveSettings({allowCloudUpload:true, paddleUrl:''});
  return true;
})()`);

const failed = results.filter(r => !r.ok);
console.log('\n===== AUDIT3 SUMMARY =====');
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length);
for (const f of failed) console.log('FAILED:', f.name, '|', f.detail);
if (errs.length) console.log('CONSOLE ERRORS', errs.slice(0, 6));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/audit3-results.json', JSON.stringify({ results, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
process.exit(failed.length ? 2 : 0);
