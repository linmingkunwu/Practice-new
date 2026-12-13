import fs from 'fs';
import path from 'path';

/* 第一批教材人工校对与正式词库建立：验收脚本
 * 原则：
 *  - 不新增任何 OCR 调用、不处理新页面
 *  - 所有确认动作只用于验证通路，测完立即撤销，最终 confirmed 必须为 0
 *  - 不修改原始 OCR、不修改人工基线
 */

const PORT = process.env.CDP_PORT || '9440';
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

const plan = JSON.parse(fs.readFileSync(path.join(ROOT, 'example-split-plan.json'), 'utf8'));
const histBefore = JSON.parse(fs.readFileSync(path.join(ROOT, 'history-before.json'), 'utf8'));
const safeKeys = plan.safe62.map(r => r.pageNo + '|' + r.word);
const residualKeys = (plan.residual3 || []).map(r => r.pageNo + '|' + r.word);
const riskyKeys = plan.risky52.map(r => r.pageNo + '|' + r.word);
const unKeys = plan.unsplittable20.map(r => r.pageNo + '|' + r.word);

const TAG = process.env.EVIDENCE_TAG || '';
const checks = [];
const EVID = 'test-shots/batch20/proofread-checks-sf' + TAG + '.json';
const RERUN = 'CDP_PORT=9440 node tools/proofread-phase.mjs（基线：p-clean-final6）';
const ck = (name, ok, detail, evidence, rerun) => {
  checks.push({ name, ok: !!ok, detail, evidence: evidence || EVID, rerun: rerun || RERUN });
  console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 300));
};

const live = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  if(!b) return {error:'book-not-found'};
  const es=await TB.entries(b.id,true), ps=await TB.pages(b.id,true);
  const cache={entries:es,pages:ps};
  const S=tbProofreadStats(b,cache);
  const key=e=>e.pageNo+'|'+e.word;
  const hist={}; for(const s of ['words','phrases','groups','mistakes','assignments','homework','sessions']){const arr=await DB.all(s);hist[s]={count:arr.length,ids:arr.map(x=>x.id).sort()};}
  return {bookId:b.id,bookTitle:b.title,stats:b.stats,total:es.length,S,
    entries:es.map(e=>({id:e.id,key:key(e),word:e.word,pageNo:e.pageNo,printedPage:e.printedPage,column:e.column,
      originalOrder:e.originalOrder,order:e.order,lessonId:e.lessonId,lessonTitle:e.lessonTitle,
      stage:tbEntryStage(e),confirmed:!!e.confirmed,userVerified:!!e.userVerified,masterWordId:e.masterWordId||'',
      cleanBatchId:e.cleanBatchId||'',fieldFixStatus:e.fieldFixStatus||'',splitClass:tbSplitClass(e),
      splitResidual:!!e.splitResidual,splitResidualNote:e.splitResidualNote||'',
      example:e.example||'',exampleTranslation:e.exampleTranslation||'',originalFields:e.originalFields||null,
      blockers:tbConfirmBlockers(e),suspectHeadword:!!e.suspectHeadword,headwordVerdict:e.headwordVerdict||'',
      phoneticOriginalBook:e.phoneticOriginalBook||'',phoneticOriginalBookSource:e.phoneticOriginalBookSource||null,
      phoneticIPA:e.phoneticIPA||'',phoneticIPASource:e.phoneticIPASource||'',phoneticIPAStatus:e.phoneticIPAStatus||'',
      reviewAction:e.reviewAction||''})),
    pages:ps.map(p=>({pageNo:p.pageNo,unassigned:(p.continuationFragments||[]).filter(f=>f.unassigned).length,
      unassignedOpen:(p.continuationFragments||[]).filter(f=>f.unassigned&&!f.reviewAction).length,
      edgePending:p.edgeReview?p.edgeReview.pending:0})),
    edge:tbEdgePendingList(cache).map(x=>({id:x.id,prev:x.prevPageNo,cur:x.curPageNo,text:String(x.text||'').slice(0,60),relation:x.relation,candidate:x.candidatePreviousWord||''})),
    studyIds:(await TB.studyEntries(b.id)).map(x=>x.id),
    hist, histNow:{words:(await DB.all('words')).length}
  };
})()`);
if (live.error) {
  const fp = { error: live.error, entries: 0 };
  console.log('WRONG BASELINE：找不到第一批校对基线（' + live.error + '），拒绝给出 PASS。');
  fs.writeFileSync(path.join(ROOT, 'proofread-checks-sf' + TAG + '.json'), JSON.stringify({ wrongBaseline: true, fingerprint: fp, checks: [], pass: 0, total: 1 }, null, 1));
  process.exit(2);
}

const E = live.entries || [];
const byKey = Object.fromEntries(E.map(e => [e.key, e]));
const byId = Object.fromEntries(E.map(e => [e.id, e]));
const S = live.S;

/* 0. 基线指纹：拿错 profile 必须立刻暴露，而不是跑出一份看似通过的报告 */
const fp = {
  entries: E.length,
  cleanBatch: E.filter(e => e.cleanBatchId === 'example-split-62-v1').length,
  safe: E.filter(e => e.splitClass === 'safe-split').length,
  residual: E.filter(e => e.splitClass === 'split-residual').length,
  edge: live.edge.length,
  unassigned: live.pages.reduce((n, p) => n + p.unassigned, 0),
  confirmed: E.filter(e => e.confirmed).length,
  titleHasZhuansi: String(live.bookTitle || '').includes('专四')
};
const fpOk = fp.entries === 148 && fp.cleanBatch === 62 && fp.safe === 59 && fp.residual === 3 &&
  fp.edge === 8 && fp.unassigned === 7 && fp.confirmed === 0 && fp.titleHasZhuansi;
ck('0. 基线指纹正确（148 / 62 / 59 / 3 / 8 / 7 / confirmed 0）', fpOk, fp);
if (!fpOk) {
  console.log('\nWRONG BASELINE：当前 profile 不是第一批校对基线，拒绝继续给出 PASS。');
  fs.writeFileSync(path.join(ROOT, 'proofread-checks-sf' + TAG + '.json'), JSON.stringify({ wrongBaseline: true, fingerprint: fp, checks, pass: 0, total: 1 }, null, 1));
  process.exit(2);
}

/* 1 */
ck('1. 148 条候选数据数量不变（不增不减）', E.length === 148 && live.total === 148,
  { live: E.length, statsEntries: live.stats?.entries });
/* 2 */
const safe = E.filter(e => e.splitClass === 'safe-split');
/* awake 同时属于 59 条拆分之一，但它还是未判定的可疑词头：
 * 可以接受/修改/撤销，但「确认入库」必须等用户先判定它是不是独立词条。
 * 其余 58 条不应有任何阻塞。 */
const safeBad = safe.filter(e => e.cleanBatchId !== 'example-split-62-v1' || e.fieldFixStatus !== 'pending' ||
  !e.originalFields || byKey[e.key] == null ||
  (() => { const r = plan.safe62.find(x => x.pageNo + '|' + x.word === e.key); return !r || e.example !== r.after.example || e.exampleTranslation !== r.after.exampleTranslation; })() ||
  (e.word !== 'awake' && e.blockers.length !== 0) || e.confirmed);
const awakeSafe = safe.find(e => e.word === 'awake');
ck('2. 59 条安全拆分可逐条处理（原始/拆分后/快照/pending；58 条可直接确认，awake 先判词头）',
  safe.length === 59 && safeKeys.length === 62 && residualKeys.length === 3 && safe.every(e => byKey[e.key]) && safeBad.length === 0 &&
  !!awakeSafe && awakeSafe.blockers.length === 1 && awakeSafe.blockers[0].includes('可疑词头'),
  { safe: safe.length, residualExcluded: residualKeys.length, bad: safeBad.map(e => e.word).slice(0, 5), awakeBlockers: awakeSafe && awakeSafe.blockers });
/* 3 */
const residual = E.filter(e => e.splitClass === 'split-residual');
ck('3. 3 条拆分残留单独处理（splitResidual 保持 true、禁止确认入库）',
  residual.length === 3 && residual.every(e => residualKeys.includes(e.key) && e.splitResidual === true &&
    e.blockers.some(b => b.includes('拆分残留')) && !e.confirmed),
  { words: residual.map(e => e.word), notes: residual.map(e => e.splitResidualNote).slice(0, 3) });
/* 4 */
const risky = E.filter(e => e.splitClass === 'risky-52');
const un = E.filter(e => e.splitClass === 'unsplittable-20');
const untouchedBad = [...risky, ...un].filter(e => e.cleanBatchId || e.splitResidual || e.confirmed ||
  (() => { const r = [...plan.risky52, ...plan.unsplittable20].find(x => x.pageNo + '|' + x.word === e.key); return !r || e.example !== r.before.example; })());
ck('4. 72 条不可靠记录没有被自动污染（52 + 20 分类正确、example 未改、无清洗批次）',
  risky.length === 52 && un.length === 20 && riskyKeys.length === 52 && unKeys.length === 20 && untouchedBad.length === 0,
  { risky: risky.length, unsplittable: un.length, bad: untouchedBad.map(e => e.word).slice(0, 5) });
/* 5 */
ck('5. 8 条跨页记录可正确关联（两页信息与续文齐全）',
  live.edge.length === 8 && live.edge.every(x => x.prev && x.cur && x.text) &&
  live.pages.reduce((n, p) => n + (p.edgePending || 0), 0) === 8,
  { list: live.edge.length, pendingSum: live.pages.reduce((n, p) => n + (p.edgePending || 0), 0), pairs: [...new Set(live.edge.map(x => x.prev + '-' + x.cur))] });
/* 6 */
const p21 = live.pages.find(p => p.pageNo === 21), p23 = live.pages.find(p => p.pageNo === 23);
ck('6. 7 条未分配片段不会丢失（p21:1 + p23:6）',
  live.pages.reduce((n, p) => n + p.unassigned, 0) === 7 && p21 && p21.unassigned === 1 && p23 && p23.unassigned === 6,
  { total: live.pages.reduce((n, p) => n + p.unassigned, 0), p21: p21 && p21.unassigned, p23: p23 && p23.unassigned });
/* 7 */
const awake = E.find(e => e.word === 'awake');
ck('7. awake 不会自动进入正式词库（可疑未判定 → 不在 studyEntries）',
  !!awake && awake.suspectHeadword === true && awake.headwordVerdict !== 'entry' &&
  !live.studyIds.includes(awake.id) && awake.blockers.some(b => b.includes('可疑词头')),
  { awake: awake && { sus: awake.suspectHeadword, verdict: awake.headwordVerdict, inStudy: live.studyIds.includes(awake.id), blockers: awake.blockers } });
/* 8 */
const bookPh = E.filter(e => e.phoneticOriginalBook);
const ipaStatus = E.filter(e => e.phoneticIPAStatus === 'pending');
const guard = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  const es=await TB.entries(b.id,true);
  const orig=es.find(e=>e.phoneticOriginalBook);
  const copy=JSON.parse(JSON.stringify(orig));
  await tbInitPhoneticTracks(copy,{bookVerified:true,bookPhonetic:'/FAKE-NEVER-WRITE/',crop:'selftest'});
  return {word:orig.word,before:orig.phoneticOriginalBook,after:copy.phoneticOriginalBook,ipaBefore:orig.phoneticIPA,ipaAfter:copy.phoneticIPA};
})()`);
ck('8. 原书音标与规范 IPA 保持独立（11 条来源可溯，导入不覆盖已有原书标音）',
  bookPh.length === 11 && bookPh.every(e => e.phoneticOriginalBookSource && e.phoneticOriginalBookSource.by === 'agent-page-image-review') &&
  ipaStatus.length === 148 && guard.before === guard.after && guard.after !== '/FAKE-NEVER-WRITE/' &&
  (awake && awake.phoneticIPA === ''),
  { book: bookPh.length, ipaPending: ipaStatus.length, guard });
/* 9 */
const histKeys = Object.keys(histBefore).filter(k => k !== 'meta');
const histSame = histKeys.every(k => JSON.stringify(live.hist[k]) === JSON.stringify(histBefore[k]));
ck('9. 历史学习数据不受影响（words/phrases/groups/mistakes 等数量与 id 完全一致）',
  histSame, { same: histSame, now: histKeys.map(k => k + ':' + live.hist[k].count) });
/* 10 */
const flow = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  let es=await TB.entries(b.id,true);
  const e=es.find(x=>x.word==='accomplish'&&!x.confirmed);
  const words0=(await DB.all('words')).length;
  const alog=await tbReviewActionApply(b,e,'accept',{note:'自测：接受修正 ≠ 确认入库'});
  let a2=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
  const acceptConfirmed=a2.confirmed;
  await tbReviewActionUndo(alog.actionId);
  /* 独立状态：标记已核对（不入库），应 confirmed=false / userVerified=true / 不进 studyEntries */
  const vlog=await tbMarkEntryVerified(b,e,{by:'selftest',note:'自测：已核对不入库，随后撤销'});
  let av=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
  const verified={confirmed:av.confirmed,userVerified:av.userVerified,stage:tbEntryStage(av),master:!!av.masterWordId};
  const studyV=(await TB.studyEntries(b.id)).some(x=>x.id===e.id);
  await tbReviewActionUndo(vlog.log.actionId);
  let av2=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
  const verifiedUndo={confirmed:av2.confirmed,userVerified:av2.userVerified,stage:tbEntryStage(av2)};
  const {log}=await tbConfirmEntry(b,e,{by:'selftest',note:'自测确认后立即撤销，不留在正式词库'});
  let a3=(await TB.entries(b.id,true)).find(x=>x.id===e.id);
  const study1=(await TB.studyEntries(b.id)).some(x=>x.id===e.id);
  return {entryId:e.id,word:e.word,confirmLogId:log.actionId,acceptConfirmed,
    afterConfirm:{confirmed:a3.confirmed,userVerified:a3.userVerified,master:!!a3.masterWordId,stage:tbEntryStage(a3)},
    study1,verified,studyV,verifiedUndo,words0,words1:(await DB.all('words')).length};
})()`);
await send('Page.navigate', { url: URL }); await sleep(3800);
const persisted = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  const es=await TB.entries(b.id,true); const e=es.find(x=>x.id===${JSON.stringify(flow.entryId)});
  return {confirmed:e&&e.confirmed,master:!!(e&&e.masterWordId),inStudy:(await TB.studyEntries(b.id)).some(x=>x.id===${JSON.stringify(flow.entryId)})};
})()`);
const undone = await ev(`(async()=>{ const r=await tbReviewActionUndo(${JSON.stringify(flow.confirmLogId)}); const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(c.stats?.entries||0)))[0]; const es=await TB.entries(b.id,true); const e=es.find(x=>x.id===${JSON.stringify(flow.entryId)}); return {r,confirmed:e.confirmed,master:!!e.masterWordId,userVerified:!!e.userVerified,stage:tbEntryStage(e),inStudy:(await TB.studyEntries(b.id)).some(x=>x.id===${JSON.stringify(flow.entryId)}),words:(await DB.all('words')).length}; })()`);
const finalConfirmed = await ev(`(async()=>{const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];const es=await TB.entries(b.id,true);return {confirmed:es.filter(e=>e.confirmed).length,formal:es.filter(e=>tbEntryStage(e)==='formal').length,verifiedOnly:es.filter(e=>tbEntryStage(e)==='verified').length,study:(await TB.studyEntries(b.id)).length};})()`);
ck('10a. 接受修正不会变成 confirmed（reviewAction=accepted ≠ 已确认）', flow.acceptConfirmed === false, { acceptConfirmed: flow.acceptConfirmed });
ck('10d. 「已核对」是独立状态：userVerified=true 但 confirmed=false、不入正式词库，且可撤销',
  flow.verified.confirmed === false && flow.verified.userVerified === true && flow.verified.stage === 'verified' &&
  flow.verified.master === false && flow.studyV === false &&
  flow.verifiedUndo.confirmed === false && flow.verifiedUndo.userVerified === false && flow.verifiedUndo.stage !== 'verified' &&
  finalConfirmed.verifiedOnly === 0,
  { verified: flow.verified, studyV: flow.studyV, verifiedUndo: flow.verifiedUndo, finalVerifiedOnly: finalConfirmed.verifiedOnly });
ck('10b. 用户确认后进入正式词库，刷新仍保留',
  flow.afterConfirm.confirmed === true && flow.afterConfirm.master && flow.afterConfirm.stage === 'formal' && flow.study1 &&
  persisted.confirmed === true && persisted.master === true && persisted.inStudy === true,
  { afterConfirm: flow.afterConfirm, persisted });
ck('10c. 撤销确认后回到待确认，正式词库与全局词库同时复原，最终 confirmed=0',
  undone.confirmed === false && undone.master === false && undone.userVerified === false && undone.inStudy === false &&
  undone.words === flow.words0 && finalConfirmed.confirmed === 0 && finalConfirmed.formal === 0 && finalConfirmed.study === 0,
  { undone: { confirmed: undone.confirmed, master: undone.master, userVerified: undone.userVerified, inStudy: undone.inStudy, words: undone.words }, flowWords0: flow.words0, finalConfirmed });

/* ---------------- UI：校对总览 ---------------- */
await ev(`location.hash='#/textbooks/'+${JSON.stringify(live.bookId)}+'?tab=progress'`); await sleep(1500);
const ui1 = await ev(`(()=>{
  const cards=[...document.querySelectorAll('.grid.g4 .stat')].map(x=>x.textContent.replace(/\\s+/g,' ').trim().slice(0,50));
  const stageCards=[...document.querySelectorAll('[data-stage-card]')].map(x=>({k:x.dataset.stageCard,n:+x.dataset.stageCount,label:x.textContent.replace(/\\s+/g,' ').trim().slice(0,40)}));
  const batchBtn=document.querySelector('[data-prog-act="batch-confirm-safe"]');
  return {cards,stageCards,rows:document.querySelectorAll('table.table tbody tr').length,
    batch:{exists:!!batchBtn,disabled:batchBtn?batchBtn.disabled:null,text:batchBtn?batchBtn.textContent.trim():''},
    body:document.body.textContent.includes('不会因为执行过确定性拆分就自动算作你已确认')};
})()`);
const stageOk = ui1.stageCards.length === 5 && ['ocr', 'cleaned', 'verified', 'formal', 'invalid'].every(k => {
  const c = ui1.stageCards.find(x => x.k === k); return c && c.n === S.stageCount[k];
});
ck('11. 校对总览渲染 8 项待确认统计 + 恰好 5 个状态分布（逐项数量核对）',
  ui1.cards.length === 8 && stageOk,
  { cards: ui1.cards.length, stageCards: ui1.stageCards, expect: S.stageCount, rows: ui1.rows });
ck('12. 批量确认有闸门：初始未查看时按钮禁用，不能默认全部正确', ui1.batch.exists && ui1.batch.disabled === true, ui1.batch);

/* ---------------- UI：逐条查看 59 条差异后闸门才打开 ---------------- */
const gate = await ev(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  TB_UI.queue.perPage=100; TB_UI.queue.type='safe-split'; TB_UI.queue.page=1;
  location.hash='#/textbooks/'+${JSON.stringify(live.bookId)}+'?tab=queue';
  await sleep(1400);
  const btns=[...document.querySelectorAll('[data-q-act="diff"]')];
  const n=btns.length;
  for(const b of btns){ b.click(); await sleep(35); const c=document.querySelector('[data-modal-close]'); if(c)c.click(); await sleep(15); }
  return {n,viewed:TB_UI.queue.viewed.size,cards:document.querySelectorAll('[data-q-card]').length};
})()`);
await ev(`location.hash='#/textbooks/'+${JSON.stringify(live.bookId)}+'?tab=progress'`); await sleep(1500);
const ui2 = await ev(`(()=>{const b=document.querySelector('[data-prog-act="batch-confirm-safe"]');const t=document.body.textContent.match(/已查看\\s*\\d+\\s*\\/\\s*\\d+/);return {disabled:b?b.disabled:null,text:b?b.textContent.trim():'',badge:t?t[0]:''}})()`);
ck('13. 59 条差异逐条打开后，批量确认才解禁（闸门真实生效）',
  gate.n === 59 && gate.viewed === 59 && gate.cards === 59 && ui2.disabled === false,
  { opened: gate.n, viewed: gate.viewed, cards: gate.cards, ui2 });
ck('14. 页面提示未把自动拆分当作已确认', ui1.body === true, ui1.body);

/* ---------------- UI：专项队列与正式词库 ---------------- */
const q = await ev(`(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  /* 先真正进入 queue tab（hash 决定渲染哪个页面），再在同一 tab 内切过滤并显式 renderRoute() */
  location.hash='#/textbooks/'+${JSON.stringify(live.bookId)}+'?tab=queue';
  await sleep(1300);
  const go=async(t)=>{TB_UI.queue.type=t;TB_UI.queue.page=1;renderRoute();await sleep(1000);};
  await go('split-residual');
  const res={cards:document.querySelectorAll('[data-q-card]').length,disabled:[...document.querySelectorAll('[data-q-act="confirm-entry"]')].filter(b=>b.disabled).length,edit:document.querySelectorAll('[data-q-act="residual-edit"]').length};
  await go('risky-52');
  const risky={cards:document.querySelectorAll('[data-q-card]').length,suggest:document.querySelectorAll('[data-q-act="suggest"]').length};
  await go('unsplittable-20');
  const un={cards:document.querySelectorAll('[data-q-card]').length};
  await go('safe-split');
  const safe={cards:document.querySelectorAll('[data-q-card]').length,confirmEnabled:[...document.querySelectorAll('[data-q-act="confirm-entry"]')].filter(b=>!b.disabled).length};
  return {res,risky,un,safe};
})()`);
ck('15. 四个专项队列可分别进入（59 安全 / 3 残留 / 52 不可靠 / 20 复杂）',
  q.res.cards === 3 && q.risky.cards === 52 && q.un.cards === 20 &&
  q.res.edit === 3 && q.res.disabled === 3 && q.risky.suggest === 52 &&
  q.safe.cards === 59 && q.safe.confirmEnabled === 58,
  q);

ck('无未捕获运行时异常', errors.length === 0, errors.slice(0, 5));

const pass = checks.filter(c => c.ok).length;
console.log(`\nPROOFREAD SUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
try {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(ROOT, 'proofread-progress-ui' + TAG + '.png'), Buffer.from(shot.data, 'base64'));
} catch (e) { }
fs.writeFileSync(path.join(ROOT, 'proofread-checks-sf' + TAG + '.json'), JSON.stringify({
  checks, pass, total: checks.length, errors: errors.slice(0, 5),
  fingerprint: fp, stats: S, flow, gate, finalConfirmed
}, null, 1));
process.exit(pass === checks.length ? 0 : 1);
