import fs from 'fs';
const PORT = process.env.CDP_PORT || '9400';
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
if (!page) { console.error('no page'); process.exit(1); }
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
function drainErrors() {
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') errs.push(e.params.exceptionDetails?.exception?.description || e.params.exceptionDetails?.text || 'exception');
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') errs.push(e.params.args.map(a => a.value || a.description || '').join(' '));
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') errs.push(e.params.entry.text);
  }
  events.length = 0;
}
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail).slice(0, 400) }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : '| ' + String(detail).slice(0, 300)); };

/* ============ 1. 判分矩阵 ============ */
const g = await ev(`(() => {
  const cases = [];
  const run = (label, type, ans, given) => { const r = GRADING.grade({type, answer: ans}, given); cases.push({label, status:r.status, notes:r.notes, distance: r.spell?.distance}); };
  run('word exact','word','important','important');
  run('word case','word','important','Important');
  run('word spaces','word','important','  important  ');
  run('word internal space','word','commit to','committo');
  run('word miss letter','word','important','importent');
  run('word extra letter','word','important','importtant');
  run('word swap','word','important','improtant');
  run('word missing letter','word','important','importan');
  run('word different word','word','important','significant');
  run('word empty','word','important','');
  run('zh exact','zh','重要的；重大的','重大的');
  run('zh partial','zh','重要的；重大的','重要');
  run('zh negation','zh','增加；增长','减少');
  run('zh wrong','zh','获得；得到','失去');
  run('sentence exact','sentence','The cat chased the dog across the yard.','The cat chased the dog across the yard.');
  run('sentence order','sentence','The cat chased the dog across the yard.','dog the chased cat the yard across');
  run('sentence pure perm','sentence','The cat chased the dog.','dog the chased cat the');
  run('sentence missing','sentence','The cat chased the dog across the yard.','The cat chased the dog');
  run('sentence extra','sentence','The cat chased the dog.','The cat chased the big dog.');
  run('sentence punct','sentence','He said he would come.','He said he would come');
  return cases;
})()`);
for (const c of g) console.log('   GRADE', c.label, '=>', c.status, JSON.stringify(c.notes), c.distance != null ? 'd=' + c.distance : '');
const by = Object.fromEntries(g.map(c => [c.label, c]));
check('拼写完全一致判对', by['word exact'].status === 'correct');
check('大小写差异判对', by['word case'].status === 'correct');
check('首尾空格忽略', by['word spaces'].status === 'correct');
check('词内空格不可忽略', by['word internal space'].status === 'wrong', by['word internal space'].status);
check('漏字母判错', by['word miss letter'].status === 'wrong');
check('多字母判错', by['word extra letter'].status === 'wrong');
check('字母顺序判错', by['word swap'].status === 'wrong');
check('漏写字母判错', by['word missing letter'].status === 'wrong');
check('近义词不可判对', by['word different word'].status === 'wrong');
check('空答案记为未作答', by['word empty'].status === 'skipped');
check('中文义项命中判对', by['zh exact'].status === 'correct');
check('中文部分义项不过宽', ['correct', 'variant'].includes(by['zh partial'].status), by['zh partial'].status);
check('中文反义不判对', by['zh negation'].status !== 'correct', by['zh negation'].status);
check('中文错误不判对', by['zh wrong'].status === 'wrong', by['zh wrong'].status);
check('整句同文判对', by['sentence exact'].status === 'correct');
check('整句词序错误不得判对', by['sentence order'].status !== 'correct', by['sentence order'].status);
check('整句缺词判部分', by['sentence missing'].status === 'partial', by['sentence missing'].status);
check('整句多词判部分', by['sentence extra'].status === 'partial', by['sentence extra'].status);
check('整句纯乱序不得判对', by['sentence pure perm'].status !== 'correct', by['sentence pure perm'].status);
check('标点差异不判错', by['sentence punct'].status === 'correct', by['sentence punct'].status);
drainErrors();

/* ============ 2. 间隔复习调度 ============ */
const srs = await ev(`(async () => {
  const key = 'word:__audit_word__';
  STATE.mistakes = STATE.mistakes.filter(m => m.id !== key);
  await DB.del('mistakes', key);
  const item = {type:'word', refId:'__audit_word__', prompt:'测试', answer:'test'};
  const a = await SRS.recordResult(item, false, {given:'tset', source:'audit', bookId:'bookA', bookTitle:'教材A', lessonId:'L1', lessonTitle:'Lesson 1'});
  const first = {interval:a.interval, wrong:a.wrongCount, status:a.status, dueIn:a.dueAt-Date.now(), books:a.bookSources.length};
  const b = await SRS.recordResult(item, true, {given:'test', source:'audit'});
  const after1 = {interval:b.interval, status:b.status, dueDays:(b.dueAt-Date.now())/86400000};
  const c = await SRS.recordResult(item, true, {});
  const d = await SRS.recordResult(item, true, {});
  const e2 = await SRS.recordResult(item, true, {});
  const after4 = {interval:e2.interval, status:e2.status, dueDays:(e2.dueAt-Date.now())/86400000};
  const f = await SRS.recordResult(item, false, {given:'x', source:'audit', bookId:'bookB', bookTitle:'教材B', lessonId:'L9', lessonTitle:'Lesson 9'});
  const afterWrong = {interval:f.interval, status:f.status, dueIn:f.dueAt-Date.now(), books:(f.bookSources||[]).length, bookId:f.bookId};
  const count = STATE.mistakes.filter(m => m.id === key).length;
  await DB.del('mistakes', key);
  STATE.mistakes = STATE.mistakes.filter(m => m.id !== key);
  return {first, after1, after4, afterWrong, count};
})()`);
console.log('   SRS', JSON.stringify(srs));
check('答错立即进入复习队列', srs.first.wrong === 1 && srs.first.dueIn <= 1000 && srs.first.interval === 0, JSON.stringify(srs.first));
check('答对首次间隔 1 天', srs.after1.interval === 1 && Math.abs(srs.after1.dueDays - 1) < 0.02, JSON.stringify(srs.after1));
check('连续答对 4 次达已掌握', srs.after4.interval >= 4 && srs.after4.status === 'mastered', JSON.stringify(srs.after4));
check('再次答错重置间隔', srs.afterWrong.interval === 0 && srs.afterWrong.status === 'shaky' && srs.afterWrong.dueIn <= 1000, JSON.stringify(srs.afterWrong));
check('同一词条不重复建错题', srs.count === 1, srs.count);
check('跨教材保留多个来源', srs.afterWrong.books === 2, JSON.stringify(srs.afterWrong));
drainErrors();

/* ============ 3. 听写主流程 ============ */
await ev(`location.hash='#/dictation'; renderRoute(); DICT=null; saveDictOptions(Object.assign(dictOptions(),{mode:'en',source:'all',count:4,shuffle:false,autoNext:false}))`);
await ev(`startDictation(Object.assign(dictOptions(),{mode:'en',source:'all',count:4,shuffle:false,autoNext:false}))`);
await sleep(500);
const dictInit = await ev(`({n:DICT.items.length, uniq:new Set(DICT.items.map(i=>i.answer)).size, first:DICT.items[0].answer})`);
check('听写按设定数量出题', dictInit.n === 4, JSON.stringify(dictInit));
check('同组无重复题目', dictInit.uniq === dictInit.n, JSON.stringify(dictInit));
// Q1 故意答错
await ev(`(()=>{const i=document.querySelector('#dict-input'); i.value='zzzz'; i.dispatchEvent(new Event('input')); return true})()`);
await ev(`checkDictation()`);
await sleep(400);
const q1 = await ev(`({results:DICT.results.length, score:DICT.score, status:DICT.lastResult.status, mistakes:STATE.mistakes.filter(m=>m.type==='word').length})`);
check('答错记录错误并写入错题', q1.status === 'wrong' && q1.results === 1, JSON.stringify(q1));
// 同题再次作答（复答）——模拟返回上一题后重答
await ev(`(()=>{const i=document.querySelector('#dict-input'); i.disabled=false; i.value=${JSON.stringify(dictInit.first)}; i.dispatchEvent(new Event('input')); DICT.checked=false; return true})()`);
await ev(`checkDictation()`);
await sleep(350);
const requiz = await ev(`({results:DICT.results.length, score:DICT.score, idx:DICT.idx, same:DICT.results.filter(r=>r.item===DICT.items[0]).length})`);
console.log('   REANSWER', JSON.stringify(requiz));
check('同题重复作答不重复计数', requiz.results === 1, JSON.stringify(requiz));
// 查看答案
await ev(`document.querySelector('#dict-next')?.click()`);
await sleep(250);
await ev(`document.querySelector('#dict-reveal')?.click()`);
await sleep(300);
const revealDialog = await ev(`!!document.querySelector('#cf-ok')`);
if (revealDialog) { await ev(`document.querySelector('#cf-ok').click()`); await sleep(400); }
const reveal = await ev(`({results:DICT.results.length, score:DICT.score, revealed:DICT.revealed, status:DICT.lastResult?.status})`);
console.log('   REVEAL', JSON.stringify(reveal));
check('查看答案计入已作答', reveal.results === 2 && reveal.status === 'skipped', JSON.stringify(reveal));
drainErrors();

/* ============ 4. 结果与统计一致性 ============ */
const before = await ev(`({sessions:STATE.sessions.length, mistakes:STATE.mistakes.length})`);
await ev(`finishDictation(true)`);
await sleep(400);
const resInfo = await ev(`(()=>{const txt=document.querySelector('#content').innerText;return {text:txt.slice(0,600), sessions:STATE.sessions.length, last:STATE.sessions[STATE.sessions.length-1]}})()`);
console.log('   RESULT', resInfo.last);
check('结束听写写入一条会话', resInfo.sessions === before.sessions + 1, JSON.stringify({before, after: resInfo.sessions}));
check('会话题量等于已作答数', resInfo.last.count === 2, JSON.stringify(resInfo.last));
check('结果页显示查看答案统计', /查看答案\s*1|1 题/.test(resInfo.text) || resInfo.text.includes('查看答案'), resInfo.text.slice(0, 200));
drainErrors();

/* ============ 5. 复习反馈与间隔 ============ */
const rvWordId = await ev(`STATE.words[0].id`);
await ev(`STATE.mistakes=STATE.mistakes.filter(m=>m.id!=='word:${rvWordId}'); REVIEW=null`);
await ev(`(async()=>{await DB.put('mistakes',{id:'word:${rvWordId}',type:'word',refId:'${rvWordId}',prompt:'x',answer:STATE.words.find(w=>w.id==='${rvWordId}').word,wrongCount:1,correctCount:0,streak:0,lastAt:Date.now(),dueAt:Date.now()-1000,interval:0,ease:2.5,firstAt:Date.now(),history:[],status:'shaky',source:'audit'});await loadAll();})()`);
await ev(`location.hash='#/review'; renderRoute()`);
await sleep(400);
await ev(`startReview('due')`);
await sleep(300);
const rvIdx = await ev(`REVIEW.items.findIndex(x=>x.mistake&&x.mistake.id==='word:${rvWordId}')`);
if (rvIdx > 0) { await ev(`REVIEW.items.unshift(REVIEW.items.splice(${rvIdx},1)[0]); REVIEW.idx=0; renderRoute()`); await sleep(250); }
const rvTarget = await ev(`({answer:REVIEW.items[0].answer, id:REVIEW.items[0].mistake&&REVIEW.items[0].mistake.id})`);
check('复习队列包含目标错题', rvTarget.id === 'word:' + rvWordId, JSON.stringify(rvTarget));
await ev(`(()=>{const i=document.querySelector('#rv-input'); i.value=${JSON.stringify('')}; return true})()`);
await ev(`(()=>{const i=document.querySelector('#rv-input'); i.value=REVIEW.items[0].answer; i.dispatchEvent(new Event('input')); return true})()`);
await ev(`checkReview()`);
await sleep(400);
const rvAfter = await ev(`({feedback:document.querySelector('#content').innerText.match(/下次复习[^\\n]*/)?.[0]||'', interval:STATE.mistakes.find(m=>m.id==='word:${rvWordId}')?.interval})`);
console.log('   REVIEW', JSON.stringify(rvAfter));
check('复习后间隔与提示一致', rvAfter.interval === 1 && /1 天后/.test(rvAfter.feedback), JSON.stringify(rvAfter));
await ev(`STATE.mistakes=STATE.mistakes.filter(m=>m.id!=='word:${rvWordId}'); REVIEW=null`);
drainErrors();

/* ============ 6. 试卷 + OCR 批改状态机 ============ */
const paper = await ev(`(async()=>{
  PAPER_OPTS.title='审计试卷'; PAPER_OPTS.count=4; PAPER_OPTS.type='zh'; PAPER_OPTS.source='all'; PAPER_OPTS.showNumber=true; PAPER_OPTS.blanks=true; PAPER_OPTS.includeAnswerSheet=true;
  await generatePaper(Object.assign({},PAPER_OPTS));
  const a=STATE.assignments[STATE.assignments.length-1];
  return {taskId:a.taskId, n:a.items.length, uniq:new Set(a.items.map(i=>i.answer)).size, sample:a.items.slice(0,2).map(i=>({no:i.no,q:i.prompt,a:i.answer})), id:a.id};
})()`);
console.log('   PAPER', JSON.stringify(paper));
check('试卷生成题号连续且答案唯一', paper.n === 4 && paper.uniq === 4 && paper.sample.every(x => x.a), JSON.stringify(paper));
check('试卷保存任务 ID', /^[A-Z0-9-]{6,}$/.test(paper.taskId), paper.taskId);
const grading = await ev(`(()=>{
  const a=STATE.assignments.find(x=>x.id=${JSON.stringify(paper.id)});
  const items=a.items;
  const ocr=[
    {qno:1,text:items[0].answer,confidence:1,needsReview:false,confirmed:true,page:1},
    {qno:2,text:items[1].answer.slice(0,-1),confidence:0.95,needsReview:false,confirmed:true,page:1},
    {qno:3,text:'zzz',confidence:0.42,needsReview:true,confirmed:true,page:1},
    {qno:9,text:'extra',confidence:0.9,needsReview:false,confirmed:true,page:1}
  ];
  const r=gradeHomework(a,ocr);
  return {rows:r.rows.map(x=>({no:x.no,status:x.status,knowledge:x.knowledgeError,ocrIssue:x.ocrIssue,book:x.bookId,lesson:x.lessonId})), rate:r.rate, correct:r.correct, wrong:r.wrong, uncertain:r.uncertain, skipped:r.skipped, extras:r.extras.length, total:r.total};
})()`);
console.log('   GRADE', JSON.stringify(grading));
check('OCR 正确项判对', grading.rows[0].status === 'correct', JSON.stringify(grading.rows[0]));
check('OCR 漏字母判错', grading.rows[1].status === 'wrong', JSON.stringify(grading.rows[1]));
check('低置信度错误转人工核对', grading.rows[2].status === 'uncertain', JSON.stringify(grading.rows[2]));
check('未识别的题目标记跳过', grading.rows[3].status === 'skipped', JSON.stringify(grading.rows[3]));
check('正确率排除待核对与跳过', grading.total === 4 && grading.correct === 1 && grading.wrong === 1 && Math.abs(grading.rate - 0.5) < 1e-9, JSON.stringify(grading));
check('未匹配题号单独列出', grading.extras === 1, grading.extras);
drainErrors();

/* ============ 7. 错题同步边界 ============ */
const sync = await ev(`(async()=>{
  const a=STATE.assignments.find(x=>x.id=${JSON.stringify(paper.id)});
  const items=a.items;
  const ocr=[
    {qno:1,text:items[0].answer,confidence:1,needsReview:false,confirmed:true,page:1},
    {qno:2,text:items[1].answer.slice(0,-1),confidence:0.95,needsReview:false,confirmed:true,page:1},
    {qno:3,text:'zzz',confidence:0.42,needsReview:true,confirmed:true,page:1},
    {qno:4,text:'manual-ok',confidence:1,needsReview:false,confirmed:false,page:1}
  ];
  const r=gradeHomework(a,ocr);
  const before=STATE.mistakes.length;
  const n1=await syncHomeworkMistakes(r);
  const after1=STATE.mistakes.length;
  const n2=await syncHomeworkMistakes(r);
  return {n1, added:after1-before, n2, statuses:r.rows.map(x=>x.status)};
})()`);
console.log('   SYNC', JSON.stringify(sync));
check('仅知识错误同步错题', sync.n1 === 1 && sync.added === 1, JSON.stringify(sync));
check('重复归档不重复写错题', sync.n2 === 0, JSON.stringify(sync));
check('未确认答案不判分', sync.statuses[3] === 'unconfirmed', JSON.stringify(sync.statuses));
drainErrors();

/* ============ 8. XSS 与转义 ============ */
const xss = await ev(`(()=>{
  const payload='<img src=x onerror="window.__xss=1">';
  const w={id:'w-__xss__',word:payload,meaning:payload,pos:'n.',phonetic:'',category:['审计'],examples:[{en:payload,zh:payload}],collocations:[payload],synonyms:[],antonyms:[],derivatives:[],senses:[],errors:[],tags:['xss'],difficulty:'基础',status:'new',stats:{seen:0,correct:0,wrong:0,streak:0,lastAt:0}};
  STATE.words.push(w);
  location.hash='#/vocabulary'; renderRoute();
  const html=document.querySelector('#content').innerHTML;
  const injected=!!document.querySelector('#content img[src="x"]');
  return {hasRaw:html.includes('<img src=x'), injected, escaped:html.includes('&lt;img')};
})()`);
await sleep(300);
console.log('   XSS', JSON.stringify(xss));
check('词条内容不被当作 HTML 执行', !xss.injected && !(await ev(`!!window.__xss`)), JSON.stringify(xss));
await ev(`STATE.words=STATE.words.filter(w=>w.id!=='w-__xss__'); DB.del('words','w-__xss__')`);
drainErrors();

/* ============ 9. CSV 往返 ============ */
const csv = await ev(`(()=>{
  const rows=[['word','meaning','examples'],['alpha','第一行','He said "hi", then left.'],['beta','含,逗号','line1\\nline2']];
  const text=toCSV(rows);
  const back=parseCSV(text);
  return {text, back, ok:JSON.stringify(rows)===JSON.stringify(back)};
})()`);
console.log('   CSV', JSON.stringify(csv.back));
check('CSV 引号/换行/逗号往返正确', csv.ok, JSON.stringify(csv.back));
drainErrors();

/* ============ 10. 持久化（刷新后） ============ */
await ev(`(async()=>{
  const w={id:'w-__persist__',word:'persisttest',meaning:'持久化测试',pos:'n.',phonetic:'/p/',category:['审计'],examples:[],collocations:[],synonyms:[],antonyms:[],derivatives:[],senses:[],errors:[],tags:[],difficulty:'基础',status:'new',stats:{seen:0,correct:0,wrong:0,streak:0,lastAt:0}};
  STATE.words.push(w); await DB.put('words',w);
  return true;
})()`);
await send('Page.reload', {}); await sleep(2600);
const persist = await ev(`({word:!!STATE.words.find(w=>w.id==='w-__persist__'), loaded:STATE.loaded, mistakes:STATE.mistakes.length, books:STATE.textbooks.length})`);
check('刷新后新增词条仍在', persist.word && persist.loaded, JSON.stringify(persist));
drainErrors();

/* ============ 11. 性能：3000 词渲染与搜索 ============ */
const perf = await ev(`(async()=>{
  const t0=performance.now();
  const batch=[];
  for(let i=0;i<3000;i++) batch.push({id:'w-perf-'+i,word:'perfword'+i,meaning:'性能测试词'+i,pos:'n.',phonetic:'/p/',category:['性能'],examples:[],collocations:[],synonyms:[],antonyms:[],derivatives:[],senses:[],errors:[],tags:[],difficulty:'基础',status:'new',stats:{seen:0,correct:0,wrong:0,streak:0,lastAt:0}});
  await DB.bulk('words',batch);
  STATE.words=STATE.words.concat(batch);
  const t1=performance.now();
  location.hash='#/vocabulary'; renderRoute();
  const t2=performance.now();
  MYV.q='perfword2999'; renderRoute();
  const t3=performance.now();
  const list=STATE.words.filter(w=>w.word.includes('perfword2999')).length;
  return {insert:Math.round(t1-t0), render:Math.round(t2-t1), searchRender:Math.round(t3-t2), found:list, total:STATE.words.length};
})()`);
await sleep(200);
console.log('   PERF', JSON.stringify(perf));
check('3000 词页面渲染 < 1500ms', perf.render < 1500, JSON.stringify(perf));
check('大词库搜索可用', perf.found >= 1, JSON.stringify(perf));
await ev(`(async()=>{const all=await DB.all('words');const del=all.filter(w=>w.id.startsWith('w-perf-')||w.id==='w-__persist__');for(const w of del) await DB.del('words',w.id);STATE.words=STATE.words.filter(w=>!w.id.startsWith('w-perf-')&&w.id!=='w-__persist__');location.hash='#/dashboard';renderRoute();return true})()`);
drainErrors();

/* ============ 12. 损坏 PDF 错误处理 ============ */
const badPdf = await ev(`(async()=>{
  try {
    const bytes=new Uint8Array([1,2,3,4,5,6,7,8,9,10]);
    const f=new File([bytes],'broken.pdf',{type:'application/pdf'});
    await tbOpenPdf(f);
    return {ok:false, msg:'no error'};
  } catch(e) { return {ok:true, msg:e.message}; }
})()`);
check('损坏 PDF 明确报错而非卡死', badPdf.ok && badPdf.msg.length > 4, JSON.stringify(badPdf));
drainErrors();

/* ============ 13. 汇总 ============ */
const failed = results.filter(r => !r.ok);
console.log('\n===== AUDIT SUMMARY =====');
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length);
for (const f of failed) console.log('FAILED:', f.name, '|', f.detail);
if (errs.length) console.log('CONSOLE ERRORS:', errs.slice(0, 8));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/audit-results.json', JSON.stringify({ results, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
process.exit(failed.length ? 2 : 0);
