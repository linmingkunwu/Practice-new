import fs from 'fs';
import path from 'path';

const PORT = process.env.CDP_PORT || '9222';
const BASE = `http://127.0.0.1:${PORT}`;
const FILE_URL = 'file:///E:/Git/english-vocab-lab/English-Vocabulary-Lab.html';
const OUTDIR = 'E:/Git/english-vocab-lab/test-shots';
fs.mkdirSync(OUTDIR, { recursive: true });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch(BASE + '/json/list')).json();
const page = targets.find(t => t.type === 'page');
if (!page) { console.error('no page target'); process.exit(1); }

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0;
const pending = new Map();
const events = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id); pending.delete(m.id);
    if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result);
  } else if (m.method) events.push(m);
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++msgId; pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: FILE_URL });
await sleep(2600);

const consoleErrors = [];
function collectErrors() {
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') consoleErrors.push(e.params.exceptionDetails?.text + ' ' + (e.params.exceptionDetails?.exception?.description || ''));
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') consoleErrors.push(e.params.args.map(a => a.value || a.description || '').join(' '));
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') consoleErrors.push(e.params.entry.text);
  }
  events.length = 0;
}

async function ev(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  fs.writeFileSync(path.join(OUTDIR, name + '.png'), Buffer.from(r.data, 'base64'));
}

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail: String(detail).slice(0, 300) });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + String(detail).slice(0, 160) : ''}`);
}
async function go(hash, wait = 450) { await ev(`location.hash=${JSON.stringify(hash)}`); await sleep(wait); }
async function text(sel) { return await ev(`(document.querySelector(${JSON.stringify(sel)})?.textContent||'').trim()`); }
async function click(sel) { return await ev(`(()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.click(); return true})()`); }

// ---------- 1. load ----------
const title = await ev('document.title');
const navCount = await ev("document.querySelectorAll('.nav-item[data-route]').length");
const wordCount = await ev('STATE.words.length');
const phraseCount = await ev('STATE.phrases.length');
const groupCount = await ev('STATE.groups.length');
const fallback = await ev('DB.fallback');
check('页面标题正确', title.includes('English Vocabulary Lab'), title);
check('15 个导航入口', navCount === 15, navCount);
check('预置词库 ≥30 词', wordCount >= 30, wordCount);
check('预置词组 ≥20', phraseCount >= 20, phraseCount);
check('预置辨析 5 组', groupCount === 5, groupCount);
check('IndexedDB 正常（未降级）', fallback === false, 'fallback=' + fallback);
check('首页主视觉渲染', (await ev("!!document.querySelector('.hero-card')")) === true);
check('今日任务区渲染', (await ev("!!document.querySelector('.today-list')")) === true);
await shot('01-dashboard');
collectErrors();

// ---------- 2. navigation ----------
const routes = [
  ['#/vocabulary', '单词学习'], ['#/dictation', '英语听写'], ['#/synonyms', '词汇辨析'],
  ['#/collocations', '词组与固定搭配'], ['#/sentences', '例句与语境'], ['#/exercises', '综合练习'],
  ['#/ocr', '手写作业批改'], ['#/mistakes', '错题本'], ['#/review', '间隔复习'],
  ['#/myvocab', '个人词库'], ['#/analytics', '学习统计'], ['#/history', '历史作业'], ['#/settings', '设置']
];
for (const [hash, expect] of routes) {
  await go(hash, 420);
  const t = await text('.page-title');
  check(`路由 ${hash}`, t.includes(expect), t);
}
check('页面导航无 JS 异常', consoleErrors.length === 0, consoleErrors.join(' | '));
collectErrors();

// ---------- 3. word detail ----------
await go('#/vocabulary');
const cards = await ev("document.querySelectorAll('#content .card-hover').length");
check('单词卡片渲染', cards >= 24, cards);
await go('#/word/w-essential');
const wb = await text('.word-big');
const sections = await ev("document.querySelectorAll('#content .card').length");
check('单词档案打开', wb.toLowerCase() === 'essential', wb);
check('档案分区完整', sections >= 6, sections + ' cards');
await shot('02-word-detail');

// ---------- 4. dictation grading ----------
await ev(`sessionStorage.setItem('evlab.dict.options', JSON.stringify({mode:'zh',source:'all',count:5,accent:'us',rate:0.9,repeat:1,autoNext:false,hint:false,shuffle:false,seconds:120}))`);
await go('#/dictation');
check('听写设置页', (await ev("!!document.querySelector('#dict-start')")) === true);
await click('#dict-start');
await sleep(700);
const dictLen = await ev('DICT?.items?.length');
check('听写会话 5 题', dictLen === 5, dictLen);
const answer = await ev('currentItem().answer');
const prompt = await ev('currentItem().prompt');
check('中文默写提示为中文', /[\u4e00-\u9fa5]/.test(prompt), prompt);
await ev(`(()=>{const i=document.querySelector('#dict-input'); i.value=${JSON.stringify(answer)}; i.dispatchEvent(new Event('input')); return true})()`);
await click('#dict-check');
await sleep(500);
const score = await ev('DICT.score');
const fb = await ev("document.querySelector('#dict-feedback .feedback')?.className || ''");
check('听写正确判分', score === 1 && fb.includes('ok'), `score=${score} class=${fb}`);
await shot('03-dictation-feedback');
await click('#dict-continue');
await sleep(300);
const answer2 = await ev('currentItem().answer');
await ev(`(()=>{const i=document.querySelector('#dict-input'); i.value='zzzz'; i.dispatchEvent(new Event('input')); return true})()`);
await click('#dict-check');
await sleep(500);
const score2 = await ev('DICT.score');
const fb2 = await ev("document.querySelector('#dict-feedback .feedback')?.className || ''");
check('听写错误判分', score2 === 1 && fb2.includes('bad'), `score=${score2}`);
check('错误已写入错题本', (await ev('STATE.mistakes.length')) >= 1, await ev('STATE.mistakes.length'));
collectErrors();

// ---------- 5. exercises ----------
await go('#/exercises');
check('十种练习模式', (await ev("document.querySelectorAll('[data-ex-mode]').length")) === 10);
await ev('startExercise("meaning",5)');
await sleep(500);
check('选择题渲染', (await ev("document.querySelectorAll('#content .option').length")) === 4);
const correctOpt = await ev('currentEx().answer');
await ev(`(()=>{const btns=[...document.querySelectorAll('#content .option')]; const b=btns.find(x=>x.textContent.includes(${JSON.stringify(correctOpt)})); b.click(); return true})()`);
await sleep(400);
check('选择题即时反馈', (await ev("!!document.querySelector('#content .explain')")) === true);
check('选择题正确计分', (await ev('EX.score')) === 1, await ev('EX.score'));

// ---------- 6. CSV ----------
const csvRows = await ev(`parseCSV('word,meaning\\n"alpha","第一"\\n"beta","第二"').length`);
check('CSV 解析', csvRows === 3, csvRows);
const csvOut = await ev(`toCSV([['a','b,c'],['d','e"f']])`);
check('CSV 转义', csvOut.includes('"b,c"') && csvOut.includes('"e""f"'), csvOut);
const imported = await ev(`(async()=>{const r=await importWords([{word:'zztest',meaning:'测试词',pos:'n.'}],'skip'); const w=STATE.words.find(x=>x.word==='zztest'); await removeWord(w.id); return r.added})()`);
check('词库导入与删除', imported === 1, imported);

// ---------- 7. paper ----------
await go('#/paper');
check('试卷设置页', (await ev("!!document.querySelector('#pp-generate')")) === true);
await ev(`generatePaper({title:'自动化测试卷',count:10,source:'all',type:'zh',perPage:10,showNumber:true,blanks:true,includeAnswerSheet:true})`);
await sleep(600);
const sheets = await ev("document.querySelectorAll('#print-root .paper-sheet').length");
const asgCount = await ev('STATE.assignments.length');
check('生成试卷与答题纸', sheets >= 2, sheets);
check('任务已保存', asgCount >= 1, asgCount);
const taskId = await ev('STATE.assignments[STATE.assignments.length-1].taskId');
check('任务 ID 格式', /^EVL-\d{8}-[A-Z0-9]{4}$/.test(taskId), taskId);
await shot('04-paper');

// ---------- 8. OCR manual + grading + archive ----------
const aid = await ev('STATE.assignments[STATE.assignments.length-1].id');
await ev(`OCRV.assignmentId=${JSON.stringify(aid)}; OCRV.provider='manual'; OCRV.pages=[]; OCRV.stage='setup'; OCRV.items=[]`);
await go('#/ocr', 500);
check('OCR 页面渲染', (await text('.page-title')).includes('手写作业批改'));
const keyLines = await ev(`STATE.assignments.find(x=>x.id===${JSON.stringify(aid)}).items.map(i=>i.no+'. '+i.answer).join('\\n')`);
await ev(`(()=>{const t=document.querySelector('#manual-text'); t.value=${JSON.stringify(keyLines)}; t.dispatchEvent(new Event('input')); return true})()`);
await click('#manual-parse');
await sleep(500);
const ocrItems = await ev('OCRV.items.length');
check('手动答案进入确认页', ocrItems === 10, ocrItems);
check('确认页左右分栏', (await ev("!!document.querySelector('.split')")) === true);
await shot('05-ocr-confirm');
// make one answer wrong, keep others correct
await ev(`(()=>{OCRV.items[0].text='zzzz'; return true})()`);
await ev(`OCRV.items[0].text='zzzz'`);
await click('#ocr-grade');
await sleep(700);
const rowCount = await ev("document.querySelectorAll('[data-report-row]').length");
const reportWrong = await ev('OCRV.report.wrong');
check('批改报告渲染', rowCount === 10, rowCount);
check('错误被识别', reportWrong === 1, reportWrong);
await shot('06-ocr-report');
await click('#ocr-archive-2');
await sleep(600);
check('作业已归档', (await ev('STATE.homework.length')) >= 1, await ev('STATE.homework.length'));
const hwId = await ev('STATE.homework[0].id');
await go('#/homework/' + hwId, 500);
check('历史作业详情', (await text('.page-title')).includes('自动化测试卷'), await text('.page-title'));
await shot('07-homework-detail');

// ---------- 9. review + analytics ----------
await go('#/review');
check('复习队列有内容', (await ev('SRS.due().length')) >= 1, await ev('SRS.due().length'));
await ev(`startReview('due')`);
await sleep(400);
check('复习题渲染', (await ev('!!REVIEW && REVIEW.items.length>0')) === true);
await go('#/analytics');
check('统计图表渲染', (await ev("document.querySelectorAll('#content svg').length")) >= 2, await ev("document.querySelectorAll('#content svg').length"));
await shot('08-analytics');

// ---------- 10. persistence ----------
await ev(`location.reload()`);
await sleep(2800);
const wordsAfter = await ev('STATE.words.length');
const mistakesAfter = await ev('STATE.mistakes.length');
const hwAfter = await ev('STATE.homework.length');
check('刷新后词库保留', wordsAfter >= 30, wordsAfter);
check('刷新后错题保留', mistakesAfter >= 1, mistakesAfter);
check('刷新后作业保留', hwAfter >= 1, hwAfter);
collectErrors();
check('全流程无 JS 异常', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

// ---------- 11. mobile ----------
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await sleep(500);
const menuVisible = await ev(`getComputedStyle(document.querySelector('#mobile-menu')).display !== 'none'`);
const sidebarHidden = await ev(`document.querySelector('#sidebar').getBoundingClientRect().left < -100`);
check('移动端出现菜单按钮', menuVisible);
check('移动端侧边栏收起', sidebarHidden);
await shot('09-mobile-dashboard');
await click('#mobile-menu');
await sleep(300);
check('移动端抽屉可打开', (await ev("document.querySelector('#sidebar').classList.contains('open')")) === true);
await shot('10-mobile-nav');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });

// ---------- 12. theme + settings ----------
await go('#/settings');
const themeBtns = await ev("document.querySelectorAll('[data-theme-set]').length");
check('设置页渲染', themeBtns === 2, themeBtns);
await click('[data-theme-set="dark"]');
await sleep(400);
check('深色主题生效', (await ev("document.documentElement.dataset.theme")) === 'dark');
await go('#/dashboard');
await shot('11-dashboard-dark');
await go('#/settings');
await click('[data-theme-set="light"]');
await sleep(300);

console.log('\n===== SUMMARY =====');
const failed = results.filter(r => !r.ok);
console.log(`${results.length - failed.length} / ${results.length} passed`);
if (failed.length) { console.log('FAILED:'); failed.forEach(f => console.log(' - ' + f.name + ' :: ' + f.detail)); }
fs.writeFileSync(path.join(OUTDIR, 'results.json'), JSON.stringify({ results, consoleErrors }, null, 2));
try { await send('Browser.close'); } catch (e) { }
ws.close();
process.exit(failed.length ? 2 : 0);
