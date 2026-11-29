import fs from 'fs';
const PORT = process.env.CDP_PORT || '9410';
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
const click = sel => ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.click(); return true})()`);

/* ---- 1. 生成试卷并从试卷页进入批改，验证任务自动绑定 ---- */
const paper = await ev(`(async()=>{
  PAPER_OPTS.title='审计联动卷'; PAPER_OPTS.count=3; PAPER_OPTS.type='zh'; PAPER_OPTS.source='all';
  await generatePaper(Object.assign({},PAPER_OPTS));
  const a=STATE.assignments[STATE.assignments.length-1];
  location.hash='#/paper'; renderRoute();
  return {id:a.id, taskId:a.taskId, answers:a.items.map(x=>x.answer), prompts:a.items.map(x=>x.prompt)};
})()`);
await sleep(500);
const btnExists = await ev(`!!document.querySelector('[data-paper-ocr="${paper.id}"]')`);
check('试卷页提供“完成后批改”入口', btnExists);
await click(`[data-paper-ocr="${paper.id}"]`);
await sleep(500);
const bound = await ev(`({hash:location.hash, stage:OCRV.stage, assignmentId:OCRV.assignmentId, text:document.querySelector('#content')?.innerText.slice(0,140)})`);
check('从试卷进入批改自动绑定任务 ID', bound.hash === '#/ocr' && bound.assignmentId === paper.id, JSON.stringify(bound));

/* ---- 2. 外部桥接粘贴低置信度结果 ---- */
await ev(`OCRV.provider='bridge'; renderRoute()`);
await sleep(300);
const bridgeJson = {
  pages: [{
    pageNumber: 1, items: [
      { questionNumber: 1, recognizedText: paper.answers[0], confidence: 0.96 },
      { questionNumber: 2, recognizedText: 'zzz', confidence: 0.41 },
      { questionNumber: 3, recognizedText: paper.answers[2], confidence: 0.9 }
    ]
  }]
};
await ev(`OCRV.bridgeText=${JSON.stringify(JSON.stringify(bridgeJson))}; renderRoute()`);
await sleep(250);
await click('#bridge-parse');
await sleep(500);
const parsed = await ev(`({stage:OCRV.stage, n:OCRV.items.length, confirmed:OCRV.items.map(x=>x.confirmed), conf:OCRV.items.map(x=>x.confidence)})`);
check('桥接结果进入确认页', parsed.stage === 'confirm' && parsed.n === 3, JSON.stringify(parsed));
check('低置信度桥接结果不自动确认', parsed.confirmed[1] === false && parsed.confirmed[0] === true, JSON.stringify(parsed.confirmed));

/* ---- 3. 人工改写字迹后置信度提升 ---- */
await ev(`(()=>{const inp=document.querySelector('[data-ocr-text="1"]'); inp.value=${JSON.stringify(paper.answers[1])}; inp.dispatchEvent(new Event('input')); return true})()`);
await sleep(200);
const edited = await ev(`({text:OCRV.items[1].text, conf:OCRV.items[1].confidence, review:OCRV.items[1].needsReview, original:OCRV.items[1].ocrText, corrected:!!OCRV.items[1].humanCorrected})`);
check('人工改写保留原始识别并标记已人工修正', edited.original === 'zzz' && edited.corrected && edited.conf === 1 && edited.review === false, JSON.stringify(edited));
await ev(`document.querySelector('[data-ocr-confirm="1"]').click()`);
await sleep(150);
const confNow = await ev(`OCRV.items.map(x=>x.confirmed)`);
check('逐项确认生效', confNow.every(Boolean), JSON.stringify(confNow));

/* ---- 4. 批改：修正后的题目应判对，不再降级为待核对 ---- */
const sessionsBefore = await ev(`STATE.sessions.length`);
await click('#ocr-grade');
await sleep(400);
const dlg = await ev(`!!document.querySelector('#cf-ok')`);
if (dlg) { await click('#cf-ok'); await sleep(500); }
const report = await ev(`({stage:OCRV.stage, rows:OCRV.report.rows.map(x=>({no:x.no,status:x.status,knowledge:x.knowledgeError,oscIssue:x.ocrIssue})), rate:OCRV.report.rate, correct:OCRV.report.correct, wrong:OCRV.report.wrong, uncertain:OCRV.report.uncertain, sessions:STATE.sessions.length})`);
console.log('   REPORT', JSON.stringify(report));
check('人工修正后的答案按正确判定', report.rows[1].status === 'correct', JSON.stringify(report.rows[1]));
check('纠正后不再标记 OCR 疑点', report.rows[1].oscIssue === false, JSON.stringify(report.rows[1]));
check('批改页正确率基于确认后的判定', report.correct === 3 && report.rate === 1, JSON.stringify(report));
check('批改本身不重复写入学习会话', report.sessions === sessionsBefore, JSON.stringify({ before: sessionsBefore, after: report.sessions }));

/* ---- 5. 归档：写会话一次，仅知识错误同步 ---- */
const misBefore = await ev(`STATE.mistakes.length`);
await click('#ocr-archive');
await sleep(900);
const archived = await ev(`({sessions:STATE.sessions.length, mis:STATE.mistakes.length, hw:STATE.homework.length, last:STATE.sessions[STATE.sessions.length-1], report:STATE.homework[0]?.report?.correct})`);
console.log('   ARCHIVE', JSON.stringify(archived));
check('归档写入一份历史作业', archived.hw >= 1, JSON.stringify(archived));
check('归档写入一次 OCR 学习会话', archived.sessions === sessionsBefore + 1 && archived.last.kind === 'ocr-grade', JSON.stringify(archived));
check('全对作业不产生错题', archived.mis === misBefore, JSON.stringify({ before: misBefore, after: archived.mis }));

/* ---- 6. 刷新后作业与任务仍可回看 ---- */
await send('Page.reload', {}); await sleep(2600);
const persisted = await ev(`({hw:STATE.homework.length, task:STATE.homework[0]?.taskId, rows:STATE.homework[0]?.report?.rows?.length, assignment:!!STATE.assignments.find(a=>a.id==='${paper.id}')})`);
check('刷新后作业报告与任务 ID 保留', persisted.hw >= 1 && persisted.task === paper.taskId && persisted.rows === 3 && persisted.assignment, JSON.stringify(persisted));

/* ---- 7. 练习题型质量 ---- */
const drills = await ev(`(()=>{
  const out={};
  startExercise('prep', 30);
  out.prep = EX.items.map(x=>({a:x.answer,p:x.prompt}));
  EX=null;
  startExercise('meaning', 20);
  out.meaning = EX.items.map(x=>({opts:x.options, a:x.answer}));
  EX=null;
  startExercise('collocation', 20);
  out.coll = EX.items.map(x=>({opts:x.options, a:x.answer}));
  EX=null; location.hash='#/exercises'; renderRoute();
  return out;
})()`);
await sleep(300);
check('介词专项只出真实介词题', drills.prep.length >= 5 && drills.prep.every(x => /^[a-z]+$/i.test(x.a) && x.p.includes('_____')), JSON.stringify(drills.prep.slice(0, 3)) + ' n=' + drills.prep.length);
check('介词专项答案无中文说明', drills.prep.every(x => !/[\u4e00-\u9fa5]/.test(x.a)), JSON.stringify(drills.prep.filter(x => /[\u4e00-\u9fa5]/.test(x.a))));
check('词义选择题选项不重复', drills.meaning.every(x => new Set(x.opts).size === x.opts.length && x.opts.length >= 2), JSON.stringify(drills.meaning.slice(0, 2)));
check('搭配题选项不重复', drills.coll.every(x => new Set(x.opts).size === x.opts.length && x.opts.length >= 2), JSON.stringify(drills.coll.slice(0, 2)));

/* ---- 8. 教材与错题的多来源筛选（若已有教材数据则跳过） ---- */
const multi = await ev(`(async()=>{
  if (!STATE.textbooks.length) return {skip:true};
  const b=STATE.textbooks[0];
  const e=(await TB.entries(b.id,true)).find(x=>x.confirmed&&x.masterWordId);
  if (!e) return {skip:true};
  const before=STATE.mistakes.length;
  await SRS.recordResult({type:'word',refId:e.masterWordId,prompt:e.meaning,answer:e.word},false,{given:'x',source:'audit',bookId:b.id,bookTitle:b.title,lessonId:e.lessonId,lessonTitle:e.lessonTitle,entryId:e.id});
  const m=STATE.mistakes.find(x=>x.refId===e.masterWordId);
  return {skip:false, bookId:b.id, lessonId:e.lessonId, mBook:m.bookId, sources:m.bookSources.length, before, after:STATE.mistakes.length};
})()`);
if (!multi.skip) {
  check('教材错题保存教材与 Lesson', multi.mBook === multi.bookId && multi.lessonId && multi.sources >= 1, JSON.stringify(multi));
  check('同词不重复建错题', multi.after === multi.before, JSON.stringify(multi));
} else {
  console.log('SKIP 教材多来源（当前无教材数据）');
}

const failed = results.filter(r => !r.ok);
console.log('\n===== AUDIT2 SUMMARY =====');
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length);
for (const f of failed) console.log('FAILED:', f.name, '|', f.detail);
if (errs.length) console.log('CONSOLE ERRORS', errs.slice(0, 6));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/audit2-results.json', JSON.stringify({ results, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
process.exit(failed.length ? 2 : 0);
