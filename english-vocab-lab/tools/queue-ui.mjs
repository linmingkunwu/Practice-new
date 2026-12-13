import fs from 'fs';

/* 人工校对队列 UI 冒烟测试（尽量非破坏性；整批撤销/恢复后回到原状态） */

const PORT = process.env.CDP_PORT || '9510';
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = 'E:/Git/english-vocab-lab/test-shots/batch20';
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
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
};
const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pend.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
};
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: URL }); await sleep(4200);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 300)); };
const click = sel => ev(`(()=>{const x=document.querySelector(${JSON.stringify(sel)}); if(!x) return false; x.click(); return true})()`);
const waitFor = async (expr, ms = 12000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};

const book = await ev(`(()=>{const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];return b?{id:b.id,entries:b.stats?.entries}:null})()`);
ck('整改/清洗后的书籍存在且 148 条', !!book && book.entries === 148, book);
if (!book) { console.log('SUMMARY fail=1 total=1'); process.exit(1); }

await ev(`location.hash='#/textbooks/${book.id}?tab=queue'`); await sleep(1600);
const ui = await ev(`(()=>{
  const tabs=[...document.querySelectorAll('[data-tb-tab]')].map(t=>t.dataset.tbTab);
  const types=[...document.querySelectorAll('[data-q-type]')].map(b=>({k:b.dataset.qType,t:b.textContent.trim()}));
  const stats=[...document.querySelectorAll('.grid.g4 .stat')].map(x=>x.textContent.replace(/\\s+/g,' ').trim().slice(0,45));
  const cards=[...document.querySelectorAll('.card-h h3')].map(h=>h.textContent.trim());
  const imgs=document.querySelectorAll('[data-q-img]').length;
  const loadedImgs=[...document.querySelectorAll('[data-q-img]')].filter(i=>String(i.src).startsWith('data:image')).length;
  const actions=[...new Set([...document.querySelectorAll('[data-q-act]')].map(b=>b.dataset.qAct))];
  const dual=document.body.textContent.includes('phoneticOriginalBook') && document.body.textContent.includes('phoneticIPA');
  const awake=document.body.textContent.includes('awake') && document.body.textContent.includes('确认前不入正式词库');
  return {tabs,types,stats,cards,imgs,loadedImgs,actions,dual,awake};
})()`);
ck('教材详情出现「人工校对队列」tab', ui.tabs.includes('queue'), ui.tabs);
ck('14 类专项过滤 + 全部 = 15 个过滤按钮（含 59/3/52/20 与音标双轨）',
  ui.types.length === 15 && ['safe-split','split-residual','risky-52','unsplittable-20','missing-definition','abnormal-meaning','mixed-example','phonetic-anomaly','phonetic-book-missing','phonetic-ipa-missing','missing-pos','cross-page-pending','unassigned-fragment','suspect-headword'].every(k => ui.types.some(t => t.k === k)), ui.types.map(t => t.k));
ck('四张统计卡渲染', ui.stats.length >= 4, ui.stats);
ck('包含批量撤销/恢复、awake 特判、待校对卡片', ui.cards.some(c => c.includes('批量清洗')) && ui.cards.some(c => c.includes('awake')), ui.cards.slice(0, 10));
ck('左侧原书 PDF 页面图已渲染并加载', ui.imgs > 0 && ui.loadedImgs > 0, { imgs: ui.imgs, loaded: ui.loadedImgs });
ck('右侧显示音标双轨字段', ui.dual, ui.dual);
ck('awake 特判区块存在', ui.awake, ui.awake);
ck('6 类动作按钮可用', ['accept','edit','reocr','link','invalid','skip','undo'].every(a => ui.actions.includes(a)), ui.actions);

/* 过滤：切到「跨页续接待确认」应列出 8 组两页原图对比 */
await click('[data-q-type="cross-page-pending"]'); await sleep(900);
const edgeView = await ev(`(()=>({
  cards:document.querySelectorAll('[data-q-card]').length,
  twoPageLabels:[...document.querySelectorAll('.card-h .small')].map(x=>x.textContent.trim()).filter(t=>t.includes('跨页比对')).length,
  hasConfirm:[...document.querySelectorAll('[data-q-act="edge-confirm"]')].length,
  text:document.body.textContent.includes('识别出的续文')
}))()`);
ck('跨页待确认过滤显示两页原图对比与确认按钮', edgeView.cards > 0 && edgeView.twoPageLabels > 0 && edgeView.hasConfirm > 0 && edgeView.text, edgeView);

/* 手动编辑弹窗（打开后取消，不保存） */
await click('[data-q-type="all"]'); await sleep(700);
const r1 = await click('[data-q-act="edit"]');
await waitFor(`!!document.querySelector('#modal-host')`, 6000);
const m1 = await ev(`(()=>{const mo=document.querySelector('#modal-host'); return mo?{fields:mo.querySelectorAll('[data-q-edit]').length,close:!!mo.querySelector('[data-modal-close]')}:null})()`);
ck('手动编辑弹窗含 7 原始字段 + 音标双轨 2 栏 = 9 栏且可取消', r1 && m1 && m1.fields === 9 && m1.close, { clicked: r1, modal: m1 });
await click('[data-modal-close]'); await sleep(300);

/* 操作日志弹窗 */
const r2 = await click('[data-q-act="log"]');
await waitFor(`!!document.querySelector('#modal-host')`, 6000);
ck('操作日志弹窗可打开', r2 && await ev(`!!document.querySelector('#modal-host')`), { clicked: r2 });
await click('[data-modal-close]'); await sleep(300);

/* 整批撤销 → 恢复（回到清洗后状态） */
const before = await ev(`(async()=>{const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];const e=(await TB.entries(b.id,true)).find(x=>x.word==='accomplish');return {example:e.example,translation:e.exampleTranslation||''}})()`);
await click('[data-q-act="batch-undo"]');
const undoDone = await waitFor(`(async()=>{const bs=await tbCleanBatches(STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0)))[0].id);return bs.some(b=>b.status==='undone') && !window.__TB_QUEUE_BUSY})()`);
const mid = await ev(`(async()=>{const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];const e=(await TB.entries(b.id,true)).find(x=>x.word==='accomplish');return {example:e.example,count:(await TB.entries(b.id,true)).filter(x=>x.cleanBatchId).length}})()`);
const redoEnabled = await waitFor(`(()=>{const b=document.querySelector('[data-q-act="batch-redo"]');return !!b && !b.disabled})()`);
await click('[data-q-act="batch-redo"]');
const redoDone = await waitFor(`(async()=>{const bs=await tbCleanBatches(STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0)))[0].id);return bs.some(b=>b.status==='pending') && !window.__TB_QUEUE_BUSY})()`);
const after = await ev(`(async()=>{const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];const e=(await TB.entries(b.id,true)).find(x=>x.word==='accomplish');return {example:e.example,translation:e.exampleTranslation||'',count:(await TB.entries(b.id,true)).filter(x=>x.cleanBatchId).length}})()`);
ck('界面上整批撤销与恢复真实生效且回到原状态', undoDone && redoEnabled && redoDone && mid.example !== before.example && mid.count === 0 && after.example === before.example && after.count === 62, { undoDone, redoEnabled, redoDone, before, mid, after });

ck('无未捕获运行时异常', errs.length === 0, errs.slice(0, 3));
const pass = checks.filter(c => c.ok).length;
console.log(`\nQUEUE UI SUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
fs.writeFileSync(ROOT + '/queue-ui-checks.json', JSON.stringify({ checks, pass, total: checks.length, errors: errs.slice(0, 5) }, null, 1));
process.exit(pass === checks.length ? 0 : 1);
