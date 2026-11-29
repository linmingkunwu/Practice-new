import fs from 'fs';

/* 「跨页与未分配内容校对」页面 UI 冒烟测试
 * 只做非破坏性操作：渲染断言 + 打开弹窗后取消。不点保存、不改数据。
 * 复用 batch20-rectify 建立的 book（同一浏览器 profile 内的 IndexedDB）。 */

const PORT = process.env.CDP_PORT || '9430';
const BASE = `http://127.0.0.1:${PORT}`;
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
if (!page) { console.error('no page'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pend = new Map(); const errs = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(m.error) : p.resolve(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text);
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: URL }); await sleep(3200);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail)); };

const book = await ev(`(()=>{const b=STATE.textbooks.find(x=>(x.title||'').includes('专四'));return b?{id:b.id,title:b.title,entries:b.stats&&b.stats.entries}:null})()`);
ck('整改批次书籍存在', !!book, book);
if (!book) { console.log('SUMMARY fail=1 total=1'); process.exit(1); }

await ev(`location.hash='#/textbooks/${book.id}?tab=review'`); await sleep(1400);

const ui = await ev(`(()=>{
  const tabs=[...document.querySelectorAll('[data-tb-tab]')].map(t=>t.dataset.tbTab);
  const stats=[...document.querySelectorAll('.grid.g4 .stat')].map(x=>x.textContent.replace(/\\s+/g,' ').trim().slice(0,40));
  const cards=[...document.querySelectorAll('.card .card-h h3')].map(h=>h.textContent.trim());
  const edgeRows=document.querySelectorAll('[data-rv-act^="cont-"]').length;
  const fragRows=document.querySelectorAll('[data-rv-act^="frag-"]').length;
  const hwRows=document.querySelectorAll('[data-rv-act^="hw-"]').length;
  const fixRows=document.querySelectorAll('[data-rv-act="fix-edit"]').length;
  return {tabs,stats,cards,edgeRows,fragRows,hwRows,fixRows};
})()`);
ck('教材详情页出现「跨页与未分配校对」tab', ui.tabs.includes('review'), ui.tabs);
ck('四张统计卡渲染', ui.stats.length >= 4, ui.stats);
ck('四张内容卡渲染', ['跨页边缘复核', '未分配释义片段', '可疑词头', '字段污染待修正'].every(t => ui.cards.includes(t)), ui.cards);
ck('边缘复核行有可操作按钮', ui.edgeRows > 0, ui.edgeRows);
ck('未分配片段有 3 个动作按钮 ×7 条', ui.fragRows === 21, ui.fragRows);
ck('可疑词头有 2 个判定按钮', ui.hwRows === 2, ui.hwRows);
ck('字段污染行有查看/修正按钮', ui.fixRows > 0, ui.fixRows);

/* 非破坏性交互 1：边缘续接「选择其他词条」弹窗 */
const clickAndModal = async (sel) => {
  const clicked = await ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)}); if(!b) return false; b.click(); return true})()`);
  await sleep(500);
  const m = await ev(`(()=>{const mo=document.querySelector('.modal, .modal-card, [data-modal]'); if(!mo) return null; return {title:(mo.querySelector('h3,h2,.modal-title')||{}).textContent||'', picks:mo.querySelectorAll('[data-pick]').length, fixes:mo.querySelectorAll('[data-fix]').length, close:!!mo.querySelector('[data-modal-close]')}})()`);
  return { clicked, modal: m };
};
const r1 = await clickAndModal('[data-rv-act="cont-pick"]');
ck('边缘复核「选择其他词条」弹窗可打开且列出候选', r1.clicked && r1.modal && r1.modal.picks > 0, r1.modal);
await ev(`(()=>{const b=document.querySelector('[data-modal-close]'); if(b) b.click(); return true})()`); await sleep(300);

/* 非破坏性交互 2：字段修正弹窗（打开后取消，不保存） */
const r2 = await clickAndModal('[data-rv-act="fix-edit"]');
ck('字段修正弹窗可打开且含 7 个字段与原始值对照', r2.clicked && r2.modal && r2.modal.fixes === 7, r2.modal);
await ev(`(()=>{const b=document.querySelector('[data-modal-close]'); if(b) b.click(); return true})()`); await sleep(300);
const stillOpen = await ev(`!!document.querySelector('[data-fix]')`);
ck('取消后弹窗关闭', !stillOpen, stillOpen);

/* 非破坏性交互 3：未分配片段「关联到词条」弹窗 */
const r3 = await clickAndModal('[data-rv-act="frag-pick"]');
ck('未分配片段「关联到词条」弹窗可打开', r3.clicked && r3.modal && r3.modal.picks > 0, r3.modal);
await ev(`(()=>{const b=document.querySelector('[data-modal-close]'); if(b) b.click(); return true})()`); await sleep(300);

/* 数据未被破坏：重新读取条目关键字段 */
const after = await ev(`(async()=>{const b=STATE.textbooks.find(x=>(x.title||'').includes('专四'));const es=await TB.entries(b.id,true);return {n:es.length, license:(es.find(e=>e.word==='license/-ence')||{}).phonetic, awake:(es.find(e=>e.word==='awake')||{}).suspectHeadword, confirmed:es.filter(e=>e.confirmed).length}})()`);
ck('冒烟测试未改变数据（148 条、license 仍为修正值、awake 仍标记可疑、confirmed=0）',
  after.n === 148 && after.license === '/ˈlaɪsəns/' && after.awake === true && after.confirmed === 0, after);

ck('无未捕获运行时异常', errs.length === 0, errs.slice(0, 3));

const pass = checks.filter(c => c.ok).length;
console.log(`\nSUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/batch20/review-ui-checks.json', JSON.stringify({ checks, pass, total: checks.length, errors: errs.slice(0, 5) }, null, 1));
try { await send('Browser.close'); } catch (e) { }
process.exit(pass === checks.length ? 0 : 1);
