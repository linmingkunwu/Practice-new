import fs from 'fs';
const PORT = process.env.CDP_PORT || '9240';
const BASE = `http://127.0.0.1:${PORT}`;
const FILE_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
  else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push(m.params.entry.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expression => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Page.navigate', { url: FILE_URL }); await sleep(2400);
const results = [];
const check = (n, ok, d = '') => { results.push({ n, ok, d }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d !== '' ? ' — ' + d : ''}`); };
const go = async (h, ms = 450) => { await ev(`location.hash=${JSON.stringify(h)}`); await sleep(ms); };
const click = s => ev(`(()=>{const x=document.querySelector(${JSON.stringify(s)}); if(!x) return false; x.click(); return true})()`);

// synonym group with Chinese-context item
await go('#/synonyms/g-important');
const gqCount = await ev("document.querySelectorAll('[data-gq]').length");
check('辨析组含 6 题（含中文语境）', gqCount === 6, gqCount);
const hasZh = await ev("document.querySelector('#content').innerText.includes('中文语境选择')");
check('中文语境题已渲染', hasZh);
await ev(`(()=>{const g=groupById('g-important'); const q=GROUP_QUIZ[g.id]={answers:{},submitted:false}; g.exercises.forEach((e,i)=>{q.answers[i]=e.type==='swap'?(e.answer?0:1):e.answer}); renderRoute(); return true})()`);
await sleep(300);
await click('#gq-submit'); await sleep(500);
check('辨析组全部答对计分', (await ev("document.querySelector('#content').innerText.includes('得分 6 / 6')")) === true);

// dictation wrong -> result -> again
await ev(`sessionStorage.setItem('evlab.dict.options', JSON.stringify({mode:'zh',source:'all',count:3,accent:'us',rate:0.9,repeat:1,autoNext:false,hint:false,shuffle:false,seconds:120}))`);
await go('#/dictation');
await click('#dict-start'); await sleep(600);
await ev(`(()=>{const i=document.querySelector('#dict-input'); i.value='zzzz'; i.dispatchEvent(new Event('input')); return true})()`);
await click('#dict-check'); await sleep(500);
await click('#dict-continue'); await sleep(300);
await click('#dict-exit'); await sleep(300);
check('结束听写弹出确认', await ev("!!document.querySelector('#cf-ok')"));
await click('#cf-ok'); await sleep(500);
check('听写结果页', (await ev("DICT?.stage")) === 'result', await ev("DICT?.stage"));
check('结果页错误数不含跳过', (await ev("document.querySelector('#content').innerText.includes('错误 1')")) === true);
await click('#dr-again'); await sleep(500);
check('结果页“再来一组”回到设置', (await ev('DICT')) === null && (await ev("!!document.querySelector('#dict-start')")) === true);

// review wrong -> result -> again
await go('#/review');
await ev("startReview('due')"); await sleep(500);
check('复习开始', (await ev('REVIEW?.items.length')) > 0);
const hasInput = await ev("!!document.querySelector('#rv-input')");
if (hasInput) {
  await ev(`(()=>{const i=document.querySelector('#rv-input'); i.value='zzzz'; i.dispatchEvent(new Event('input')); return true})()`);
  await click('#rv-check'); await sleep(400);
  await click('#rv-exit'); await sleep(300);
  await click('#cf-ok'); await sleep(500);
}
check('复习结果页', (await ev("REVIEW?.stage")) === 'result', await ev("REVIEW?.stage"));
await click('#rv-again'); await sleep(500);
check('复习“再来一组”回到队列选择', (await ev('REVIEW')) === null && (await ev("document.querySelectorAll('[data-review]').length")) > 0);

// phrase modes
await go('#/collocations');
for (const mode of ['listen', 'zh', 'prep', 'choice', 'cloze', 'fix']) {
  await ev(`PHRASE_DRILL=null; startPhraseDrill('${mode}')`);
  await sleep(400);
  const n = await ev('PHRASE_DRILL?.items?.length || 0');
  const prompt = await ev("!!document.querySelector('#pd-check') && !!document.querySelector('.prompt-box')");
  check(`词组模式 ${mode}`, n > 0 && prompt, n + ' 题');
}
await ev('PHRASE_DRILL=null; renderRoute()');

check('交互测试无未捕获异常', errs.filter(e => !/ERR_CONNECTION_REFUSED|ERR_UNSAFE_PORT/.test(e)).length === 0, errs.slice(0, 2).join(' | '));
console.log(`\n===== UI SUMMARY =====\n${results.filter(r => r.ok).length} / ${results.length} passed`);
results.filter(r => !r.ok).forEach(f => console.log(' - ' + f.n));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/ui2-results.json', JSON.stringify({ results, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
ws.close();
process.exit(results.some(r => !r.ok) ? 2 : 0);
