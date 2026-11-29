import fs from 'fs';
const PORT = process.env.CDP_PORT || '9460';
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
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail).slice(0, 600) }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : '| ' + String(detail).slice(0, 450)); };

/* 1. 七种听写模式题目构造 */
const modes = await ev(`(async()=>{
  const out={};
  for (const mode of ['en','zh','reverse','mixed','timed','phrase','sentence']) {
    const cnt = mode === 'phrase' ? 50 : 8;
    const items=await buildDictItems(Object.assign(dictOptions(),{mode,source:'all',count:cnt,shuffle:true}));
    out[mode]=items.map(x=>({type:x.type,kind:x.kind,answer:x.answer,prompt:x.prompt,promptType:x.promptType,refId:x.refId}));
  }
  return out;
})()`);
for (const [m, list] of Object.entries(modes)) {
  const answers = list.map(x => (x.answer || '').trim());
  const unique = new Set(answers.map(a => a.toLowerCase()));
  const okCount = list.length >= 4;
  const okAnswers = answers.every(Boolean);
  const noDup = m === 'sentence' ? true : unique.size === answers.length;
  const typeOk = m === 'phrase' ? list.every(x => x.kind === 'phrase') :
    m === 'sentence' ? list.every(x => x.type === 'sentence' && x.answer.split(/\s+/).length >= 2) :
    list.every(x => x.type === 'word' || x.type === 'sentence' || x.type === 'zh');
  check(`听写模式 ${m} 题目完整`, okCount && okAnswers && noDup && typeOk, JSON.stringify({ n: list.length, sample: list[0], dup: answers.length - unique.size }));
}
check('混合模式包含多种提示类型', new Set(modes.mixed.map(x => x.promptType)).size >= 2, JSON.stringify(modes.mixed.map(x => x.promptType)));

/* 2. 范围抽取：分类 / 收藏 / 指定词 */
const scope = await ev(`(async()=>{
  const cat='四级词汇';
  const a=await buildDictItems(Object.assign(dictOptions(),{mode:'en',source:'category',category:cat,count:50,shuffle:true}));
  const badCat=a.filter(x=>{const w=wordById(x.refId);return !w||!(w.category||[]).includes(cat)}).length;
  const favIds=STATE.words.slice(0,2).map(w=>w.id);
  favIds.forEach(id=>{const w=wordById(id); w.favorite=true});
  const b=await buildDictItems(Object.assign(dictOptions(),{mode:'en',source:'favorites',count:50,shuffle:true}));
  const favOk=b.every(x=>wordById(x.refId)?.favorite);
  sessionStorage.setItem('evlab.dictate.words',JSON.stringify(favIds));
  const c=await buildDictItems(Object.assign(dictOptions(),{mode:'en',source:'custom',count:10,shuffle:true}));
  sessionStorage.removeItem('evlab.dictate.words');
  favIds.forEach(id=>{const w=wordById(id); w.favorite=false});
  return {catCount:a.length,badCat,favCount:b.length,favOk,custom:c.length,customIds:c.map(x=>x.refId)};
})()`);
console.log('   SCOPE', JSON.stringify(scope));
check('按分类抽取不越界', scope.catCount > 0 && scope.badCat === 0, JSON.stringify(scope));
check('收藏范围只含收藏词', scope.favCount >= 1 && scope.favOk, JSON.stringify(scope));
check('指定单词范围严格生效', scope.custom === 2, JSON.stringify(scope));

/* 3. 今日统计与连续天数 */
const stats = await ev(`(async()=>{
  STATE.sessions=STATE.sessions.filter(s=>s.ref!=='audit');
  const today=new Date(); const y=new Date(); y.setDate(y.getDate()-1);
  await DB.put('sessions',{id:'sess-audit-1',at:today.getTime(),count:10,correct:8,kind:'exercise',ref:'audit'});
  await DB.put('sessions',{id:'sess-audit-2',at:y.getTime(),count:6,correct:6,kind:'dictation',ref:'audit'});
  STATE.sessions.push({id:'sess-audit-1',at:today.getTime(),count:10,correct:8,kind:'exercise',ref:'audit'});
  STATE.sessions.push({id:'sess-audit-2',at:y.getTime(),count:6,correct:6,kind:'dictation',ref:'audit'});
  location.hash='#/dashboard'; renderRoute();
  const txt=document.querySelector('#content').innerText;
  return {count:SRS.todayCount(), rate:SRS.todayCorrect().rate, streak:computeStreak(), text:txt.slice(0,260)};
})()`);
console.log('   STATS', JSON.stringify(stats));
check('今日题量按会话累计', stats.count === 10, JSON.stringify(stats));
check('今日正确率来自真实答题', Math.abs(stats.rate - 0.8) < 1e-9, stats.rate);
check('连续学习天数识别昨天+今天', stats.streak >= 2, stats.streak);
check('首页显示今日练习与正确率', /10/.test(stats.text) && /80%/.test(stats.text), stats.text);

/* 4. 统计页口径 */
const an = await ev(`(()=>{
  location.hash='#/analytics'; renderRoute();
  const txt=document.querySelector('#content').innerText;
  const learned=STATE.words.filter(w=>(w.status||'new')!=='new').length;
  return {learned, txt:txt.slice(0,300)};
})()`);
check('统计页累计学习数与词条状态一致', an.txt.includes(String(an.learned)), JSON.stringify(an));

/* 5. 密钥不进入 LocalStorage / 设置 / 备份 */
const sec = await ev(`(()=>{
  KeyStore.set('gemini','sk-audit-secret-123');
  KeyStore.set('ocrspace','space-secret-456');
  const ls=JSON.stringify(localStorage);
  const settings=JSON.stringify(SETTINGS);
  return {inLocal:ls.includes('sk-audit-secret')||ls.includes('space-secret'), inSettings:/sk-audit|space-secret/.test(settings), inSession:JSON.stringify(sessionStorage).includes('sk-audit-secret')};
})()`);
console.log('   SEC', JSON.stringify(sec));
check('API Key 不写入 LocalStorage', !sec.inLocal, JSON.stringify(sec));
check('API Key 不进入设置对象', !sec.inSettings, JSON.stringify(sec));
check('API Key 仅保存在会话存储', sec.inSession, JSON.stringify(sec));

/* 6. CSV 导入去重与错误行 */
const csv = await ev(`(async()=>{
  const before=STATE.words.length;
  const list=[
    normalizeImportedWord({word:'auditword',meaning:'审计词',pos:'n.'}),
    normalizeImportedWord({word:'AuditWord',meaning:'重复词',pos:'n.'}),
    normalizeImportedWord({word:'',meaning:'缺少单词'}),
    normalizeImportedWord({word:'nopos',meaning:'缺词性'})
  ];
  const res=await importWords(list,'skip');
  const found=STATE.words.filter(w=>w.word.toLowerCase()==='auditword').length;
  return {before,after:STATE.words.length,res,found};
})()`);
console.log('   CSVIMPORT', JSON.stringify(csv));
check('CSV 导入跳过重复与错误行', csv.res.added === 2 && csv.res.skipped === 2 && csv.found === 1, JSON.stringify(csv));
await ev(`(async()=>{ for(const w of STATE.words.filter(x=>['auditword','nopos'].includes(x.word.toLowerCase()))){await DB.del('words',w.id)} STATE.words=STATE.words.filter(x=>!['auditword','nopos'].includes(x.word.toLowerCase())); return true})()`);

/* 7. 单词状态与掌握统计联动 */
const statusFlow = await ev(`(async()=>{
  const w=STATE.words.find(x=>x.word==='abandon')||STATE.words[0];
  const before=statusCounts();
  w.status='mastered'; await DB.put('words',w); renderRoute();
  const after=statusCounts();
  return {before,after,id:w.id,beforeMastered:before.mastered,afterMastered:after.mastered};
})()`);
check('手动掌握状态更新统计', statusFlow.afterMastered === statusFlow.beforeMastered + 1, JSON.stringify(statusFlow));

/* 8. 路由与导航完整性 */
const routes = await ev(`(()=>{
  const names=[]; document.querySelectorAll('.nav-item[data-route]').forEach(a=>names.push(a.dataset.route));
  const bad=[];
  for(const n of names){ if(!VIEWS[n]) bad.push(n); }
  const navTargets=new Set();
  document.querySelectorAll('[data-nav]').forEach(x=>navTargets.add(x.dataset.nav));
  const badTargets=[...navTargets].filter(h=>{const m=h.replace(/^#\\//,'').split(/[/?]/)[0]||'dashboard'; return !VIEWS[m] && m!=='paper';});
  return {n:names.length,bad,badTargets};
})()`);
check('侧边栏全部路由已实现', routes.n === 15 && routes.bad.length === 0, JSON.stringify(routes));
check('页面内导航目标均存在', routes.badTargets.length === 0, JSON.stringify(routes.badTargets));

/* 9. 数据异常兜底 */
const bad = await ev(`(()=>{
  const out={};
  out.gradeNull=GRADING.grade({type:'word',answer:'test'},null).status;
  out.gradeUndef=GRADING.grade({type:'word'},undefined).status;
  out.zhEmpty=GRADING.zhMatch('','').ok;
  out.sentEmpty=GRADING.sentenceScore('','').score;
  return out;
})()`);
check('空输入不会导致判分异常', bad.gradeNull === 'skipped' && bad.gradeUndef === 'skipped' && bad.zhEmpty === false && bad.sentEmpty === 0, JSON.stringify(bad));

/* 清理审计会话 */
await ev(`(async()=>{
  for(const id of ['sess-audit-1','sess-audit-2']){ await DB.del('sessions',id); STATE.sessions=STATE.sessions.filter(s=>s.id!==id); }
  const w=STATE.words.find(x=>x.id==='${statusFlow.id}'); if(w){ w.status='new'; await DB.put('words',w); }
  KeyStore.clear('gemini'); KeyStore.clear('ocrspace');
  location.hash='#/dashboard'; renderRoute();
  return true;
})()`);

drain();
const failed = results.filter(r => !r.ok);
console.log('\n===== AUDIT4 SUMMARY =====');
console.log('total', results.length, 'passed', results.length - failed.length, 'failed', failed.length);
for (const f of failed) console.log('FAILED:', f.name, '|', f.detail);
if (errs.length) console.log('CONSOLE ERRORS', errs.slice(0, 6));
fs.writeFileSync('E:/Git/english-vocab-lab/test-shots/audit4-results.json', JSON.stringify({ results, errs }, null, 2));
try { await send('Browser.close'); } catch (e) { }
process.exit(failed.length ? 2 : 0);
