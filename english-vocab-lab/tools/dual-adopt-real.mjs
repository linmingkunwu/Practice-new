import fs from 'fs';
import path from 'path';

/* 用真实 p6 双引擎结果验证比较界面：并排、差异、分别采用、保留原始内容。
 * 不写入词条数据库，只验证候选采用语义（confirmed 必须仍为 false）。 */

const PORT = process.env.CDP_PORT || '9478';
const BASE = `http://127.0.0.1:${PORT}`;
const REAL = 'E:/Git/english-vocab-lab/test-shots/sf-real';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const loadText = f => fs.readFileSync(path.join(REAL, f), 'utf8');
const parse = t => {
  const s = t.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(s);
};
const toItems = obj => (obj.entries || []).map((e, i) => ({
  qno: i + 1,
  word: e.word || '',
  text: [e.word, e.partOfSpeech || e.pos, e.chineseMeaning || e.meaning, e.phonetic].filter(Boolean).join(' | '),
  confidence: e.confidence == null ? null : +e.confidence,
  needsReview: !!e.needsReview
}));
const sfText = loadText('p006.model-text.txt');
const gmText = loadText('gemini-p006.model-text.txt');
const sfItems = toItems(parse(sfText));
const gmItems = toItems(parse(gmText));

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
await send('Page.navigate', { url: 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html' }); await sleep(3800);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 260)); };

const ui = await ev(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  location.hash='#/ocr'; await sleep(900);
  OCRV.stage='setup'; OCRV.pages=[{dataUrl:'data:image/png;base64,AA=='}];
  const A=${JSON.stringify(sfItems)}, B=${JSON.stringify(gmItems)};
  OCRV.compare={a:{provider:'siliconflow',model:'Qwen/Qwen3-VL-32B-Instruct',items:A,raw:${JSON.stringify(sfText)},error:''},
                b:{provider:'gemini',model:'gemini-3.5-flash-lite',items:B,raw:${JSON.stringify(gmText)},error:''},
                diff:tbDiffLines(A.map(x=>x.text).join('\\n'),B.map(x=>x.text).join('\\n'))};
  OCRV.items=[]; renderRoute(); await sleep(700);
  const btns=[...document.querySelectorAll('[data-cmp-adopt]')].map(b=>b.dataset.cmpAdopt);
  const cards=[...document.querySelectorAll('.card')].filter(c=>c.textContent.includes('siliconflow')||c.textContent.includes('gemini')).length;
  const diffRows=document.querySelectorAll('.table-wrap table tbody tr').length;
  const rawKept=OCRV.compare.a.raw.length>1000 && OCRV.compare.b.raw.length>1000;
  document.querySelector('[data-cmp-adopt="a"]').click(); await sleep(300);
  const adoptA={n:OCRV.items.length,confirmed:OCRV.items.every(x=>x.confirmed===false),stage:OCRV.stage,raw:OCRV.raw.length};
  OCRV.stage='setup'; OCRV.items=[]; OCRV.compare={a:{provider:'siliconflow',items:A,raw:${JSON.stringify(sfText)}},b:{provider:'gemini',items:B,raw:${JSON.stringify(gmText)}},diff:[]}; renderRoute(); await sleep(500);
  document.querySelector('[data-cmp-adopt="b"]').click(); await sleep(300);
  const adoptB={n:OCRV.items.length,confirmed:OCRV.items.every(x=>x.confirmed===false),stage:OCRV.stage,raw:OCRV.raw.length};
  return {btns,cards,diffRows,rawKept,adoptA,adoptB,aCount:A.length,bCount:B.length};
})()`);

ck('D6a. 并排显示两套结果，采用按钮 A/B 都在', ui.btns.includes('a') && ui.btns.includes('b') && ui.cards >= 2, ui);
ck('D6b. 差异逐行标记 + 保留两套原始返回', ui.diffRows > 0 && ui.rawKept === true, { rows: ui.diffRows, rawKept: ui.rawKept });
ck('D6c. 采用 Gemini 结果：进入候选确认页，confirmed 仍为 false',
  ui.adoptB.n === ui.bCount && ui.adoptB.confirmed === true && ui.adoptB.stage === 'confirm', ui.adoptB);
ck('D6d. 采用 SiliconFlow 结果：进入候选确认页，confirmed 仍为 false',
  ui.adoptA.n === ui.aCount && ui.adoptA.confirmed === true && ui.adoptA.stage === 'confirm', ui.adoptA);

const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(path.join(REAL, 'dual-compare-real.png'), Buffer.from(shot.data, 'base64'));
ck('无未捕获运行时异常', errors.length === 0, errors.slice(0, 3));

const pass = checks.filter(c => c.ok).length;
console.log(`\nDUAL SUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
fs.writeFileSync(path.join(REAL, 'dual-adopt-checks.json'), JSON.stringify({ checks, pass, total: checks.length, errors: errors.slice(0, 3), ui }, null, 1));
process.exit(pass === checks.length ? 0 : 1);
