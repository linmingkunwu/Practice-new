import fs from 'fs';
const PORT = process.env.CDP_PORT || '9470';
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
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail).slice(0, 500) }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : '| ' + String(detail).slice(0, 400)); };

/* 1. 图片协议白名单 */
const img = await ev(`(()=>({
  ok: safeImg('data:image/png;base64,iVBORw0KGgo='),
  jpg: safeImg('data:image/jpeg;base64,/9j/4AAQ'),
  attr: safeImg('x" onerror="window.__xss=1'),
  js: safeImg('javascript:alert(1)'),
  http: safeImg('https://evil.test/a.png'),
  empty: safeImg(null)
}))()`);
check('只允许 data:image 与 blob 图片', img.ok && img.jpg && !img.attr && !img.js && !img.http && img.empty === '', JSON.stringify(img));

/* 2. 恶意作业图片不执行 */
const hwXss = await ev(`(()=>{
  window.__xss=0;
  const h={id:'hw-audit-xss',createdAt:Date.now(),title:'恶意备份',taskId:'XSS-1',
    pages:[{dataUrl:'x" onerror="window.__xss=1'}],
    report:{rows:[{no:1,status:'correct',expected:'a',recognized:'a',prompt:'p'}],total:1,correct:1,wrong:0,rate:1,uncertain:0,skipped:0},
    items:[],ocrRaw:'',provider:'manual'};
  STATE.homework.unshift(h);
  location.hash='#/homework/hw-audit-xss'; renderRoute();
  const html=document.querySelector('#content').innerHTML;
  return {xss:window.__xss, injected:html.includes('onerror="window.__xss'), img:!!document.querySelector('#content img')};
})()`);
await sleep(250);
check('恶意 dataUrl 不能注入事件属性', hwXss.xss === 0 && !hwXss.injected, JSON.stringify(hwXss));
await ev(`(()=>{STATE.homework=STATE.homework.filter(h=>h.id!=='hw-audit-xss');location.hash='#/history';renderRoute();return true})()`);

/* 3. 设置字段净化 */
const set = await ev(`(()=>{
  const keep={dailyGoal:SETTINGS.dailyGoal,theme:SETTINGS.theme,rate:SETTINGS.rate,model:SETTINGS.geminiModel};
  saveSettings({dailyGoal:'"><img src=x onerror="window.__xss=2">',theme:'dark',rate:'99',geminiEndpoint:'javascript:alert(1)',geminiModel:'"><svg onload=alert(1)>',ocrProvider:'evil'});
  const bad={goal:SETTINGS.dailyGoal,theme:SETTINGS.theme,rate:SETTINGS.rate,ep:SETTINGS.geminiEndpoint,model:SETTINGS.geminiModel,provider:SETTINGS.ocrProvider};
  saveSettings({dailyGoal:keep.dailyGoal,theme:'light',rate:keep.rate,geminiEndpoint:DEFAULT_SETTINGS.geminiEndpoint,geminiModel:keep.model,ocrProvider:'gemini'});
  return bad;
})()`);
console.log('   SETTINGS', JSON.stringify(set));
check('恶意设置被类型与枚举约束', set.goal === 20 && set.theme === 'dark' && set.rate === 1.6 && /^https:\/\/generativelanguage/.test(set.ep) && /^[A-Za-z0-9._-]+$/.test(set.model) && set.provider === 'gemini', JSON.stringify(set));

/* 4. 恶意设置页面无注入 */
const setPage = await ev(`(()=>{
  saveSettings({dailyGoal:'"><img src=x onerror="window.__xss=3">'});
  location.hash='#/settings'; renderRoute();
  const x=window.__xss||0; const injected=!!document.querySelector('#content img[src="x"]');
  saveSettings({dailyGoal:20});
  return {x, injected, text:document.querySelector('#content').innerText.slice(0,80)};
})()`);
check('设置页不渲染恶意值', setPage.x === 0 && !setPage.injected, JSON.stringify(setPage));

/* 5. 性能：5000 词 + 100 作业 */
const perf = await ev(`(async()=>{
  const batch=[];
  for(let i=0;i<5000;i++) batch.push({id:'w-p5k-'+i,word:'perfword'+i,meaning:'性能词'+i,pos:'n.',phonetic:'/p/',category:['性能'],examples:[],collocations:[],synonyms:[],antonyms:[],derivatives:[],senses:[],errors:[],tags:[],difficulty:'基础',status:'new',stats:{seen:0,correct:0,wrong:0,streak:0,lastAt:0}});
  await DB.bulk('words',batch); STATE.words=STATE.words.concat(batch);
  const hw=[];
  for(let i=0;i<100;i++) hw.push({id:'hw-p5k-'+i,createdAt:Date.now()-i*3600000,title:'性能作业 '+i,taskId:'PERF-'+i,pages:[],items:[],ocrRaw:'',provider:'manual',report:{rows:[],total:20,correct:15,wrong:3,rate:.75,uncertain:2,skipped:0}});
  await DB.bulk('homework',hw); STATE.homework=STATE.homework.concat(hw);
  const t0=performance.now(); location.hash='#/vocabulary'; renderRoute(); const t1=performance.now();
  location.hash='#/myvocab'; renderRoute(); const t2=performance.now();
  location.hash='#/analytics'; renderRoute(); const t3=performance.now();
  location.hash='#/history'; renderRoute(); const t4=performance.now();
  const heap=performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null;
  return {words:STATE.words.length, hw:STATE.homework.length, vocab:Math.round(t1-t0), myvocab:Math.round(t2-t1), analytics:Math.round(t3-t2), history:Math.round(t4-t3), heap};
})()`);
await sleep(200);
console.log('   PERF', JSON.stringify(perf));
check('5000 词词表渲染 < 2s', perf.vocab < 2000, JSON.stringify(perf));
check('5000 词个人词库渲染 < 2s', perf.myvocab < 2000, JSON.stringify(perf));
check('100 份作业历史渲染 < 2s', perf.history < 2000, JSON.stringify(perf));
check('大数据统计页可用', perf.analytics < 2500, JSON.stringify(perf));

/* 6. 清理性能数据 */
await ev(`(async()=>{
  const ws=await DB.all('words'); const del=ws.filter(w=>w.id.startsWith('w-p5k-'));
  for(const w of del) await DB.del('words',w.id);
  STATE.words=STATE.words.filter(w=>!w.id.startsWith('w-p5k-'));
  const hs=await DB.all('homework'); for(const h of hs.filter(x=>x.id.startsWith('hw-p5k-'))) await DB.del('homework',h.id);
  STATE.homework=STATE.homework.filter(h=>!h.id.startsWith('hw-p5k-'));
  location.hash='#/dashboard'; renderRoute(); return true;
})()`);

drain();
const failed = results.filter(r => !r.ok);
console.log('\n===== AUDIT5 SUMMARY =====');
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length);
for (const f of failed) console.log('FAILED:', f.name, '|', f.detail);
if (errs.length) console.log('CONSOLE ERRORS', errs.slice(0, 6));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/audit5-results.json', JSON.stringify({ results, perf, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
process.exit(failed.length ? 2 : 0);
