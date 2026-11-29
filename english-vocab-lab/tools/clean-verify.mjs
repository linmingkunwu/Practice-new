import fs from 'fs';
import path from 'path';

/* 最终 10 项校验 + 保存/撤销实测。全部在真实 IndexedDB 数据上执行。 */

const PORT = process.env.CDP_PORT || '9510';
const BASE = `http://127.0.0.1:${PORT}`;
const ROOT = 'E:/Git/english-vocab-lab/test-shots/batch20';
const URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
await send('Runtime.enable');
await send('Page.navigate', { url: URL });
await sleep(4200);

const rd = JSON.parse(fs.readFileSync(path.join(ROOT, 'cleaning-readback.json'), 'utf8'));
const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'example-split-plan.json'), 'utf8'));
const histBefore = JSON.parse(fs.readFileSync(path.join(ROOT, 'history-before.json'), 'utf8'));

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 260)); };

const live = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  if(!b) return {error:'book-not-found'};
  const es=await TB.entries(b.id,true), ps=await TB.pages(b.id,true);
  const hist={};
  for(const s of ['words','phrases','groups','mistakes','assignments','homework','sessions']) {
    const arr=await DB.all(s); hist[s]={count:arr.length,ids:arr.map(x=>x.id).sort()};
  }
  const imgs=[];
  for(const p of ps){ const s=await TB.pageImage(p.id); if(s) imgs.push(p.pageNo); }
  return {bookId:b.id, stats:b.stats, entries:es.map(e=>({
    id:e.id,word:e.word,pageNo:e.pageNo,printedPage:e.printedPage,column:e.column,
    originalOrder:e.originalOrder,order:e.order,lessonId:e.lessonId,lessonTitle:e.lessonTitle,
    partId:e.partId,partTitle:e.partTitle,confirmed:e.confirmed,
    cleanBatchId:e.cleanBatchId||'',fieldFixStatus:e.fieldFixStatus||'',
    originalFields:e.originalFields||null,correctedFields:e.correctedFields||null,
    phoneticOriginalBook:e.phoneticOriginalBook||'',phoneticOriginalBookSource:e.phoneticOriginalBookSource||null,
    phoneticIPA:e.phoneticIPA||'',phoneticIPASource:e.phoneticIPASource||'',phoneticIPAStatus:e.phoneticIPAStatus||'',
    phonetic:e.phonetic,pos:e.pos,meaning:e.meaning,definition:e.definition,
    example:e.example,exampleTranslation:e.exampleTranslation||'',
    suspectHeadword:!!e.suspectHeadword,headwordVerdict:e.headwordVerdict||'',
    notEntry:!!e.notEntry,invalidMarked:!!e.invalidMarked,
    reviewAction:e.reviewAction||'',crossPageContinuations:e.crossPageContinuations||null,
    splitResidual:!!e.splitResidual
  })), pages:ps.map(p=>({pageNo:p.pageNo,printedPage:p.printedPage,
    frags:(p.continuationFragments||[]).length,
    unassigned:(p.continuationFragments||[]).filter(f=>f.unassigned).length,
    edgeReview:p.edgeReview?{prevPageNo:p.edgeReview.prevPageNo,curPageNo:p.edgeReview.curPageNo,
      applied:p.edgeReview.applied,pending:p.edgeReview.pending}:null})),
    hist, imgs,
    edgePending:tbEdgePendingList(TB_CACHE[b.id]||{entries:es,pages:ps}),
    batches:await tbCleanBatches(b.id)
  };
})()`);
if (live.error) { console.error(live); process.exit(1); }

const E = live.entries, P = live.pages;
const byId = Object.fromEntries(E.map(e => [e.id, e]));
const byKey = Object.fromEntries(E.map(e => [e.pageNo + '|' + e.word, e]));
const keyOf = r => r.pageNo + '|' + r.word;
const planByKey = Object.fromEntries([...plan.safe62, ...plan.risky52, ...plan.unsplittable20].map(r => [keyOf(r), r]));

/* 1 */
ck('1. 148 条数据数量校验（不增不减）', E.length === 148 && rd.entries.length === 148, { live: E.length, readback: rd.entries.length });
/* 2 */
const unassigned = P.reduce((n, p) => n + p.unassigned, 0);
ck('2. 7 条未分配片段校验（p21:1 + p23:6）', unassigned === 7 && P.find(p => p.pageNo === 21).unassigned === 1 && P.find(p => p.pageNo === 23).unassigned === 6,
  { total: unassigned, p21: P.find(p => p.pageNo === 21).unassigned, p23: P.find(p => p.pageNo === 23).unassigned });
/* 3 */
const ep = live.edgePending;
ck('3. 8 条待确认边缘结果校验', ep.length === 8 && P.reduce((n, p) => n + (p.edgeReview ? p.edgeReview.pending : 0), 0) === 8,
  { list: ep.length, pendingSum: P.reduce((n, p) => n + (p.edgeReview ? p.edgeReview.pending : 0), 0), pairs: [...new Set(ep.map(x => x.prevPageNo + '-' + x.curPageNo))] });
/* 4 */
const safeKeys = plan.safe62.map(keyOf);
const changed = safeKeys.filter(key => {
  const e = byKey[key], r = planByKey[key];
  return e && r && e.cleanBatchId === 'example-split-62-v1' && e.fieldFixStatus === 'pending' &&
    e.example === r.after.example && e.exampleTranslation === r.after.exampleTranslation &&
    e.meaning === r.before.meaning && e.confirmed === false;
});
ck('4. 62 条候选拆分校验（example/译文/原始释义/状态）', changed.length === 62 && safeKeys.length === 62,
  { ok: changed.length, expected: 62, bad: safeKeys.filter(f => !changed.includes(f)).slice(0, 5) });
/* 4b：拆分后仍含中文的 3 条必须被如实标记，不能静默算「已完成」 */
const residualPlan = plan.residual3 || [];
const residualLive = E.filter(e => e.splitResidual);
ck('4b. 62 条中 3 条拆分残留已如实标记待人工（未静默通过）',
  residualPlan.length === 3 && residualLive.length === 3 &&
  residualPlan.every(r => { const e = byKey[String(r.pageNo) + '|' + r.word]; return e && e.splitResidual && e.fieldFixStatus === 'pending'; }),
  { plan: residualPlan.map(r => r.word), live: residualLive.map(e => e.word) });
/* 5 */
const forbidden = [...plan.risky52, ...plan.unsplittable20].map(keyOf);
const untouched = forbidden.filter(key => {
  const e = byKey[key], r = planByKey[key];
  return e && !e.cleanBatchId && e.example === r.before.example &&
    (e.exampleTranslation || '') === (r.before.exampleTranslation || '');
});
ck('5. 52+20=72 条不可靠记录未被自动修改', untouched.length === 72 && forbidden.length === 72,
  { untouched: untouched.length, total: forbidden.length, violations: forbidden.filter(k => !untouched.includes(k)).slice(0, 3) });
/* 6 */
const modified = E.filter(e => e.correctedFields || e.cleanBatchId);
const snapOk = modified.filter(e => e.originalFields && typeof e.originalFields.example === 'string' &&
  typeof e.originalFields.meaning === 'string' && typeof e.originalFields.phonetic === 'string');
const safeKeys2 = plan.safe62.map(keyOf);
const origIntact = safeKeys2.every(key => {
  const e = byKey[key], r = planByKey[key];
  return e && r && e.originalFields && e.originalFields.example === r.before.example;
});
ck('6. 原始 OCR 快照完整性（所有被改条目都有快照 + 20 页模型全文）',
  snapOk.length === modified.length && origIntact && P.length === 20,
  { modified: modified.length, withSnapshot: snapOk.length, safeOriginalIntact: origIntact, pages: P.length });
/* 7 */
const dual = E.filter(e => e.phoneticIPAStatus === 'pending' && e.phoneticIPASource !== undefined);
const bookPh = E.filter(e => e.phoneticOriginalBook);
const bookPhSourced = bookPh.filter(e => e.phoneticOriginalBookSource && e.phoneticOriginalBookSource.by === 'agent-page-image-review');
const ipaEmpty = E.filter(e => !e.phoneticIPA);
ck('7. 双轨音标完整性（原书只来自原图 / IPA 有独立来源 / 不可靠留空）',
  dual.length === 148 && bookPh.length === 11 && bookPhSourced.length === 11 && ipaEmpty.every(e => !e.phoneticIPASource),
  { dual: dual.length, bookPhonetic: bookPh.length, sourced: bookPhSourced.length, ipaEmpty: ipaEmpty.length, words: ipaEmpty.map(e => e.word).slice(0, 8) });
/* 8 */
const l1 = E.filter(e => e.pageNo <= 18), l2 = E.filter(e => e.pageNo >= 19);
const orderBad = [];
const RANK = { left: 0, single: 1, right: 2 };
for (const p of [...new Set(E.map(e => e.pageNo))].sort((a, b) => a - b)) {
  let prev = [-1, -1];
  E.filter(e => e.pageNo === p).sort((a, b) => a.order - b.order).forEach(e => {
    const cur = [RANK[e.column] == null ? 1 : RANK[e.column], e.originalOrder || 0];
    if (cur[0] < prev[0] || (cur[0] === prev[0] && cur[1] < prev[1])) orderBad.push(e.word);
    prev = cur;
  });
}
ck('8. Lesson 及原书顺序完整性', E.every(e => e.lessonTitle && e.partTitle && Number.isFinite(e.printedPage)) &&
  l1.every(e => e.lessonTitle === 'Lesson 1') && l2.every(e => e.lessonTitle === 'Lesson 2') && orderBad.length === 0,
  { l1: l1.length, l2: l2.length, orderBad: orderBad.slice(0, 5) });
/* 9 */
const histKeys = Object.keys(histBefore).filter(k => k !== 'meta');
const histSame = histKeys.every(k => JSON.stringify(live.hist[k]) === JSON.stringify(histBefore[k]));
const dangerous = ['words', 'phrases', 'groups', 'mistakes', 'assignments', 'homework', 'sessions'];
const touched = (rd.putStores || []).filter(s => dangerous.includes(s));
ck('9. 历史错题和学习记录完整性（清洗未写入这些 store）', histSame && touched.length === 0,
  { same: histSame, dangerousStoresTouched: touched, putStores: rd.putStores, before: histKeys.map(k => k + ':' + histBefore[k].count) });

/* 10. 用户操作后的保存和撤销（含刷新持久化 + 整批撤销/恢复） */
const actionTest = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  const es=await TB.entries(b.id,true);
  const e=es.find(x=>x.word==='accomplish');
  const before={reviewAction:e.reviewAction||'',fieldFixStatus:e.fieldFixStatus||'',confirmed:e.confirmed};
  const log=await tbReviewActionApply(b,e,'accept',{note:'最终校验：模拟用户接受修正'});
  const after=await TB.entries(b.id,true);
  const a2=after.find(x=>x.id===e.id);
  return {entryId:e.id,actionId:log.actionId,before,
    after:{reviewAction:a2.reviewAction,fieldFixStatus:a2.fieldFixStatus,confirmed:a2.confirmed}};
})()`);
await send('Page.navigate', { url: URL }); await sleep(3600);
const persisted = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  const es=await TB.entries(b.id,true); const e=es.find(x=>x.id===${JSON.stringify(actionTest.entryId)});
  return {reviewAction:e.reviewAction,confirmed:e.confirmed};
})()`);
const undone = await ev(`(async()=>{ return await tbReviewActionUndo(${JSON.stringify(actionTest.actionId)}); })()`);
const restored = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  const es=await TB.entries(b.id,true); const e=es.find(x=>x.id===${JSON.stringify(actionTest.entryId)});
  return {reviewAction:e.reviewAction||'',fieldFixStatus:e.fieldFixStatus||'',confirmed:e.confirmed};
})()`);
ck('10a. 用户操作已保存且在刷新后仍存在', actionTest.after.reviewAction === 'accepted' && persisted.reviewAction === 'accepted' && persisted.confirmed === false, { actionTest, persisted });
ck('10b. 撤销单步操作恢复修改前状态', undone.ok && restored.reviewAction === actionTest.before.reviewAction && restored.confirmed === false, { undone, restored, before: actionTest.before });

const batchTest = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  const u=await tbCleanBatchUndo('example-split-62-v1');
  const es1=await TB.entries(b.id,true);
  const undoneCount=es1.filter(x=>x.cleanBatchId).length;
  const sample=es1.find(x=>x.word==='accomplish');
  const r=await tbCleanBatchRedo('example-split-62-v1');
  const es2=await TB.entries(b.id,true);
  const redoneCount=es2.filter(x=>x.cleanBatchId==='example-split-62-v1').length;
  const sample2=es2.find(x=>x.word==='accomplish');
  return {undoRestored:u.restored, undoneCount, sampleUndone: sample && {example:sample.example,translation:sample.exampleTranslation},
    redoApplied:r.applied, redoneCount, sampleRedone: sample2 && {example:sample2.example,translation:sample2.exampleTranslation},
    batchStatus:(await tbCleanBatches(b.id)).map(x=>x.status)};
})()`);
ck('10c. 整批清洗可撤销并恢复（62 条）', batchTest.undoRestored === 62 && batchTest.undoneCount === 0 &&
  batchTest.redoApplied === 62 && batchTest.redoneCount === 62 &&
  batchTest.sampleUndone.example !== batchTest.sampleRedone.example, batchTest);

ck('页面原图已入库（20 页）', live.imgs.length === 20, { count: live.imgs.length });
ck('无未捕获运行时异常', errors.length === 0, errors.slice(0, 3));

const pass = checks.filter(c => c.ok).length;
console.log(`\nCLEAN VERIFY SUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
fs.writeFileSync(path.join(ROOT, 'clean-verify-checks.json'), JSON.stringify({ checks, pass, total: checks.length, errors: errors.slice(0, 5), actionTest, batchTest }, null, 1));
process.exit(pass === checks.length ? 0 : 1);
