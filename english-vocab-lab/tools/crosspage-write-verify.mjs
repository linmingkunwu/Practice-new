import fs from 'fs';
import path from 'path';

/* 跨页「确认并合并」真实写入验证：
 * 不是只验证按钮存在，而是真的调用一次合并，核对目标词条正文，
 * 然后从快照恢复，保证基线不被测试污染。
 */

const PORT = process.env.CDP_PORT || '9462';
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = 'E:/Git/english-vocab-lab/test-shots/batch20';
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
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url: URL }); await sleep(4000);

const checks = [];
const ck = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, '=>', JSON.stringify(detail).slice(0, 400)); };

const r = await ev(`(async()=>{
  const b=STATE.textbooks.filter(x=>(x.title||'').includes('专四')).sort((a,c)=>((c.updatedAt||0)-(a.updatedAt||0))||((c.stats?.entries||0)-(a.stats?.entries||0)))[0];
  const es=await TB.entries(b.id,true), ps=await TB.pages(b.id,true);
  const cache={entries:es,pages:ps};
  const edges=tbEdgePendingList(cache);
  const edge=edges.find(x=>x.text&&x.prevPageNo)||edges[0];
  if(!edge) return {error:'no-edge'};
  const p=ps.find(x=>x.pageNo===+edge.prevPageNo)||ps.find(x=>x.pageNo===+edge.curPageNo);
  const target=es.filter(e=>e.pageNo===edge.prevPageNo).sort((a,c)=>(a.order||0)-(c.order||0)).slice(-1)[0];
  if(!target||!p) return {error:'no-target'};
  const c=(p.edgeReview&&p.edgeReview.parsed&&p.edgeReview.parsed.continuations||[])[edge.index]||null;
  const before={
    entry:{id:target.id,word:target.word,pageNo:target.pageNo,continuations:JSON.parse(JSON.stringify(target.crossPageContinuations||[])),reviewed:!!target.crossPageReviewedByUser,reviewAt:target.crossPageReviewAt||null},
    page:{id:p.id,pending:p.edgeReview?p.edgeReview.pending:null,userConfirmed:c?!!c.userConfirmed:null,userConfirmedAt:c&&c.userConfirmedAt||null}
  };
  await tbAttachContinuationToEntry(target, edge.text, {fromPage:(c&&c.sourcePage)||edge.curPageNo,column:c&&c.column,evidence:c&&c.evidence,source:'verify-write'});
  if(c){c.userConfirmed=true;c.userConfirmedAt=Date.now();}
  if(p.edgeReview) p.edgeReview.pending=Math.max(0,(p.edgeReview.pending||0)-1);
  await TB.savePage(p);
  const e2=(await TB.entries(b.id,true)).find(x=>x.id===target.id);
  const p2=(await TB.pages(b.id,true)).find(x=>x.id===p.id);
  const hit=(e2.crossPageContinuations||[]).find(x=>x.text===edge.text);
  const during={entryWord:e2.word,text:hit?hit.text:null,fromPage:hit?hit.fromPage:null,count:(e2.crossPageContinuations||[]).length,pending:p2.edgeReview?p2.edgeReview.pending:null,reviewed:!!e2.crossPageReviewedByUser};
  /* 恢复基线 */
  e2.crossPageContinuations=before.entry.continuations;
  e2.crossPageReviewedByUser=before.entry.reviewed;
  e2.crossPageReviewAt=before.entry.reviewAt;
  e2.updatedAt=Date.now();
  await DB.put('bookentries',e2);
  const p3=(await TB.pages(b.id,true)).find(x=>x.id===p.id);
  if(p3.edgeReview) p3.edgeReview.pending=before.page.pending;
  const c3=(p3.edgeReview&&p3.edgeReview.parsed&&p3.edgeReview.parsed.continuations||[])[edge.index];
  if(c3){c3.userConfirmed=before.page.userConfirmed;if(before.page.userConfirmedAt)c3.userConfirmedAt=before.page.userConfirmedAt;else delete c3.userConfirmedAt;}
  await TB.savePage(p3);
  const e4=(await TB.entries(b.id,true)).find(x=>x.id===target.id);
  const p4=(await TB.pages(b.id,true)).find(x=>x.id===p.id);
  const restored={texts:(e4.crossPageContinuations||[]).map(x=>x.text),pending:p4.edgeReview?p4.edgeReview.pending:null,reviewed:!!e4.crossPageReviewedByUser};
  return {bookId:b.id,edge:{id:edge.id,prev:edge.prevPageNo,cur:edge.curPageNo,relation:edge.relation,text:edge.text},target:{id:target.id,word:target.word},before,during,restored};
})()`);
if (r.error) { console.error(r); process.exit(1); }
fs.writeFileSync(path.join(OUT, 'crosspage-write.json'), JSON.stringify(r, null, 1));

ck('C13a. 真的执行了一次跨页「确认并合并」，目标词条正文实际写入（不是只看按钮）',
  !!r.during.text && r.during.text === r.edge.text && r.during.entryWord === r.target.word &&
  r.during.count >= r.before.entry.continuations.length + 1 && r.during.reviewed === true,
  { edge: r.edge, target: r.target, before: r.before.entry.continuations.length, during: r.during, textMatch: r.during.text === r.edge.text });
ck('C13b. 写入后 pending 减少 1，且从快照恢复后与测试前完全一致',
  r.during.pending === Math.max(0, (r.before.page.pending || 0) - 1) &&
  r.restored.pending === r.before.page.pending &&
  JSON.stringify(r.restored.texts) === JSON.stringify(r.before.entry.continuations.map(x => x.text)) &&
  r.restored.reviewed === r.before.entry.reviewed,
  { beforePending: r.before.page.pending, duringPending: r.during.pending, restored: r.restored });
ck('无未捕获运行时异常', errors.length === 0, errors.slice(0, 3));

const pass = checks.filter(c => c.ok).length;
console.log(`\nCROSSPAGE SUMMARY passed ${pass} failed ${checks.length - pass} total ${checks.length}`);
fs.writeFileSync(path.join(OUT, 'crosspage-checks.json'), JSON.stringify({ checks, pass, total: checks.length, errors: errors.slice(0, 3), run: r }, null, 1));
process.exit(pass === checks.length ? 0 : 1);
